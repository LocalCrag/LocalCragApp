from flask import has_request_context

from error_handling.http_exceptions.not_found import NotFound
from util.auth_session import (
    get_current_user,
    request_user_is_admin,
    request_user_is_moderator,
)
from util.secret_service import SecretService


def current_user_is_moderator() -> bool:
    """Return whether the current request is authenticated as a moderator."""
    if not has_request_context():
        return False
    return request_user_is_moderator()


def current_user_is_admin() -> bool:
    """Return whether the current request is authenticated as an admin."""
    if not has_request_context():
        return False
    return request_user_is_admin()


def current_user_is_member() -> bool:
    """Return whether the current request is authenticated as a member."""
    if not has_request_context():
        return False
    user = get_current_user()
    return bool(user and user.member)


def check_secret_spot_permission(item):
    """
    Checks for a given Line, Area, Sector or Crag if the requesting user has secret spot permissions to view it.

    Answers like a missing entity, so a secret slug cannot be told apart from one that does not exist.
    """
    if item.secret and not SecretService.can_view_secrets():
        raise NotFound()
