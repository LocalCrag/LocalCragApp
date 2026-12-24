"""Sentry options that keep credentials and one-time tokens out of events."""

import re

from sentry_sdk.scrubber import DEFAULT_DENYLIST, EventScrubber

# Names the default denylist misses. Keys are compared lowercase with "-" read as "_".
# Request fields (camelCase) and the local variables and settings that hold the same values.
SENSITIVE_KEYS = [
    "newPassword",
    "oldPassword",
    "currentPassword",
    "resetPasswordHash",
    "newEmailHash",
    "challengeToken",
    "code",
    "currentCode",
    "codes",
    "new_password",
    "old_password",
    "current_password",
    "chosen_password",
    "password_hash",
    "pending_password_hash",
    "reset_password_hash",
    "reset_token",
    "activation_hash",
    "new_email_hash",
    "new_email_cancel_hash",
    "email_code_hash",
    "email_two_factor_setup_hash",
    "totp_secret",
    "totp_pending_secret",
    "challenge",
    "challenge_token",
    "expected_challenge",
    "header_token",
    "cookie_token",
    "x_csrf_token",
    "secret_key",
    "s3_password",
    "smtp_password",
    "condicasterApiKey",
    "condicaster_api_key",
]

# Activation tokens now travel in the request body. Old cached clients may still put them in the path.
_TOKEN_IN_PATH = re.compile(r"(/activate-account/)(?!details(?:[/?#]|$))[^/?#]+")
_FILTERED = "[Filtered]"


def _scrub_url(url):
    if isinstance(url, str):
        return _TOKEN_IN_PATH.sub(r"\g<1>" + _FILTERED, url)
    return url


def scrub_token_urls(event, _hint=None):
    """Redact tokens from request URLs and from span descriptions and data."""
    request = event.get("request")
    if isinstance(request, dict) and "url" in request:
        request["url"] = _scrub_url(request["url"])
    if "transaction" in event:
        event["transaction"] = _scrub_url(event["transaction"])
    for span in event.get("spans") or []:
        if isinstance(span, dict):
            span["description"] = _scrub_url(span.get("description"))
            for key, value in (span.get("data") or {}).items():
                span["data"][key] = _scrub_url(value)
    return event


def sentry_options(dsn: str) -> dict:
    return {
        "dsn": dsn,
        "traces_sample_rate": 1.0,
        "profiles_sample_rate": 1.0,
        # Request bodies carry passwords, codes and reset tokens. Never attach them.
        "max_request_body_size": "never",
        "event_scrubber": EventScrubber(denylist=DEFAULT_DENYLIST + SENSITIVE_KEYS, recursive=True),
        "before_send": scrub_token_urls,
        "before_send_transaction": scrub_token_urls,
    }
