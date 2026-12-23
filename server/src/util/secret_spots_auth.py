from flask import has_request_context

from util.auth_session import get_current_user


def user_can_view_secrets(user) -> bool:
    """
    Returns whether the given user has access to secret spots.
    """
    return bool(user and (user.admin or user.moderator or user.member))


def get_show_secret():
    """
    Returns whether the user of the current request has access to secret spots.
    """
    if not has_request_context():
        return False

    return user_can_view_secrets(get_current_user())
