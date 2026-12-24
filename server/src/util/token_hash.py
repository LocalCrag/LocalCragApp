"""Bearer tokens are stored only as a SHA-256, so a database read does not yield working ones."""

import hashlib
import hmac
from datetime import datetime, timedelta
from uuid import UUID, uuid4

import pytz
from flask import current_app

EPOCH = datetime(1970, 1, 1, tzinfo=pytz.utc)
# The mailed links are valid for 24 hours. A link with less than an hour left is replaced
# on the next request, so a repeated mail never carries a link that is about to expire.
REISSUED_LINK_MAX_AGE = timedelta(hours=23)


def hash_token(token) -> str:
    """Hex SHA-256 of a token. The tokens are random, so no salt or slow hash is needed."""
    return hashlib.sha256(str(token).encode()).hexdigest()


def new_link_token() -> tuple[str, str]:
    """A token for an emailed link, and the hash to store in its place."""
    token = str(uuid4())
    return token, hash_token(token)


def _derived_link_token(purpose: str, email: str, issued: datetime) -> str:
    """
    The link token of one purpose for one account and issue time, in the format of a random UUID.

    It is an HMAC under SECRET_KEY, so it can be worked out again for a repeated mail while
    only its hash is stored. Without the key it is as unpredictable as a random token.
    """
    secret = current_app.config.get("SECRET_KEY") or ""
    if isinstance(secret, str):
        secret = secret.encode()
    issued_microseconds = (issued - EPOCH) // timedelta(microseconds=1)
    message = f"link-token:{purpose}:{email}:{issued_microseconds}".encode()
    digest = hmac.new(secret, message, hashlib.sha256).digest()
    return str(UUID(bytes=digest[:16], version=4))


def issue_link_token(purpose: str, email: str) -> tuple[str, str, datetime]:
    """A new token for an emailed link, the hash to store in its place, and its issue time to store with it."""
    issued = datetime.now(pytz.utc)
    token = _derived_link_token(purpose, email, issued)
    return token, hash_token(token), issued


def reissued_link_token(purpose: str, email: str, stored_hash, issued: datetime | None) -> str | None:
    """
    The token behind stored_hash, to mail the same link again, or None when a new one is needed.

    A new one is needed when there is none, when it is close to expiry, and when the stored hash
    does not belong to a token from issue_link_token (other origin, changed address or SECRET_KEY).
    """
    if not stored_hash or issued is None:
        return None
    if datetime.now(pytz.utc) - issued > REISSUED_LINK_MAX_AGE:
        return None
    token = _derived_link_token(purpose, email, issued)
    if not hmac.compare_digest(hash_token(token), str(stored_hash)):
        return None
    return token
