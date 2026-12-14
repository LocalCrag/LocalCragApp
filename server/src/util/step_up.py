"""Proof that the person holding the session also holds a login factor."""

from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from messages.messages import ResponseMessage
from models.user import User
from util.webauthn_passkeys import authenticate_passkey


def require_step_up(user: User, password: str | None, credential: dict | None) -> None:
    """
    A session is not enough to add a passkey or change the authenticator.

    An account with a password must send that password, the same check as turning
    the authenticator off. An account with no password must send an assertion from
    a passkey already stored for that account. A passkey planted earlier cannot
    stand in for the password.
    """
    if user.password is not None:
        if not password or not User.verify_hash(password, user.password):
            raise Unauthorized(ResponseMessage.OLD_PASSWORD_INCORRECT.value)
        return
    if not credential:
        raise Unauthorized(ResponseMessage.OLD_PASSWORD_INCORRECT.value)
    authenticated = authenticate_passkey(credential)
    if authenticated.id != user.id:
        db.session.rollback()
        raise Unauthorized(ResponseMessage.OLD_PASSWORD_INCORRECT.value)
