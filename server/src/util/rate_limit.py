"""Shared rate limits for public endpoints.

Counts live in Postgres so every Gunicorn worker enforces the same limit.
The client address is the socket peer unless TRUSTED_PROXY_HOPS says how many
reverse proxies append X-Forwarded-For. With one hop, a header of
"spoofed, 203.0.113.5" counts as 203.0.113.5, the address the proxy added.
The stored key is an HMAC of that address, so the table does not contain the IP.
"""

import datetime
import hashlib
import hmac
from functools import wraps

from flask import current_app, request
from sqlalchemy import text

from error_handling.http_exceptions.too_many_requests import TooManyRequests
from extensions import db
from messages.messages import ResponseMessage
from models.rate_limit_hit import (  # noqa: F401  (registers the table for create_all)
    RateLimitHit,
)

# Longest configured window is one hour. Keep rows a little longer so a count
# is never deleted while it still falls inside its window.
_RETENTION = datetime.timedelta(hours=2)


def limit_by_ip(bucket: str, max_calls: int, window_seconds: int):
    """Limit a view by client address. Skipped when MAIL_RATE_LIMIT_ENABLED is off."""

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if current_app.config.get("MAIL_RATE_LIMIT_ENABLED", True):
                _enforce(bucket, max_calls, window_seconds)
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def limit_mail(bucket: str, max_calls: int, window_seconds: int):
    """Mail-sending views use the same per-address limit as other public routes."""
    return limit_by_ip(bucket, max_calls, window_seconds)


# Mails to one address, whichever clients ask for them. Sign-up by password and by passkey
# share a bucket because both mail the same address.
MAIL_RECIPIENT_MAX = 5
MAIL_RECIPIENT_WINDOW = 60 * 60


def limit_mail_recipient(bucket: str, recipient: str) -> None:
    """
    Limits mails to one recipient across all client addresses.

    The per-address limit does not stop someone using many addresses to flood one
    inbox. The key is the address whether or not an account exists, so the limit
    does not reveal registered addresses.
    """
    limit_by_account(bucket, recipient, MAIL_RECIPIENT_MAX, MAIL_RECIPIENT_WINDOW)


# Password reset mails to one address. One client address may ask for a few, and all
# addresses together for more, so one client cannot use up the quota of the account owner.
RESET_MAIL_PER_ADDRESS_MAX = 3
RESET_MAIL_RECIPIENT_MAX = 15
RESET_MAIL_WINDOW = 60 * 60


def limit_reset_mail_recipient(bucket: str, recipient: str) -> None:
    """
    Limits reset mails to one recipient, first per client address, then across all addresses.

    A client that reached its own limit is turned away before its request counts against
    the shared ceiling, so it can take at most RESET_MAIL_PER_ADDRESS_MAX of that ceiling.
    The key is the address whether or not an account exists, so the limit does not reveal
    registered addresses.
    """
    limit_by_account_and_address(
        bucket, recipient, RESET_MAIL_PER_ADDRESS_MAX, RESET_MAIL_RECIPIENT_MAX, RESET_MAIL_WINDOW
    )


def limit_by_account_and_address(
    bucket: str, account: str, per_address_max: int, account_max: int, window_seconds: int
) -> None:
    """
    Counts one request for an account from this client address, and one for the account overall.

    Raises TooManyRequests when either limit is reached. The per-address limit is checked first,
    so requests it rejects do not count against the account. Skipped when MAIL_RATE_LIMIT_ENABLED is off.
    """
    if not current_app.config.get("MAIL_RATE_LIMIT_ENABLED", True):
        return
    _enforce(_account_address_bucket(bucket, account), per_address_max, window_seconds)
    _enforce(bucket, account_max, window_seconds, client_key=_account_key(account))


def failures_limit_reached(
    bucket: str, account: str, per_address_max: int, account_max: int, window_seconds: int
) -> bool:
    """
    Whether this client address, or all addresses together, used up the failed attempts for an account.

    Reading does not count an attempt. Callers count failures with record_failure, so a
    correct attempt from an address under its limit is not blocked by failures from others
    until the much higher account ceiling is reached.
    """
    if not current_app.config.get("MAIL_RATE_LIMIT_ENABLED", True):
        return False
    return _count(_account_address_bucket(bucket, account), _client_key(), window_seconds) >= per_address_max or (
        _count(bucket, _account_key(account), window_seconds) >= account_max
    )


def record_failure(bucket: str, account: str, window_seconds: int) -> None:
    """Counts one failed attempt for an account, from this client address and for the account overall."""
    if not current_app.config.get("MAIL_RATE_LIMIT_ENABLED", True):
        return
    _enforce(_account_address_bucket(bucket, account), None, window_seconds)
    _enforce(bucket, None, window_seconds, client_key=_account_key(account))


def clear_failures(bucket: str, account: str, this_address_only: bool = False) -> None:
    """
    Forgets failed attempts for an account.

    With this_address_only, only the count of the current client address is dropped and the
    account-wide count stays, so a successful login does not reset the bound on guessing.
    Otherwise every address and the account-wide count are dropped, for example after a reset.
    """
    address_bucket = _account_address_bucket(bucket, account)
    with db.engine.begin() as connection:
        if this_address_only:
            connection.execute(
                text("DELETE FROM rate_limit_hits WHERE bucket = :bucket AND client_key = :client_key"),
                {"bucket": address_bucket, "client_key": _client_key()},
            )
            return
        connection.execute(text("DELETE FROM rate_limit_hits WHERE bucket = :bucket"), {"bucket": address_bucket})
        connection.execute(
            text("DELETE FROM rate_limit_hits WHERE bucket = :bucket AND client_key = :client_key"),
            {"bucket": bucket, "client_key": _account_key(account)},
        )


