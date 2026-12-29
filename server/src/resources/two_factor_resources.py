from flask import jsonify, request
from flask.views import MethodView
from webargs.flaskparser import parser

from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from marshmallow_schemas.simple_message_schema import simple_message_schema
from marshmallow_schemas.user_schema import user_schema
from messages.marshalling_objects import SimpleMessage
from messages.messages import ResponseMessage
from resources.auth_resources import (
    _auth_response,
    apply_password_reset,
    record_user_login,
    reset_link_still_valid,
)
from util.auth_session import (
    create_session_for_user,
    current_user,
    end_other_sessions,
    session_required,
    set_session_cookies,
)
from util.email import notify_credential_change
from util.rate_limit import limit_by_ip
from util.step_up import clear_step_up_attempts, require_login_factor, require_step_up
from util.two_factor import (
    confirm_email_setup,
    confirm_totp_setup,
    disable_email_two_factor,
    disable_totp,
    send_login_email_code,
    send_step_up_email_code,
    start_email_setup,
    start_totp_setup,
    verify_login_code,
)
from webargs_schemas.two_factor_args import (
    two_factor_code_args,
    two_factor_disable_args,
    two_factor_login_args,
    two_factor_setup_args,
    two_factor_token_args,
    two_factor_totp_disable_args,
)


def _code(data: dict) -> str | None:
    """The authenticator endpoints take the code as currentCode. secondFactorCode means the same."""
    return data.get("currentCode") or data.get("secondFactorCode")


class LoginTwoFactor(MethodView):
    @limit_by_ip("login-two-factor", 10, 15 * 60)
    def post(self):
        """
        Completes a password login, or a password reset, with an authenticator or email code.

        Ten calls per fifteen minutes per address, the same budget as password login.
        The challenge itself still allows only five wrong codes. A reset stores the
        new password only after this code matches, and only while the reset link is still valid.
        """
        data = parser.parse(two_factor_login_args, request)
        verified = verify_login_code(data["challengeToken"], data["code"])
        user = verified.user
        if verified.pending_password_hash:
            if not reset_link_still_valid(user, verified.reset_token):
                db.session.commit()
                raise Unauthorized(ResponseMessage.RESET_PASSWORD_HASH_INVALID.value)
            apply_password_reset(user, verified.pending_password_hash)
        record_user_login(user)
        session = create_session_for_user(user)
        db.session.commit()
        if verified.pending_password_hash:
            notify_credential_change(user, "password_reset")
        response = _auth_response(ResponseMessage.LOGIN_SUCCESS.value, user, status=202)
        set_session_cookies(response, session)
        return response


class LoginTwoFactorEmail(MethodView):
    @limit_by_ip("login-two-factor-email", 5, 10 * 60)
    def post(self):
        """
        Emails a login code when the account has email two-factor authentication.
        """
        data = parser.parse(two_factor_token_args, request)
        send_login_email_code(data["challengeToken"])
        message = SimpleMessage(ResponseMessage.TWO_FACTOR_EMAIL_SENT.value)
        return jsonify(simple_message_schema.dump(message)), 200


class TotpTwoFactor(MethodView):
    @session_required()
    def post(self):
        """
        Starts authenticator setup and returns a secret plus a QR code.

        Requires the password, or an existing passkey when the account has none.
        Replacing an authenticator also requires a code from the current secret.
        An account that has email codes only sends an emailed code with the password.
        The code is used up and cannot be presented again.
        """
        data = parser.parse(two_factor_setup_args, request)
        user = current_user
        require_step_up(user, data.get("password"), data.get("stepUpCredential"), _code(data), authenticator_only=True)
        return jsonify(start_totp_setup(user)), 200

    @session_required()
    def delete(self):
        """
        Turns the authenticator off.

        Requires the password, or an existing passkey when the account has none,
        and a code from the current secret.
        """
        data = parser.parse(two_factor_totp_disable_args, request)
        require_step_up(
            current_user, data.get("password"), data.get("stepUpCredential"), _code(data), authenticator_only=True
        )
        disable_totp(current_user)
        notify_credential_change(current_user, "authenticator_disabled")
        return user_schema.dump(current_user), 200


class TotpConfirm(MethodView):
    @session_required()
    def post(self):
        """
        Turns the authenticator on after a valid code.

        Requires the same password or existing passkey as setup. Replacing the
        current secret also requires a code from that secret. That code is used up,
        so it has to be newer than the one given when setup started. An account that
        has email codes only sends an emailed code with the password, again a new one.
        """
        data = parser.parse(two_factor_code_args, request)
        user = current_user
        change = "authenticator_replaced" if user.totp_secret else "authenticator_enabled"
        if user.totp_secret:
            # The new code is checked before the current one is used up, so a mistyped
            # new code does not cost a code of the current authenticator.
            require_login_factor(user, data.get("password"), data.get("stepUpCredential"))
            confirm_totp_setup(user, data["code"], _code(data))
            clear_step_up_attempts(user)
        else:
            require_step_up(user, data.get("password"), data.get("stepUpCredential"), _code(data))
            confirm_totp_setup(user, data["code"])
        end_other_sessions(user)
        notify_credential_change(user, change)
        return user_schema.dump(user), 200


class EmailTwoFactor(MethodView):
    @limit_by_ip("account-two-factor-email", 5, 10 * 60)
    @session_required()
    def post(self):
        """
        Emails a code that must be confirmed before email two-factor authentication is on.
        """
        start_email_setup(current_user)
        message = SimpleMessage(ResponseMessage.TWO_FACTOR_EMAIL_SENT.value)
        return jsonify(simple_message_schema.dump(message)), 200

    @session_required()
    def delete(self):
        """
        Turns email two-factor authentication off.

        Requires the password, or an existing passkey when the account has none, and
        with the password a current authenticator or emailed code.
        """
        data = parser.parse(two_factor_disable_args, request)
        require_step_up(current_user, data.get("password"), data.get("stepUpCredential"), data.get("secondFactorCode"))
        disable_email_two_factor(current_user)
        notify_credential_change(current_user, "email_codes_disabled")
        return user_schema.dump(current_user), 200


class StepUpEmailCode(MethodView):
    @limit_by_ip("account-step-up-email", 5, 10 * 60)
    @session_required()
    def post(self):
        """
        Emails a code that confirms a sensitive account change, for accounts with email
        two-factor authentication. Shares the per-account and per-address mail limits of
        the login codes.
        """
        send_step_up_email_code(current_user)
        message = SimpleMessage(ResponseMessage.TWO_FACTOR_EMAIL_SENT.value)
        return jsonify(simple_message_schema.dump(message)), 200


class EmailTwoFactorConfirm(MethodView):
    @session_required()
    def post(self):
        """
        Turns email two-factor authentication on after the emailed code is confirmed.
        """
        data = parser.parse(two_factor_code_args, request)
        confirm_email_setup(current_user, data["code"])
        end_other_sessions(current_user)
        notify_credential_change(current_user, "email_codes_enabled")
        return user_schema.dump(current_user), 200
