from flask import current_app, jsonify, make_response, request
from flask.views import MethodView
from webargs.flaskparser import parser

from error_handling.http_exceptions.bad_request import BadRequest
from error_handling.http_exceptions.conflict import Conflict
from error_handling.http_exceptions.not_found import NotFound
from extensions import db
from marshmallow_schemas.passkey_schema import passkey_schema
from marshmallow_schemas.user_schema import user_schema
from messages.messages import ResponseMessage
from models.passkey_credential import PasskeyCredential
from models.session import Session
from models.user import User
from resources.auth_resources import (
    _auth_response,
    _reject_if_not_activated,
    record_user_login,
)
from resources.user_resources import (
    _notify_admins_of_registration,
    _registration_notice,
)
from util.auth_session import (
    create_session_for_user,
    current_user,
    end_other_sessions,
    load_request_session,
    session_required,
    set_session_cookies,
)
from util.email import notify_credential_change, send_create_user_email
from util.rate_limit import limit_by_ip, limit_public_mail_recipient
from util.step_up import (
    clear_step_up_attempts,
    require_login_factor,
    require_step_up,
    step_up_needs_second_factor,
)
from util.webauthn_passkeys import (
    authenticate_passkey,
    authentication_options,
    register_passkey,
    registration_options,
    signup_options,
    signup_with_passkey,
)
from webargs_schemas.passkey_args import (
    passkey_authentication_args,
    passkey_registration_args,
    passkey_rename_args,
    step_up_args,
)
from webargs_schemas.user_args import user_registration_args


class PasskeyRegisterOptions(MethodView):
    @session_required()
    def post(self):
        """
        Starts a WebAuthn registration ceremony for the current user.

        An account with a password must send that password before the ceremony starts, and a
        current second-factor code when it has a second factor. The code is used up here and
        the challenge remembers it, so storing the passkey does not ask for another one.
        An account with no password proves an existing passkey when the new one is stored.
        """
        user = current_user
        second_factor_verified = False
        if user.password is not None:
            data = parser.parse(step_up_args, request)
            require_step_up(user, data.get("password"), None, data.get("secondFactorCode"))
            second_factor_verified = step_up_needs_second_factor(user)
        return jsonify(registration_options(user, second_factor_verified))


class PasskeyRegisterVerify(MethodView):
    @session_required()
    def post(self):
        """
        Verifies a new passkey and stores it for the current user.

        The session alone is not enough. The request must include the password, or an
        assertion from a passkey already on the account when there is no password. An
        account with a password and a second factor must use a challenge that was issued
        after a second-factor code (see PasskeyRegisterOptions).
        """
        data = parser.parse(passkey_registration_args, request)
        user = current_user
        require_login_factor(user, data.get("password"), data.get("stepUpCredential"))
        credential = register_passkey(
            user, data["credential"], data.get("name"), second_factor_required=step_up_needs_second_factor(user)
        )
        clear_step_up_attempts(user)
        end_other_sessions(user)
        notify_credential_change(user, "passkey_added")
        return passkey_schema.dump(credential), 201


class GetPasskeys(MethodView):
    @session_required()
    def get(self):
        """
        Lists passkeys registered for the current user.
        """
        credentials = (
            PasskeyCredential.query.filter_by(user_id=current_user.id)
            .order_by(PasskeyCredential.created_at.desc())
            .all()
        )
        return jsonify(passkey_schema.dump(credentials, many=True))


