"""Proof that the person holding the session also holds a login factor."""

from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from messages.messages import ResponseMessage
from models.user import User
from util.rate_limit import clear_account_limit, limit_by_account
from util.webauthn_passkeys import authenticate_passkey

# Each check hashes a password or verifies a passkey. Count them per account, so a stolen
# session cannot guess the password without limit and one account cannot tie up the workers.
STEP_UP_BUCKET = "step-up"
STEP_UP_MAX_ATTEMPTS = 10
STEP_UP_WINDOW_SECONDS = 60 * 60

# A correct password clears the count above, so it alone does not bound how often a session
# that knows the password can make the server hash. This count covers every check, right or
# wrong, and is never cleared.
STEP_UP_CHECKS_BUCKET = "step-up-checks"
STEP_UP_MAX_CHECKS = 30


def count_step_up_attempt(user: User) -> None:
    """Counts one step-up attempt for the account. Raises TooManyRequests once a limit is used up."""
    limit_by_account(STEP_UP_CHECKS_BUCKET, str(user.id), STEP_UP_MAX_CHECKS, STEP_UP_WINDOW_SECONDS)
    limit_by_account(STEP_UP_BUCKET, str(user.id), STEP_UP_MAX_ATTEMPTS, STEP_UP_WINDOW_SECONDS)


def clear_step_up_attempts(user: User) -> None:
    """Forgets the counted attempts after the account holder proved a login factor."""
    clear_account_limit(STEP_UP_BUCKET, str(user.id))


def require_step_up(user: User, password: str | None, credential: dict | None) -> None:
    """
    A session is not enough to add a passkey or change the authenticator.

    An account with a password must send that password, the same check as turning
    the authenticator off. An account with no password must send an assertion from
    a passkey already stored for that account. A passkey planted earlier cannot
    stand in for the password.
    """
    # Counted before the hash runs, so a used-up limit costs no hashing.
    count_step_up_attempt(user)
    if user.password is not None:
        if not password or not User.verify_hash(password, user.password):
            raise Unauthorized(ResponseMessage.OLD_PASSWORD_INCORRECT.value)
        clear_step_up_attempts(user)
        return
    if not credential:
        raise Unauthorized(ResponseMessage.OLD_PASSWORD_INCORRECT.value)
    authenticated = authenticate_passkey(credential)
    if authenticated.id != user.id:
        db.session.rollback()
        raise Unauthorized(ResponseMessage.OLD_PASSWORD_INCORRECT.value)
    clear_step_up_attempts(user)
