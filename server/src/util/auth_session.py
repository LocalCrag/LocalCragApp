"""Cookie-based session auth and CSRF helpers."""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta
from functools import wraps
from typing import TYPE_CHECKING, Optional

import pytz
from flask import current_app, request
from sqlalchemy import update
from werkzeug.local import LocalProxy

from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from messages.messages import ResponseMessage
from models.session import Session
from util.device_label import describe_device

if TYPE_CHECKING:
    from models.user import User

SESSION_COOKIE_NAME = "lc_session"
CSRF_COOKIE_NAME = "lc_csrf"
CSRF_HEADER_NAME = "X-CSRF-Token"

# Paths that may mutate state without an authenticated session (or before CSRF exists).
CSRF_EXEMPT_ENDPOINTS = {
    "auth.login_api",
    "auth.forgot_password_api",
    "auth.reset_password_api",
    "auth.passkey_login_options",
    "auth.passkey_login_verify",
    "auth.passkey_signup_options",
    "auth.passkey_signup_verify",
    "auth.login_two_factor",
    "auth.login_two_factor_email",
}


def _cookie_kwargs():
    config = current_app.config
    return {
        "httponly": True,
        "secure": bool(config.get("SESSION_COOKIE_SECURE", True)),
        "samesite": config.get("SESSION_COOKIE_SAMESITE", "Lax"),
        "path": "/",
        "max_age": int(config["SESSION_LIFETIME"].total_seconds()),
    }


def _csrf_cookie_kwargs():
    kwargs = _cookie_kwargs()
    kwargs["httponly"] = False
    return kwargs


def set_session_cookies(response, session: Session):
    response.set_cookie(SESSION_COOKIE_NAME, session.cookie_value, **_cookie_kwargs())
    csrf_kwargs = _csrf_cookie_kwargs()
    response.set_cookie(CSRF_COOKIE_NAME, session.csrf_token, **csrf_kwargs)
    return response


def clear_session_cookies(response):
    kwargs = {
        "path": "/",
        "secure": bool(current_app.config.get("SESSION_COOKIE_SECURE", True)),
        "samesite": current_app.config.get("SESSION_COOKIE_SAMESITE", "Lax"),
    }
    response.delete_cookie(SESSION_COOKIE_NAME, **kwargs)
    response.delete_cookie(CSRF_COOKIE_NAME, **kwargs)
    return response


def create_session_for_user(user: User) -> Session:
    browser, operating_system = describe_device(request.headers.get("User-Agent"))
    return Session.create_for_user(
        user, current_app.config["SESSION_LIFETIME"], browser=browser, operating_system=operating_system
    )


def end_other_sessions(user: User) -> None:
    """
    Signs the account out everywhere except this browser, and commits.

    Called when a login factor is added. A session opened earlier, for example with a
    stolen password before the owner turned two-factor authentication on, must not
    outlive that change.
    """
    current = load_request_session()
    Session.revoke_others_for_user(user.id, current.id if current is not None else None)
    db.session.commit()


# How stale Session.last_used_at may get before a request writes it again. Keeps the idle
# timeout to a few minutes' precision without a write on every request.
SESSION_LAST_USED_INTERVAL = timedelta(minutes=5)

_REQUEST_SESSION_KEY = "lc.auth_session"
_REQUEST_USER_KEY = "lc.current_user"
_REQUEST_IS_MODERATOR_KEY = "lc.current_user_is_moderator"
_REQUEST_IS_ADMIN_KEY = "lc.current_user_is_admin"
_REQUEST_LOADED_KEY = "lc.auth_loaded"


def _can_commit_presence_stamp() -> bool:
    # scoped_session does not proxy private attributes such as _flushing.
    session = db.session()
    return not (session._flushing or session.new or session.dirty or session.deleted)


def touch_presence(auth_session: Session, user: User) -> None:
    """Remember that this session and its user were just used.

    Restarts the session's idle timeout and sets the user's last seen time, which the user
    management shows. Each is written at most once per SESSION_LAST_USED_INTERVAL.

    Bulk updates keep the user out of the dirty set, so slug and search listeners do not
    run for a presence stamp. The commit is required because most authenticated traffic
    is a read and would otherwise roll the change back. It must not run while this session
    is already flushing or holding other changes: get_current_user is called from
    before_flush, and committing there would finish that flush before listeners such as
    topo points run.
    """
    from models.user import User

    if not _can_commit_presence_stamp():
        return
    now = datetime.now(pytz.utc)
    session_due = _stamp_due(auth_session.last_used_at, now)
    # Checked on its own: the user may have other sessions, or a session from before
    # last_seen_at followed every use.
    user_due = _stamp_due(user.last_seen_at, now)
    if session_due:
        db.session.execute(
            update(Session).where(Session.id == auth_session.id).values(last_used_at=now),
            execution_options={"synchronize_session": False},
        )
    if user_due:
        db.session.execute(
            update(User).where(User.id == user.id).values(last_seen_at=now),
            execution_options={"synchronize_session": False},
        )
    if session_due or user_due:
        db.session.commit()


