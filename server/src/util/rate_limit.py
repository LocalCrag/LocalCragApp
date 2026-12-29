"""Shared rate limits for public endpoints.

Counts live in Postgres so every Gunicorn worker enforces the same limit.
The client address is the socket peer unless TRUSTED_PROXY_HOPS says how many
reverse proxies append X-Forwarded-For. With one hop, a header of
"spoofed, 203.0.113.5" counts as 203.0.113.5, the address the proxy added.
IPv6 clients are counted by their /64 network (see client_network).
The stored key is an HMAC of that address, so the table does not contain the IP.
"""

import datetime
import hashlib
import hmac
import ipaddress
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

# An IPv6 host is usually given a whole /64 and can send from any address in it,
# so all addresses of one /64 share a count. IPv4 addresses count one by one.
IPV6_CLIENT_PREFIX = 64

# Client networks that completed a sign-in to an account. The account-wide ceilings on
# failed logins and reset mails do not apply to them, so requests sent from elsewhere
# cannot lock the owner out from where they usually sign in. The per-address limits
# still apply. Rows live much longer than counted hits, so the general cleanup skips them.
KNOWN_ADDRESS_BUCKET = "known-address"
KNOWN_ADDRESS_TTL = datetime.timedelta(days=60)


def rate_limits_enabled() -> bool:
    """Whether rate limits are enforced. RATE_LIMIT_ENABLED switches every limit."""
    return bool(current_app.config.get("RATE_LIMIT_ENABLED", True))


def limit_by_ip(bucket: str, max_calls: int, window_seconds: int):
    """Limit a view by client address. Skipped when rate limits are off (see rate_limits_enabled)."""

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if rate_limits_enabled():
                _enforce(bucket, max_calls, window_seconds)
            return fn(*args, **kwargs)

        return wrapper

    return decorator


# Mails to one address, whichever clients ask for them. Only admins can trigger mails counted
# this way, so the whole quota of an address may be shared.
MAIL_RECIPIENT_MAX = 5
MAIL_RECIPIENT_WINDOW = 60 * 60


def limit_mail_recipient(bucket: str, recipient: str) -> None:
    """
    Limits mails to one recipient across all client addresses.

    The per-address limit does not stop someone using many addresses to flood one
    inbox. The key is the address whether or not an account exists, so the limit
    does not reveal registered addresses. For mails that anyone can request, use
    limit_public_mail_recipient, so one client cannot use up the quota of an address.
    """
    limit_by_account(bucket, recipient, MAIL_RECIPIENT_MAX, MAIL_RECIPIENT_WINDOW)


# Sign-up and activation mails that anyone can request. Counted like reset mails: a few per
# client address and more for all addresses together. Sign-up by password and by passkey share
# a bucket because both mail the same address.
PUBLIC_MAIL_PER_ADDRESS_MAX = 3
PUBLIC_MAIL_RECIPIENT_MAX = 15
PUBLIC_MAIL_WINDOW = 60 * 60


def limit_public_mail_recipient(bucket: str, recipient: str) -> None:
    """
    Limits public sign-up and activation mails to one recipient, per client address and across all addresses.

    Works like limit_reset_mail_recipient, so one client cannot keep the owner of an address
    from getting their activation mail.
    """
    limit_by_account_and_address(
        bucket, recipient, PUBLIC_MAIL_PER_ADDRESS_MAX, PUBLIC_MAIL_RECIPIENT_MAX, PUBLIC_MAIL_WINDOW
    )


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
    so requests it rejects do not count against the account. A known address (see
    remember_known_address) is held to its own limit only and does not count against the
    account. Skipped when rate limits are off.
    """
    if not rate_limits_enabled():
        return
    _enforce(_account_address_bucket(bucket, account), per_address_max, window_seconds)
    if is_known_address(account):
        return
    _enforce(bucket, account_max, window_seconds, client_key=_account_key(account))


def failures_limit_reached(
    bucket: str, account: str, per_address_max: int, account_max: int, window_seconds: int
) -> bool:
    """
    Whether this client address, or all addresses together, used up the failed attempts for an account.

    Reading does not count an attempt. Callers count failures with record_failure, so a
    correct attempt from an address under its limit is not blocked by failures from others
    until the much higher account ceiling is reached. The account ceiling does not apply to
    a known address (see remember_known_address), so failures sent from elsewhere cannot
    lock the owner out from where they usually sign in.
    """
    if not rate_limits_enabled():
        return False
    if _count(_account_address_bucket(bucket, account), _client_key(), window_seconds) >= per_address_max:
        return True
    return _count(bucket, _account_key(account), window_seconds) >= account_max and not is_known_address(account)


def record_failure(bucket: str, account: str, window_seconds: int) -> None:
    """Counts one failed attempt for an account, from this client address and for the account overall."""
    if not rate_limits_enabled():
        return
    _enforce(_account_address_bucket(bucket, account), None, window_seconds)
    _enforce(bucket, None, window_seconds, client_key=_account_key(account))


def clear_failures(bucket: str, account: str, this_address_only: bool = False) -> None:
    """
    Forgets failed attempts for an account.

    With this_address_only, only the count of the current client address is dropped and the
    account-wide count stays, so a successful login does not reset the bound on guessing.
    Otherwise every address and the account-wide count are dropped, for example after a reset,
    and the addresses that signed in to the account are forgotten.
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
        connection.execute(
            text("DELETE FROM rate_limit_hits WHERE bucket = :bucket"),
            {"bucket": _account_address_bucket(KNOWN_ADDRESS_BUCKET, account)},
        )


