"""Bearer tokens are stored only as a SHA-256, so a database read does not yield working ones."""

import hashlib
from uuid import uuid4


def hash_token(token) -> str:
    """Hex SHA-256 of a token. The tokens are random, so no salt or slow hash is needed."""
    return hashlib.sha256(str(token).encode()).hexdigest()


def new_link_token() -> tuple[str, str]:
    """A token for an emailed link, and the hash to store in its place."""
    token = str(uuid4())
    return token, hash_token(token)