class DeletePasskey(MethodView):
    @session_required()
    def delete(self, passkey_id):
        """
        Removes one of the current user's passkeys.

        Requires the password, or an assertion from a passkey on the account when
        there is no password. The passkey being removed may provide that assertion.
        An account with a second factor also sends a current code with the password.
        """
        data = parser.parse(step_up_args, request)
        user = current_user
        credential = PasskeyCredential.query.filter_by(id=passkey_id, user_id=user.id).first()
        if credential is None:
            raise NotFound()
        remaining = PasskeyCredential.query.filter(
            PasskeyCredential.user_id == user.id, PasskeyCredential.id != credential.id
        ).count()
        if remaining == 0 and user.password is None:
            raise BadRequest(ResponseMessage.CANNOT_REMOVE_LAST_PASSKEY.value)
        require_step_up(user, data.get("password"), data.get("stepUpCredential"), data.get("secondFactorCode"))
        db.session.delete(credential)
        db.session.commit()
        notify_credential_change(user, "passkey_removed")
        return "", 204

    @session_required()
    def patch(self, passkey_id):
        """
        Renames one of the current user's passkeys.
        """
        credential = PasskeyCredential.query.filter_by(id=passkey_id, user_id=current_user.id).first()
        if credential is None:
            raise NotFound()
        data = parser.parse(passkey_rename_args, request)
        name = data["name"].strip()
        if not name:
            raise BadRequest(ResponseMessage.EMAIL_INVALID.value)
        credential.name = name[:120]
        db.session.add(credential)
        db.session.commit()
        return passkey_schema.dump(credential), 200


# The login page asks for options on every visit to offer passkey autofill, so options
# allow more calls than verify. Verify matches the password login limit.
PASSKEY_LOGIN_OPTIONS_MAX = 30
PASSKEY_LOGIN_VERIFY_MAX = 10
PASSKEY_LOGIN_WINDOW = 15 * 60


class PasskeyLoginOptions(MethodView):
    @limit_by_ip("passkey-login-options", PASSKEY_LOGIN_OPTIONS_MAX, PASSKEY_LOGIN_WINDOW)
    def post(self):
        """
        Starts a discoverable WebAuthn authentication ceremony.
        """
        return jsonify(authentication_options())


class PasskeyLoginVerify(MethodView):
    @limit_by_ip("passkey-login-verify", PASSKEY_LOGIN_VERIFY_MAX, PASSKEY_LOGIN_WINDOW)
    def post(self):
        """
        Verifies a passkey assertion and starts a browser session.
        """
        data = parser.parse(passkey_authentication_args, request)
        user = authenticate_passkey(data["credential"])
        _reject_if_not_activated(user)
        record_user_login(user)
        session = create_session_for_user(user)
        db.session.commit()
        response = _auth_response(ResponseMessage.LOGIN_SUCCESS.value, user, status=202)
        set_session_cookies(response, session)
        return response


class PasskeySignupOptions(MethodView):
    @limit_by_ip("passkey-signup-options", 5, 60 * 60)
    def post(self):
        """
        Starts a passkey ceremony that will create an account with no password.
        """
        data = parser.parse(user_registration_args, request)
        limit_public_mail_recipient("signup-recipient", (data["email"] or "").strip().lower())
        return jsonify(signup_options(data["firstname"], data["lastname"], data["email"]))


class PasskeySignupVerify(MethodView):
    @limit_by_ip("passkey-signup-verify", 5, 60 * 60)
    def post(self):
        """
        Creates an inactive account after the passkey ceremony and mails the activation link.

        The response matches password signup. No session is started until the link is confirmed
        with this passkey.
        """
        data = parser.parse(passkey_registration_args, request)
        try:
            user, token = signup_with_passkey(data["credential"], data.get("name"))
        except Conflict as exc:
            if exc.message == ResponseMessage.REGISTRATION_NOTICE.value:
                return _registration_notice()
            raise
        send_create_user_email(None, user, token, passkey=True)
        app = current_app._get_current_object()
        user_id = user.id
        user_count = User.get_user_count()
        response = make_response(_registration_notice())
        response.call_on_close(lambda: _notify_admins_of_registration(app, user_id, user_count))
        return response


class RemovePassword(MethodView):
    @session_required()
    def delete(self):
        """
        Removes password sign-in when the account still has a passkey.

        Requires the current password, and a current code when the account has a second factor.
        """
        data = parser.parse(step_up_args, request)
        user = current_user
        if PasskeyCredential.query.filter_by(user_id=user.id).count() < 1:
            raise BadRequest(ResponseMessage.CANNOT_REMOVE_PASSWORD.value)
        require_step_up(user, data.get("password"), None, data.get("secondFactorCode"))
        user.password = None
        current = load_request_session()
        Session.revoke_others_for_user(user.id, current.id if current is not None else None)
        db.session.add(user)
        db.session.commit()
        notify_credential_change(user, "password_removed")
        return user_schema.dump(user), 200
