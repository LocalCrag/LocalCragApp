from error_handling.http_exceptions.bad_request import BadRequest
from messages.messages import ResponseMessage

MIN_PASSWORD_LENGTH = 12


def validate_new_password(password: str | None) -> None:
    """Rejects a new password that is shorter than the minimum length.

    Guessability is checked in the client. The server only enforces the length.
    """
    if not password or len(password) < MIN_PASSWORD_LENGTH:
        raise BadRequest(ResponseMessage.PASSWORD_TOO_SHORT.value)
