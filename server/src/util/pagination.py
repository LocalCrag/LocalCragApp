from flask import request

from error_handling.http_exceptions.bad_request import BadRequest

# The client never asks for more than 100 items per page.
MAX_PER_PAGE = 100
DEFAULT_PER_PAGE = 20


def _positive_int(name: str, default: int) -> int:
    raw = request.args.get(name)
    if raw is None or raw == "":
        return default
    try:
        value = int(raw)
    except ValueError:
        raise BadRequest(f"Invalid {name}.")
    if value < 1:
        raise BadRequest(f"Invalid {name}.")
    return value


def pagination_args(default_per_page: int = DEFAULT_PER_PAGE, per_page_key: str = "per_page") -> tuple[int, int]:
    """
    Page and page size from the query string. Both must be positive whole numbers.
    The page size is capped at MAX_PER_PAGE.
    """
    page = _positive_int("page", 1)
    per_page = _positive_int(per_page_key, default_per_page)
    return page, min(per_page, MAX_PER_PAGE)