def _stamp_due(stamp: Optional[datetime], now: datetime) -> bool:
    if stamp is None:
        return True
    if stamp.tzinfo is None:
        # users.last_seen_at is stored without a time zone, in UTC.
        stamp = pytz.utc.localize(stamp)
    return now - stamp >= SESSION_LAST_USED_INTERVAL


def load_request_session() -> Optional[Session]:
    """
    Resolve the current browser session from the HttpOnly cookie.
    Cached on the current request (not flask.g, which outlives requests in tests).
    """
    environ = request.environ
    if environ.get(_REQUEST_LOADED_KEY):
        return environ.get(_REQUEST_SESSION_KEY)
    raw_id = request.cookies.get(SESSION_COOKIE_NAME)
    session = Session.find_valid(raw_id, timedelta(days=current_app.config["SESSION_IDLE_TIMEOUT_DAYS"]))
    if raw_id and session is None and _can_commit_presence_stamp():
        # Keeps the delete of an ended session. Nothing else is pending (checked above).
        db.session.commit()
    user = session.user if session is not None else None
    # Read the role while the user is still attached. A later commit can expire it.
    is_moderator = bool(user.moderator) if user is not None else False
    is_admin = bool(user.admin) if user is not None else False
    if user is not None:
        touch_presence(session, user)
    environ[_REQUEST_SESSION_KEY] = session
    environ[_REQUEST_USER_KEY] = user
    environ[_REQUEST_IS_MODERATOR_KEY] = is_moderator
    environ[_REQUEST_IS_ADMIN_KEY] = is_admin
    environ[_REQUEST_LOADED_KEY] = True
    return session


def clear_request_session_cache():
    """Drop the request-local session after logout/revocation."""
    request.environ[_REQUEST_SESSION_KEY] = None
    request.environ[_REQUEST_USER_KEY] = None
    request.environ[_REQUEST_IS_MODERATOR_KEY] = False
    request.environ[_REQUEST_IS_ADMIN_KEY] = False
    request.environ[_REQUEST_LOADED_KEY] = True


def get_current_user() -> Optional[User]:
    load_request_session()
    return request.environ.get(_REQUEST_USER_KEY)


def request_user_is_moderator() -> bool:
    load_request_session()
    return bool(request.environ.get(_REQUEST_IS_MODERATOR_KEY, False))


def request_user_is_admin() -> bool:
    load_request_session()
    return bool(request.environ.get(_REQUEST_IS_ADMIN_KEY, False))


current_user = LocalProxy(get_current_user)


def require_csrf_if_authenticated():
    """
    Enforce double-submit CSRF for mutating requests when a session cookie is present.
    """
    if request.method in ("GET", "HEAD", "OPTIONS", "TRACE"):
        return
    if request.endpoint in CSRF_EXEMPT_ENDPOINTS:
        return

    session = load_request_session()
    if session is None:
        return

    header_token = request.headers.get(CSRF_HEADER_NAME)
    cookie_token = request.cookies.get(CSRF_COOKIE_NAME)
    if not _tokens_match(header_token, cookie_token, session.csrf_token):
        raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)


def _tokens_match(*tokens: Optional[str]) -> bool:
    """True when every token is a non-empty string and all are equal. Compared in constant time."""
    if not all(isinstance(token, str) and token for token in tokens):
        return False
    first = tokens[0].encode()
    return all(secrets.compare_digest(first, token.encode()) for token in tokens[1:])


def session_required(optional: bool = False, admin: bool = False, moderator: bool = False, member: bool = False):
    """Require a valid session cookie unless optional=True. Optional role flags must all match."""

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            session = load_request_session()
            if session is None:
                if optional:
                    return fn(*args, **kwargs)
                raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
            user = get_current_user()
            if admin and not user.admin:
                raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
            if moderator and not user.moderator:
                raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
            if member and not user.member:
                raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def verify_session_in_request(optional: bool = False):
    """
    Load the session into request context.
    Returns True if authenticated, False if optional and unauthenticated.
    """
    session = load_request_session()
    if session is None:
        if optional:
            return False
        raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
    return True


def get_session_identity() -> Optional[str]:
    user = get_current_user()
    return user.email if user else None


def get_session_claims() -> dict:
    user = get_current_user()
    if user is None:
        return {}
    return {
        "admin": bool(user.admin),
        "moderator": bool(user.moderator),
        "member": bool(user.member),
        "superadmin": bool(user.superadmin),
    }