def _account_address_bucket(bucket: str, account: str) -> str:
    """Bucket for one account and any client address. The client key then holds the address."""
    # bucket is at most 64 characters: up to 15 for the name, a colon and 48 of the account HMAC.
    return f"{bucket[:15]}:{_account_key(account)[:48]}"


def reset_mail_rate_limits() -> None:
    """Drop every stored hit. Tests call this between cases."""
    with db.engine.begin() as connection:
        connection.execute(text("DELETE FROM rate_limit_hits"))


def hash_client_address(address: str) -> str:
    """HMAC-SHA256 of an address. The digest is 64 hex characters and not reversible."""
    secret = current_app.config.get("SECRET_KEY") or ""
    if isinstance(secret, str):
        secret = secret.encode()
    return hmac.new(secret, address.encode(), hashlib.sha256).hexdigest()


def _client_key() -> str:
    address = request.remote_addr or ""
    hops = int(current_app.config.get("TRUSTED_PROXY_HOPS") or 0)
    if hops > 0:
        forwarded = request.headers.get("X-Forwarded-For", "")
        parts = [part.strip() for part in forwarded.split(",") if part.strip()]
        if len(parts) >= hops:
            # The trusted proxy appends the peer it saw. Earlier values are the
            # client's own header and are ignored.
            address = parts[-hops]
    return hash_client_address(address)


def limit_by_account(bucket: str, account: str, max_calls: int, window_seconds: int) -> None:
    """
    Counts one attempt for an account, whichever address it comes from.

    Guessing one account's password from many addresses passes the per-address limit,
    so login also counts by account. The key is an HMAC of the account name, so unknown
    and known accounts behave the same. Skipped when MAIL_RATE_LIMIT_ENABLED is off.
    """
    if current_app.config.get("MAIL_RATE_LIMIT_ENABLED", True):
        _enforce(bucket, max_calls, window_seconds, client_key=_account_key(account))


def account_limit_reached(bucket: str, account: str, max_calls: int, window_seconds: int) -> bool:
    """Whether an account already used up its attempts, without counting a new one."""
    if not current_app.config.get("MAIL_RATE_LIMIT_ENABLED", True):
        return False
    return _count(bucket, _account_key(account), window_seconds) >= max_calls


def _count(bucket: str, client_key: str, window_seconds: int) -> int:
    since = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(seconds=window_seconds)
    with db.engine.begin() as connection:
        return connection.execute(
            text(
                """
                SELECT count(*) FROM rate_limit_hits
                WHERE bucket = :bucket AND client_key = :client_key AND hit_at >= :since
                """
            ),
            {"bucket": bucket, "client_key": client_key, "since": since},
        ).scalar_one()


def clear_account_limit(bucket: str, account: str) -> None:
    """Forgets the counted attempts for an account, for example after a successful login."""
    with db.engine.begin() as connection:
        connection.execute(
            text("DELETE FROM rate_limit_hits WHERE bucket = :bucket AND client_key = :client_key"),
            {"bucket": bucket, "client_key": _account_key(account)},
        )


def _account_key(account: str) -> str:
    return hash_client_address(f"account:{account.strip().lower()}")


def _enforce(bucket: str, max_calls: int | None, window_seconds: int, client_key: str | None = None) -> None:
    """Counts one hit, or raises TooManyRequests when max_calls is reached. None only counts."""
    now = datetime.datetime.now(datetime.timezone.utc)
    window = datetime.timedelta(seconds=window_seconds)
    since = now - window
    if client_key is None:
        client_key = _client_key()
    allowed = False
    with db.engine.begin() as connection:
        # Serialize this bucket and client so two workers cannot both slip under the limit.
        connection.execute(
            text("SELECT pg_advisory_xact_lock(hashtext(:lock_key)::bigint)"),
            {"lock_key": f"{bucket}:{client_key}"},
        )
        connection.execute(
            text(
                """
                DELETE FROM rate_limit_hits
                WHERE bucket = :bucket AND client_key = :client_key AND hit_at < :since
                """
            ),
            {"bucket": bucket, "client_key": client_key, "since": since},
        )
        # Drop long-expired rows for other clients without waiting on a row another
        # worker is already cleaning up.
        connection.execute(
            text(
                """
                DELETE FROM rate_limit_hits
                WHERE id IN (
                    SELECT id FROM rate_limit_hits
                    WHERE hit_at < :oldest
                    LIMIT 200
                    FOR UPDATE SKIP LOCKED
                )
                """
            ),
            {"oldest": now - max(window, _RETENTION)},
        )
        count = connection.execute(
            text(
                """
                SELECT count(*) FROM rate_limit_hits
                WHERE bucket = :bucket AND client_key = :client_key AND hit_at >= :since
                """
            ),
            {"bucket": bucket, "client_key": client_key, "since": since},
        ).scalar_one()
        if max_calls is None or count < max_calls:
            connection.execute(
                text(
                    """
                    INSERT INTO rate_limit_hits (bucket, client_key, hit_at)
                    VALUES (:bucket, :client_key, :hit_at)
                    """
                ),
                {"bucket": bucket, "client_key": client_key, "hit_at": now},
            )
            allowed = True
    if not allowed:
        raise TooManyRequests(ResponseMessage.TOO_MANY_REQUESTS.value)
