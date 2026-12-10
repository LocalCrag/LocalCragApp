import time
from functools import wraps

from flask import current_app, request

from error_handling.http_exceptions.too_many_requests import TooManyRequests
from messages.messages import ResponseMessage

_hits: dict[tuple[str, str], list[float]] = {}


def limit_by_ip(bucket: str, max_calls: int, window_seconds: int):
    """
    Limits a view by the connecting address. Each worker keeps its own counts.
    The forwarded-for header is ignored because the client can set it.
    """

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


def reset_mail_rate_limits():
    _hits.clear()


def _enforce(bucket: str, max_calls: int, window_seconds: int):
    now = time.monotonic()
    key = (bucket, request.remote_addr or "")
    recent = [stamp for stamp in _hits.get(key, ()) if now - stamp < window_seconds]
    if len(recent) >= max_calls:
        _hits[key] = recent
        raise TooManyRequests(ResponseMessage.TOO_MANY_REQUESTS.value)
    recent.append(now)
    _hits[key] = recent
