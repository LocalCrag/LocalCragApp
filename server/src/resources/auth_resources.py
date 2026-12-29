import secrets
from datetime import datetime
from functools import lru_cache

import pytz
from flask import jsonify, request
from flask.views import MethodView
from webargs.flaskparser import parser

from error_handling.http_exceptions.too_many_requests import TooManyRequests
from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from helpers.user_helpers import drop_pre_activation_sign_ins
from marshmallow_schemas.auth_response_schema import auth_response_schema
from marshmallow_schemas.simple_message_schema import simple_message_schema
from messages.marshalling_objects import AuthResponse, SimpleMessage
from messages.messages import ResponseMessage
from models.passkey_credential import PasskeyCredential
from models.session import Session
from models.user import User
from util.auth_session import (
    clear_request_session_cache,
    clear_session_cookies,
    create_session_for_user,
    load_request_session,
    session_required,
    set_session_cookies,
)
from util.email import (
    notify_credential_change,
    send_create_user_email,
    send_forgot_password_email,
)
from util.password_policy import validate_new_password
from util.rate_limit import (
    clear_failures,
    failures_limit_reached,
    limit_by_ip,
    limit_public_mail_recipient,
    limit_reset_mail_recipient,
    record_failure,
    remember_known_address,
)
from util.token_hash import hash_token, issue_link_token, reissued_link_token
from util.two_factor import (
    begin_password_two_factor,
    begin_reset_two_factor,
    clear_authenticator,
    user_has_two_factor,
)
from util.webauthn_passkeys import authenticate_passkey
from webargs_schemas.activate_account_args import (
    activate_account_args,
    activation_details_args,
)
from webargs_schemas.forgot_password_args import forgot_password_args
from webargs_schemas.login_args import login_args
from webargs_schemas.reset_password_args import reset_password_args


def _reject_if_not_activated(user: User):
    """Sign-in waits until the person has opened the link in the activation mail."""
    if not user.activated:
        raise Unauthorized(ResponseMessage.USER_NOT_ACTIVATED.value)


def record_user_login(user: User):
    """
    Stores the time of a completed sign-in and remembers the client network for the account.

    The account-wide ceiling on failed logins does not block a remembered network, so
    failures sent from elsewhere cannot lock the owner out from where they usually sign in.
    """
    now = datetime.now(pytz.utc)
    user.last_login_at = now
    user.last_seen_at = now
    db.session.add(user)
    remember_known_address(user.email)


def _auth_response(message: str, user: User, status: int = 200):
    body = auth_response_schema.dump(AuthResponse(message, user))
    response = jsonify(body)
    response.status_code = status
    return response


# Only wrong passwords count. Each client address gets a few for an account, so one client
# cannot lock the owner out. All addresses together get many more, which still bounds
# guessing from many addresses. That account-wide ceiling does not apply to an address
# that completed a sign-in to the account before (see record_user_login), so it cannot be
# used to lock the owner out either. A successful login clears the count of its own address,
# and a password reset clears every count for the account and forgets the known addresses.
LOGIN_FAILURE_BUCKET = "login-failed"
LOGIN_FAILURE_PER_ADDRESS_MAX = 10
LOGIN_FAILURE_ACCOUNT_MAX = 100
LOGIN_FAILURE_WINDOW = 60 * 60


@lru_cache(maxsize=1)
def _dummy_password_hash() -> str:
    return User.generate_hash(secrets.token_urlsafe(32))


class UserLogin(MethodView):

    @limit_by_ip("login", 10, 15 * 60)
    def post(self):
        """
        Logs in a user into the application.
        """
        data = parser.parse(login_args, request)
        email_canonical = data["email"].lower()
        # Checked before the hash runs, so a blocked client costs no hashing. Unknown
        # accounts are counted the same way, so the limit does not reveal which exist.
        if failures_limit_reached(
            LOGIN_FAILURE_BUCKET,
            email_canonical,
            LOGIN_FAILURE_PER_ADDRESS_MAX,
            LOGIN_FAILURE_ACCOUNT_MAX,
            LOGIN_FAILURE_WINDOW,
        ):
            raise TooManyRequests(ResponseMessage.TOO_MANY_REQUESTS.value)
        current_user = User.find_by_email(email_canonical)

        # Unknown addresses and passkey-only accounts hash against a dummy value,
        # so the response time does not tell them apart from a wrong password.
        stored_hash = current_user.password if current_user and current_user.password else _dummy_password_hash()
        password_matches = User.verify_hash(data["password"], stored_hash)
        if current_user and current_user.password and password_matches:
            clear_failures(LOGIN_FAILURE_BUCKET, email_canonical, this_address_only=True)
            _reject_if_not_activated(current_user)
            if user_has_two_factor(current_user):
                db.session.commit()
                return jsonify(begin_password_two_factor(current_user)), 202

            record_user_login(current_user)
            session = create_session_for_user(current_user)
            db.session.commit()
            response = _auth_response(ResponseMessage.LOGIN_SUCCESS.value, current_user, status=202)
            set_session_cookies(response, session)
            return response
        else:
            record_failure(LOGIN_FAILURE_BUCKET, email_canonical, LOGIN_FAILURE_WINDOW)
            raise Unauthorized(ResponseMessage.WRONG_CREDENTIALS.value)


