"""
Authenticator secrets are stored encrypted with TOTP_ENCRYPTION_KEY.

The key is a separate setting so that changing SECRET_KEY does not lock anyone
out of their authenticator. Losing or changing TOTP_ENCRYPTION_KEY does: every
user with an authenticator then has to sign in with email codes or a reset
link and set it up again.
"""

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken
from flask import current_app

PREFIX = "fernet:"
MIN_KEY_LENGTH = 32


class TotpKeyMissing(Exception):
    """TOTP_ENCRYPTION_KEY is not set, so authenticator secrets cannot be stored or read."""


class TotpSecretUnreadable(RuntimeError):
    """A stored authenticator secret cannot be decrypted with the current TOTP_ENCRYPTION_KEY."""


def fernet_for(key: str) -> Fernet:
    """Any string of at least 32 characters works, for example the output of `openssl rand -hex 32`."""
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(key.encode()).digest()))


def _fernet() -> Fernet:
    key = current_app.config.get("TOTP_ENCRYPTION_KEY") or ""
    if not key:
        raise TotpKeyMissing()
    return fernet_for(key)


def totp_encryption_available() -> bool:
    return bool(current_app.config.get("TOTP_ENCRYPTION_KEY"))


def seal_totp_secret(secret: str) -> str:
    return PREFIX + _fernet().encrypt(secret.encode()).decode()


def open_totp_secret(stored: str | None) -> str | None:
    """
    The base32 secret, or None. A value without the prefix predates encryption.
    The migration encrypts those, so one only shows up if it was written by hand.
    """
    if not stored:
        return None
    if not stored.startswith(PREFIX):
        return stored
    try:
        return _fernet().decrypt(stored.removeprefix(PREFIX).encode()).decode()
    except InvalidToken as exc:
        raise TotpSecretUnreadable(
            "TOTP_ENCRYPTION_KEY does not match the key the authenticator secrets were stored with."
        ) from exc
