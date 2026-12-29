"""Browser and operating system of a sign-in, read from the User-Agent header.

Only these two short names are stored with a session, never the User-Agent itself, so the
account owner can tell their devices apart in the session list.
"""

import re
from typing import Optional

# The Android app runs in a WebView, which marks its User-Agent with "; wv)".
APP_BROWSER = "app"

# Checked in order: most browsers also name the engines they are based on, so the
# more specific names come first (Edge and Opera also send "Chrome", Chrome also sends "Safari").
_BROWSERS = (
    (re.compile(r"; wv\)"), APP_BROWSER),
    (re.compile(r"\bEdg(e|A|iOS)?/"), "Edge"),
    (re.compile(r"\b(OPR|Opera)/"), "Opera"),
    (re.compile(r"\bSamsungBrowser/"), "Samsung Internet"),
    (re.compile(r"\b(Firefox|FxiOS)/"), "Firefox"),
    (re.compile(r"\b(Chrome|CriOS|Chromium)/"), "Chrome"),
    (re.compile(r"\bSafari/"), "Safari"),
)

_SYSTEMS = (
    (re.compile(r"\biPad\b"), "iPadOS"),
    (re.compile(r"\b(iPhone|iPod)\b"), "iOS"),
    (re.compile(r"\bAndroid\b"), "Android"),
    (re.compile(r"\bWindows\b"), "Windows"),
    (re.compile(r"\bCrOS\b"), "ChromeOS"),
    (re.compile(r"\bMac OS X\b|\bMacintosh\b"), "macOS"),
    (re.compile(r"\bLinux\b"), "Linux"),
)


def _first_match(user_agent: str, patterns) -> Optional[str]:
    for pattern, name in patterns:
        if pattern.search(user_agent):
            return name
    return None


def describe_device(user_agent: Optional[str]) -> tuple[Optional[str], Optional[str]]:
    """(browser, operating system) for a User-Agent. Either is None when it is not recognized."""
    if not user_agent:
        return None, None
    user_agent = user_agent[:512]
    return _first_match(user_agent, _BROWSERS), _first_match(user_agent, _SYSTEMS)