class UserLogout(MethodView):
    @session_required()
    def post(self):
        """
        Ends the current browser session.
        """
        session = load_request_session()
        if session is not None:
            session.delete()
            db.session.commit()
            clear_request_session_cache()
        simple_message = SimpleMessage(ResponseMessage.ACCESS_TOKEN_REVOKED.value)
        response = jsonify(simple_message_schema.dump(simple_message))
        clear_session_cookies(response)
        return response, 200


class CurrentUser(MethodView):
    def get(self):
        """
        Returns the user for the current session cookie, or 401 if unauthenticated.
        """
        session = load_request_session()
        if session is None:
            raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
        return _auth_response(ResponseMessage.LOGIN_SUCCESS.value, session.user)


class SessionCheck(MethodView):
    @session_required()
    def get(self):
        """
        Answers 204 for a valid session cookie and 401 otherwise, with no body.

        The proxies (client nginx, Traefik) call it before they buffer an upload, so an
        anonymous client cannot make them store a large body. It accepts the same
        sessions as the upload endpoint and does not create, extend or end one.
        """
        return "", 204


class ForgotPassword(MethodView):
    @limit_by_ip("forgot-password", 5, 60 * 60)
    def post(self):
        """
        Sends a password reset mail when the address belongs to an account.

        Unknown addresses get the same response and no mail, so the result does
        not reveal whether the address is registered.
        """
        data = parser.parse(forgot_password_args, request)
        email_canonical = data["email"].lower()
        limit_reset_mail_recipient("forgot-password-recipient", email_canonical)
        user = User.find_by_email(email_canonical)
        if user and user.activated:
            # A link that is still valid is mailed again unchanged. Replacing it on every request
            # would let anyone invalidate the link the account owner just received.
            token = reissued_link_token(
                "reset-password", user.email, user.reset_password_hash, user.reset_password_hash_created
            )
            if token is None:
                token, user.reset_password_hash, user.reset_password_hash_created = issue_link_token(
                    "reset-password", user.email
                )
                db.session.add(user)
                db.session.commit()
            send_forgot_password_email(user, token)

        simple_message = SimpleMessage(ResponseMessage.RESET_PASSWORD_MAIL_SENT.value)
        return simple_message_schema.dump(simple_message), 200


class ResendActivation(MethodView):
    @limit_by_ip("resend-activation", 5, 60 * 60)
    def post(self):
        """
        Sends the activation mail again when the address belongs to an account that is not active yet.

        Unknown addresses and accounts that are already active get the same response and no mail.
        The password stays as it is. A passkey account gets the passkey copy of the mail.
        """
        data = parser.parse(forgot_password_args, request)
        email_canonical = data["email"].lower()
        limit_public_mail_recipient("resend-activation-recipient", email_canonical)
        user = User.find_by_email(email_canonical)
        if user and not user.activated:
            # As for reset links: a link that is still valid is mailed again unchanged.
            token = reissued_link_token("activation", user.email, user.activation_hash, user.activation_hash_created)
            if token is None:
                token, user.activation_hash, user.activation_hash_created = issue_link_token("activation", user.email)
                db.session.add(user)
                db.session.commit()
            send_create_user_email(None, user, token, passkey=user.password is None)

        simple_message = SimpleMessage(ResponseMessage.ACTIVATION_MAIL_SENT.value)
        return simple_message_schema.dump(simple_message), 200


def reset_link_still_valid(user: User, reset_token: str | None) -> bool:
    """
    True when this reset id still belongs to the account and is younger than 24 hours.

    reset_token is the stored hash, as kept on a reset challenge, not the token from the link.
    """
    if not reset_token or user.reset_password_hash is None or user.reset_password_hash_created is None:
        return False
    if str(user.reset_password_hash) != str(reset_token):
        return False
    hash_age = datetime.now(pytz.utc) - user.reset_password_hash_created
    return divmod(hash_age.total_seconds(), 60 * 60 * 24)[0] <= 0.0