def remember_known_address(account: str) -> None:
    """
    Marks the current client network as one that signed in to an account, for KNOWN_ADDRESS_TTL.

    Call it once a sign-in is complete, after every factor. Another sign-in from the same
    network starts the period again. Skipped when rate limits are off.
    """
    if not rate_limits_enabled():
        return
    now = datetime.datetime.now(datetime.timezone.utc)
    bucket = _account_address_bucket(KNOWN_ADDRESS_BUCKET, account)
    client_key = _client_key()
    with db.engine.begin() as connection:
        connection.execute(
            text("SELECT pg_advisory_xact_lock(hashtext(:lock_key)::bigint)"),
            {"lock_key": f"{bucket}:{client_key}"},
        )
        connection.execute(
            text("DELETE FROM rate_limit_hits WHERE bucket = :bucket AND client_key = :client_key"),
            {"bucket": bucket, "client_key": client_key},
        )
        connection.execute(
            text("""
                INSERT INTO rate_limit_hits (bucket, client_key, hit_at)
                VALUES (:bucket, :client_key, :hit_at)
                """),
            {"bucket": bucket, "client_key": client_key, "hit_at": now},
        )
        # Known addresses are skipped by the cleanup in _enforce, so expire them here.
        connection.execute(
            text("""
                DELETE FROM rate_limit_hits
                WHERE id IN (
                    SELECT id FROM rate_limit_hits
                    WHERE bucket LIKE :known_prefix AND hit_at < :oldest
                    LIMIT 200
                    FOR UPDATE SKIP LOCKED
                )
                """),
            {"known_prefix": f"{KNOWN_ADDRESS_BUCKET}:%", "oldest": now - KNOWN_ADDRESS_TTL},
        )


def is_known_address(account: str) -> bool:
    """Whether the current client network signed in to an account within KNOWN_ADDRESS_TTL."""
    window = int(KNOWN_ADDRESS_TTL.total_seconds())
    return _count(_account_address_bucket(KNOWN_ADDRESS_BUCKET, account), _client_key(), window) > 0


def _account_address_bucket(bucket: str, account: str) -> str:
    """Bucket for one account and any client address. The client key then holds the address."""
    # bucket is at most 64 characters: up to 15 for the name, a colon and 48 of the account HMAC.
    return f"{bucket[:15]}:{_account_key(account)[:48]}"


