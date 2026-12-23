import re
from typing import Optional
from urllib.parse import urlsplit

_HOST = re.compile(r"^[a-z0-9.-]+$")
_PATH = re.compile(r"^[A-Za-z0-9\-._~%/]*$")


def tracker_script_source(tracker_url: Optional[str]) -> Optional[str]:
    """
    Returns the CSP script-src source that lets the browser load the Matomo tracker
    script, or None if no usable tracker is configured.

    The client loads `<tracker URL>/matomo.js` (ngx-matomo-client appends a slash when
    the URL has none). The source allows the folder that script is in, on the tracker's
    https origin, so Matomo plugins that load further scripts from there keep working.
    The value goes into the client nginx's Content-Security-Policy header, so anything
    that is not a plain host name, port or path is rejected instead of passed on.
    """
    if not tracker_url or not tracker_url.strip():
        return None
    trimmed = tracker_url.strip()
    script_url = (trimmed if trimmed.endswith("/") else trimmed + "/") + "matomo.js"
    try:
        parsed = urlsplit(script_url)
        hostname = parsed.hostname
        port = parsed.port
    except ValueError:
        return None
    if parsed.scheme != "https" or not hostname:
        return None
    try:
        hostname = hostname.encode("idna").decode("ascii").lower()
    except UnicodeError:
        return None
    if not _HOST.match(hostname):
        return None

    origin = f"https://{hostname}" + (f":{port}" if port is not None else "")
    folder = parsed.path[: parsed.path.rfind("/") + 1] or "/"
    if not folder.startswith("/") or not _PATH.match(folder):
        folder = "/"
    return origin + folder