def apply_password_reset(user: User, password_hash: str) -> None:
    """
    Stores the new password and ends the previous ways into the account.

    The caller commits. The reset link is proof of the inbox, so a passkey or
    authenticator enrolled from a stolen session does not survive and is not
    required before this runs. Outstanding reset and email-change links are dropped.
    """
    user.password = password_hash
    user.mark_password_changed()
    user.reset_password_hash = None
    user.reset_password_hash_created = None
    user.new_email = None
    user.new_email_hash = None
    user.new_email_cancel_hash = None
    user.new_email_hash_created = None
    Session.revoke_all_for_user(user.id)
    clear_failures(LOGIN_FAILURE_BUCKET, user.email)
    PasskeyCredential.query.filter_by(user_id=user.id).delete(synchronize_session=False)
    clear_authenticator(user)
    db.session.add(user)


class ResetPassword(MethodView):
    # Each accepted request hashes the new password, and with email codes on the link stays usable.
    @limit_by_ip("reset-password", 10, 15 * 60)
    def post(self):
        """
        Resets a user's password.

        When email codes are on, the new password and the session revocation wait
        until that code matches. The reset link alone does not lock the account.
        """
        data = parser.parse(reset_password_args, request)
        user = User.find_by_reset_password_hash(data["resetPasswordHash"])
        if not user or not reset_link_still_valid(user, hash_token(data["resetPasswordHash"])):
            raise Unauthorized(ResponseMessage.RESET_PASSWORD_HASH_INVALID.value)
        _reject_if_not_activated(user)
        validate_new_password(data["newPassword"])
        password_hash = User.generate_hash(data["newPassword"])
        # Email codes are the second factor. An authenticator is not: the link proves
        # the inbox, and a secret from a stolen session must not block the reset.
        if user.email_two_factor_enabled:
            return jsonify(begin_reset_two_factor(user, password_hash)), 202
        apply_password_reset(user, password_hash)
        record_user_login(user)
        session = create_session_for_user(user)
        db.session.commit()
        notify_credential_change(user, "password_reset")
        response = _auth_response(ResponseMessage.PASSWORD_RESET.value, user, status=202)
        set_session_cookies(response, session)
        return response


def _activation_link_still_valid(user: User) -> bool:
    """True when the activation link is younger than 24 hours."""
    if user.activation_hash_created is None:
        return False
    hash_age = datetime.now(pytz.utc) - user.activation_hash_created
    return divmod(hash_age.total_seconds(), 60 * 60 * 24)[0] <= 0.0


def _user_for_activation(activation_hash):
    """The account this unused mail link belongs to. Expired links count as unused and invalid."""
    user = User.find_by_activation_hash(activation_hash)
    if not user or user.activated or not _activation_link_still_valid(user):
        raise Unauthorized(ResponseMessage.ACTIVATION_HASH_INVALID.value)
    return user


class ActivationDetails(MethodView):
    def post(self):
        """
        Says whether this link belongs to a password account or a passkey account.
        Does not return the address and does not activate the account.
        """
        data = parser.parse(activation_details_args, request)
        user = _user_for_activation(data["activationHash"])
        return {"hasPassword": user.password is not None}, 200


class ActivateAccount(MethodView):
    # A wrong password costs a hash and leaves the link usable.
    @limit_by_ip("activate-account", 10, 15 * 60)
    def post(self):
        """
        Activates the account and signs in when the password matches.
        A wrong password leaves the account unchanged.
        """
        data = parser.parse(activate_account_args, request)
        user = _user_for_activation(data["activationHash"])
        email = data["email"].lower()
        if user.email != email:
            raise Unauthorized(ResponseMessage.WRONG_CREDENTIALS.value)
        if user.password:
            if not data.get("password") or not User.verify_hash(data["password"], user.password):
                raise Unauthorized(ResponseMessage.WRONG_CREDENTIALS.value)
            # Passkeys and second factors of an unactivated account were set up before anyone
            # proved the inbox. The mailed password is what proves it here, so they go.
            drop_pre_activation_sign_ins(user)
        else:
            # The link proves the inbox. The passkey proves it is the same person who registered.
            credential = data.get("credential")
            if not credential:
                raise Unauthorized(ResponseMessage.WRONG_CREDENTIALS.value)
            authenticated = authenticate_passkey(credential)
            if authenticated.id != user.id:
                db.session.rollback()
                raise Unauthorized(ResponseMessage.WRONG_CREDENTIALS.value)

        user.activated = True
        user.activated_at = datetime.now(pytz.utc)
        user.activation_hash = None
        user.activation_hash_created = None
        db.session.add(user)
        if user_has_two_factor(user):
            db.session.commit()
            return jsonify(begin_password_two_factor(user)), 202

        record_user_login(user)
        session = create_session_for_user(user)
        db.session.commit()
        response = _auth_response(ResponseMessage.LOGIN_SUCCESS.value, user, status=202)
        set_session_cookies(response, session)
        return response