def warn_if_rate_limits_disabled(app) -> None:
    """Logs a warning at startup when rate limits are off."""
    if not app.config.get("RATE_LIMIT_ENABLED", True):
        app.logger.warning(
            "RATE_LIMIT_ENABLED is off: login, two-factor and mail endpoints are not rate limited. "
            "Do not run a public instance like this."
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


def client_network(address: str) -> str:
    """
    The network an address is counted under: the IPv4 address itself, or its IPv6 /64.

    An IPv4-mapped IPv6 address (::ffff:203.0.113.5) counts as the IPv4 address. A value
    that is not an IP address is returned as it is.
    """
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return address
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped is not None:
            return str(ip.ipv4_mapped)
        # Built from the integer, so a zone index (fe80::1%eth0) does not end up in the key.
        return str(ipaddress.IPv6Network((int(ip), IPV6_CLIENT_PREFIX), strict=False))
    return str(ip)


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
    return hash_client_address(client_network(address))


def limit_by_account(bucket: str, account: str, max_calls: int, window_seconds: int) -> None:
    """
    Counts one attempt for an account, whichever address it comes from.

    Guessing one account's password from many addresses passes the per-address limit,
    so login also counts by account. The key is an HMAC of the account name, so unknown
    and known accounts behave the same. Skipped when rate limits are off.
    """
    if rate_limits_enabled():
        _enforce(bucket, max_calls, window_seconds, client_key=_account_key(account))


def account_limit_reached(bucket: str, account: str, max_calls: int, window_seconds: int) -> bool:
    """Whether an account already used up its attempts, without counting a new one."""
    if not rate_limits_enabled():
        return False
    return _count(bucket, _account_key(account), window_seconds) >= max_calls


def take_from_account_budget(bucket: str, account: str, wanted: int, max_units: int, window_seconds: int) -> int:
    """
    Takes up to `wanted` units from an account's budget and returns how many it got.

    Unlike limit_by_account this never raises: the caller decides what to do with the part
    that did not fit. Returns `wanted` when rate limits are off.
    """
    if wanted <= 0:
        return 0
    if not rate_limits_enabled():
        return wanted
    now = datetime.datetime.now(datetime.timezone.utc)
    since = now - datetime.timedelta(seconds=window_seconds)
    client_key = _account_key(account)
    with db.engine.begin() as connection:
        # Serialize this bucket and account so two workers cannot both take the last units.
        connection.execute(
            text("SELECT pg_advisory_xact_lock(hashtext(:lock_key)::bigint)"),
            {"lock_key": f"{bucket}:{client_key}"},
        )
        connection.execute(
            text("""
                DELETE FROM rate_limit_hits
                WHERE bucket = :bucket AND client_key = :client_key AND hit_at < :since
                """),
            {"bucket": bucket, "client_key": client_key, "since": since},
        )
        used = connection.execute(
            text("""
                SELECT count(*) FROM rate_limit_hits
                WHERE bucket = :bucket AND client_key = :client_key AND hit_at >= :since
                """),
            {"bucket": bucket, "client_key": client_key, "since": since},
        ).scalar_one()
        granted = max(0, min(wanted, max_units - used))
        if granted:
            connection.execute(
                text("""
                    INSERT INTO rate_limit_hits (bucket, client_key, hit_at)
                    VALUES (:bucket, :client_key, :hit_at)
                    """),
                [{"bucket": bucket, "client_key": client_key, "hit_at": now} for _ in range(granted)],
            )
    return granted


def _count(bucket: str, client_key: str, window_seconds: int) -> int:
    since = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(seconds=window_seconds)
    with db.engine.begin() as connection:
        return connection.execute(
            text("""
                SELECT count(*) FROM rate_limit_hits
                WHERE bucket = :bucket AND client_key = :client_key AND hit_at >= :since
                """),
            {"bucket": bucket, "client_key": client_key, "since": since},
        ).scalar_one()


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

    Unlike limit_by_account this never raises and ignores RATE_LIMIT_ENABLED.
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
            text("""
                INSERT INTO rate_limit_hits (bucket, client_key, hit_at)
                VALUES (:bucket, :client_key, :hit_at)
                """),
            {"bucket": bucket, "client_key": client_key, "hit_at": now},
        )
        return connection.execute(
            text("""
                SELECT count(*) FROM rate_limit_hits
                WHERE bucket = :bucket AND client_key = :client_key AND hit_at >= :since
                """),
            {"bucket": bucket, "client_key": client_key, "since": since},
        ).scalar_one()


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
            text("""
                DELETE FROM rate_limit_hits
                WHERE bucket = :bucket AND client_key = :client_key AND hit_at < :since
                """),
            {"bucket": bucket, "client_key": client_key, "since": since},
        )
        # Drop long-expired rows for other clients without waiting on a row another
        # worker is already cleaning up.
        connection.execute(
            text("""
                DELETE FROM rate_limit_hits
                WHERE id IN (
                    SELECT id FROM rate_limit_hits
                    WHERE hit_at < :oldest AND bucket NOT LIKE :known_prefix
                    LIMIT 200
                    FOR UPDATE SKIP LOCKED
                )
                """),
            {"oldest": now - max(window, _RETENTION), "known_prefix": f"{KNOWN_ADDRESS_BUCKET}:%"},
        )
        count = connection.execute(
            text("""
                SELECT count(*) FROM rate_limit_hits
                WHERE bucket = :bucket AND client_key = :client_key AND hit_at >= :since
                """),
            {"bucket": bucket, "client_key": client_key, "since": since},
        ).scalar_one()
        if max_calls is None or count < max_calls:
            connection.execute(
                text("""
                    INSERT INTO rate_limit_hits (bucket, client_key, hit_at)
                    VALUES (:bucket, :client_key, :hit_at)
                    """),
                {"bucket": bucket, "client_key": client_key, "hit_at": now},
            )
            allowed = True
    if not allowed:
        raise TooManyRequests(ResponseMessage.TOO_MANY_REQUESTS.value)
