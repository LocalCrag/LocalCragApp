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


def rate_limits_enabled(mail: bool = False) -> bool:
    """
    Whether a limit is enforced.

    RATE_LIMIT_ENABLED switches every limit. MAIL_RATE_LIMIT_ENABLED switches only the
    limits on views that send mail, so turning it off keeps the login and two-factor limits.
    """
    if not current_app.config.get("RATE_LIMIT_ENABLED", True):
        return False
    if mail and not current_app.config.get("MAIL_RATE_LIMIT_ENABLED", True):
        return False
    return True


def limit_by_ip(bucket: str, max_calls: int, window_seconds: int, mail: bool = False):
    """Limit a view by client address. Skipped when rate limits are off (see rate_limits_enabled)."""

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if rate_limits_enabled(mail=mail):
                _enforce(bucket, max_calls, window_seconds)
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def limit_mail(bucket: str, max_calls: int, window_seconds: int):
    """Per-address limit for views that send mail. MAIL_RATE_LIMIT_ENABLED also switches it."""
    return limit_by_ip(bucket, max_calls, window_seconds, mail=True)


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
    limit_by_account(bucket, recipient, MAIL_RECIPIENT_MAX, MAIL_RECIPIENT_WINDOW, mail=True)


def warn_if_rate_limits_disabled(app) -> None:
    """Logs a warning at startup when a rate-limit switch is off."""
    if not app.config.get("RATE_LIMIT_ENABLED", True):
        app.logger.warning(
            "RATE_LIMIT_ENABLED is off: login, two-factor and mail endpoints are not rate limited. "
            "Do not run a public instance like this."
        )
    elif not app.config.get("MAIL_RATE_LIMIT_ENABLED", True):
        app.logger.warning(
            "MAIL_RATE_LIMIT_ENABLED is off: endpoints that send mail are not rate limited. "
            "Login and two-factor limits stay on."
        )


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


def limit_by_account(bucket: str, account: str, max_calls: int, window_seconds: int, mail: bool = False) -> None:
    """
    Counts one attempt for an account, whichever address it comes from.

    Guessing one account's password from many addresses passes the per-address limit,
    so login also counts by account. The key is an HMAC of the account name, so unknown
    and known accounts behave the same. Skipped when rate limits are off; pass mail=True
    for limits on sending mail, which MAIL_RATE_LIMIT_ENABLED also switches.
    """
    if rate_limits_enabled(mail=mail):
        _enforce(bucket, max_calls, window_seconds, client_key=_account_key(account))


def account_limit_reached(bucket: str, account: str, max_calls: int, window_seconds: int) -> bool:
    """Whether an account already used up its attempts, without counting a new one."""
    if not rate_limits_enabled():
        return False
    since = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(seconds=window_seconds)
    with db.engine.begin() as connection:
        count = connection.execute(
            text(
                """
                SELECT count(*) FROM rate_limit_hits
                WHERE bucket = :bucket AND client_key = :client_key AND hit_at >= :since
                """
            ),
            {"bucket": bucket, "client_key": _account_key(account), "since": since},
        ).scalar_one()
    return count >= max_calls


def clear_account_limit(bucket: str, account: str) -> None:
    """Forgets the counted attempts for an account, for example after a successful login."""
    with db.engine.begin() as connection:
        connection.execute(
            text("DELETE FROM rate_limit_hits WHERE bucket = :bucket AND client_key = :client_key"),
            {"bucket": bucket, "client_key": _account_key(account)},
        )


def count_account_attempt(bucket: str, account: str, window_seconds: int) -> int:
    """
    Records one attempt for an account and returns how many fall inside the window.

    Unlike limit_by_account this never raises and ignores MAIL_RATE_LIMIT_ENABLED.
    Callers use it as a hard cap on guesses for one code, not as a request rate limit.
    """
    now = datetime.datetime.now(datetime.timezone.utc)
    since = now - datetime.timedelta(seconds=window_seconds)
    client_key = _account_key(account)
    with db.engine.begin() as connection:
        connection.execute(
            text("SELECT pg_advisory_xact_lock(hashtext(:lock_key)::bigint)"),
            {"lock_key": f"{bucket}:{client_key}"},
        )
        connection.execute(
            text(
                """
                INSERT INTO rate_limit_hits (bucket, client_key, hit_at)
                VALUES (:bucket, :client_key, :hit_at)
                """
            ),
            {"bucket": bucket, "client_key": client_key, "hit_at": now},
        )
        return connection.execute(
            text(
                """
                SELECT count(*) FROM rate_limit_hits
                WHERE bucket = :bucket AND client_key = :client_key AND hit_at >= :since
                """
            ),
            {"bucket": bucket, "client_key": client_key, "since": since},
        ).scalar_one()


def _account_key(account: str) -> str:
    return hash_client_address(f"account:{account.strip().lower()}")


def _enforce(bucket: str, max_calls: int, window_seconds: int, client_key: str | None = None) -> None:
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
        if count < max_calls:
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
