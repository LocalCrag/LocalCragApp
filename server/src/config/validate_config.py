import ipaddress
from urllib.parse import urlparse

# Body limit for every request except uploads. JSON payloads, including long descriptions
# and recorded GPS paths, stay far below this.
MAX_REQUEST_BODY_BYTES = 10 * 1024 * 1024

# Secrets that must not keep a placeholder from an example config, such as "changeme".
SECRET_SETTINGS = ("SECRET_KEY", "TOTP_ENCRYPTION_KEY", "SMTP_PASSWORD", "S3_PASSWORD")
PLACEHOLDER_SECRET_PREFIX = "changeme"

# Minimum lengths of secrets on every instance that is not local development (see
# is_local_development). SECRET_KEY is the HMAC key for the rate-limit entries and for the
# tokens in mailed activation and reset links. S3_PASSWORD is the storage
# account's secret key; hosted S3 providers issue keys of 30 characters and more. The
# documented `openssl rand -hex 32` gives 64 characters.
MIN_SECRET_LENGTHS = {"SECRET_KEY": 32, "S3_PASSWORD": 16}

# Host names that never resolve on the public internet: reserved by RFC 6761 and RFC 6762,
# and ".internal", which ICANN reserved for private use.
LOCAL_HOST_SUFFIXES = (".localhost", ".local", ".test", ".internal")


def normalize_config_urls(config):
    """Strip trailing slashes from URL-like settings after env / file load.

    Callers join paths explicitly (e.g. mail code and S3 URL builders).
    """
    for key in ("FRONTEND_HOST", "S3_ENDPOINT", "S3_ACCESS_ENDPOINT"):
        url = config.get(key)
        if url:
            config[key] = url.rstrip("/")


def is_local_development(config):
    """Whether FRONTEND_HOST is a plain http:// address that only a local network can reach.

    That is http:// with localhost, a host name without a dot, a name under a reserved local
    suffix, or a loopback, private or link-local IP address. Everything else counts as a real
    instance: every https:// address, and http:// with a public name or address.
    """
    try:
        parsed = urlparse((config.get("FRONTEND_HOST") or "").strip())
        hostname = (parsed.hostname or "").lower().rstrip(".")
    except ValueError:
        return False
    if parsed.scheme.lower() != "http" or not hostname:
        return False
    try:
        address = ipaddress.ip_address(hostname)
    except ValueError:
        return "." not in hostname or hostname.endswith(LOCAL_HOST_SUFFIXES)
    return address.is_loopback or address.is_private or address.is_link_local


def validate_config(config):
    normalize_config_urls(config)

    # Check token presence
    if not config["SECRET_KEY"]:
        raise Exception("Invalid config: SECRET_KEY needs to be set.")
    reject_placeholder_secrets(config)
    reject_short_secrets(config)

    totp_key = config.get("TOTP_ENCRYPTION_KEY") or ""
    if totp_key and len(totp_key) < 32:
        raise Exception("Invalid config: TOTP_ENCRYPTION_KEY must be at least 32 characters (openssl rand -hex 32).")

    # CORS, passkeys and the links in mails depend on FRONTEND_HOST.
    frontend_host = config.get("FRONTEND_HOST")
    if not frontend_host:
        raise Exception("Invalid config: FRONTEND_HOST needs to be set to the public URL of the frontend.")
    # A session cookie without the Secure flag would also be sent over plain HTTP, where
    # anyone on the network can read it.
    if frontend_host.lower().startswith("https://") and not config.get("SESSION_COOKIE_SECURE", True):
        raise Exception(
            "Invalid config: SESSION_COOKIE_SECURE must be True when FRONTEND_HOST uses https://."
            " Use False only for local development over plain HTTP."
        )

    samesite = config.get("SESSION_COOKIE_SAMESITE", "Lax")
    if samesite not in ("Lax", "Strict", "None"):
        raise Exception("Invalid config: SESSION_COOKIE_SAMESITE must be Lax, Strict, or None.")
    if samesite == "None" and not config.get("SESSION_COOKIE_SECURE", True):
        raise Exception("Invalid config: SESSION_COOKIE_SECURE must be True when SESSION_COOKIE_SAMESITE is None.")

    # Check Sentry configuration
    if config["SENTRY_ENABLED"] and not config["SENTRY_DSN"]:
        raise Exception("Invalid config: SENTRY_DSN needs to be set if SENTRY_ENABLED is True.")

    # Make sure a superadmin is configured
    if not config["SUPERADMIN_EMAIL"] or not config["SUPERADMIN_FIRSTNAME"] or not config["SUPERADMIN_LASTNAME"]:
        raise Exception(
            "Invalid config: SUPERADMIN_EMAIL, SUPERADMIN_FIRSTNAME and SUPERADMIN_LASTNAME need to be set."
        )

    # Make sure we have a database connection string
    if not config["SQLALCHEMY_DATABASE_URI"]:
        raise Exception("Invalid config: SQLALCHEMY_DATABASE_URI needs to be set.")

    # Console mail writes password reset links, two-factor codes and the first superadmin
    # password to the server log.
    if config["PRINT_MAILS_TO_CONSOLE"] and not is_local_development(config):
        raise Exception(
            "Invalid config: PRINT_MAILS_TO_CONSOLE must be False unless FRONTEND_HOST is a local http:// address."
            " It writes reset links, login codes and passwords to the server log. Configure SMTP instead."
        )

    # Validate SMTP configuration if not printing mails to console
    if not config["PRINT_MAILS_TO_CONSOLE"]:
        if config["SMTP_TYPE"] not in ["smtps", "starttls", "plain", "disabled"]:
            raise Exception("Invalid config: SMTP_TYPE needs to be one of smtps, starttls, plain, disabled.")
        if config["SMTP_TYPE"] != "disabled":
            if not config["SMTP_HOST"] or not config["SMTP_PORT"]:
                raise Exception(
                    "Invalid config: SMTP_HOST and SMTP_PORT need to be set if PRINT_MAILS_TO_CONSOLE is"
                    " False and SMTP_TYPE is not disabled."
                )
            if config["SMTP_TYPE"] in ["smtps", "starttls", "plain"]:
                if not config["SMTP_USER"] or not config["SMTP_PASSWORD"]:
                    raise Exception(
                        "Invalid config: SMTP_USER and SMTP_PASSWORD need to be set if PRINT_MAILS_TO_CONSOLE is"
                        " False and SMTP_TYPE is smtps, starttls or plain."
                    )
            if not config["SYSTEM_EMAIL"]:
                raise Exception("Invalid config: SYSTEM_EMAIL needs to be set if PRINT_MAILS_TO_CONSOLE is False.")

    # Validate S3 configuration
    if config["S3_ENDPOINT"] and (not config["S3_BUCKET"] or not config["S3_USER"] or not config["S3_PASSWORD"]):
        raise Exception("Invalid config: S3_BUCKET, S3_USER and S3_PASSWORD " "need to be set when S3_ENDPOINT is set.")
    if config["S3_ENDPOINT"] and config["S3_ADDRESSING"] not in ["virtual", "path"]:
        raise Exception("Invalid config: S3_ADDRESSING needs to be one of virtual or path.")

    raw_hops = config.get("TRUSTED_PROXY_HOPS", 0)
    try:
        hops = int(raw_hops)
    except (TypeError, ValueError):
        raise Exception("Invalid config: TRUSTED_PROXY_HOPS must be a whole number.")
    if hops < 0:
        raise Exception("Invalid config: TRUSTED_PROXY_HOPS must be 0 or greater.")
    config["TRUSTED_PROXY_HOPS"] = hops

    config["SESSION_IDLE_TIMEOUT_DAYS"] = _int_in_range(config, "SESSION_IDLE_TIMEOUT_DAYS", 14, 1, None)

    config["UPLOAD_PENDING_BYTES_LIMIT"] = _upload_bytes_limit(config.get("UPLOAD_PENDING_BYTES_LIMIT"))
    for key in ("UPLOAD_RATE_LIMIT_PER_HOUR", "UPLOAD_MAX_FILES_PER_REQUEST"):
        config[key] = _non_negative_int(config, key)

    if not isinstance(config.get("ORPHAN_SWEEP_ENABLED", True), bool):
        raise Exception("Invalid config: ORPHAN_SWEEP_ENABLED must be True or False.")
    # At least a day, so an upload that is still running can never be swept.
    config["ORPHAN_SWEEP_MIN_AGE_DAYS"] = _int_in_range(config, "ORPHAN_SWEEP_MIN_AGE_DAYS", 7, 1, None)
    config["ORPHAN_SWEEP_MAX_PERCENT"] = _int_in_range(config, "ORPHAN_SWEEP_MAX_PERCENT", 20, 0, 100)

    # Only the upload endpoint takes large bodies: the largest allowed upload, plus one megabyte
    # for the multipart wrapper. Every other request is capped at MAX_REQUEST_BODY_BYTES.
    # Werkzeug refuses a larger Content-Length before the body is read.
    max_body_mb = max(_positive_megabytes(config, "MAX_FILE_SIZE"), _positive_megabytes(config, "MAX_IMAGE_SIZE"))
    config["MAX_UPLOAD_REQUEST_LENGTH"] = (max_body_mb + 1) * 1024 * 1024
    config["MAX_CONTENT_LENGTH"] = MAX_REQUEST_BODY_BYTES


def reject_placeholder_secrets(config):
    """Refuse secrets that still hold an example placeholder such as "changeme"."""
    for key in SECRET_SETTINGS:
        value = config.get(key)
        if isinstance(value, str) and value.strip().lower().startswith(PLACEHOLDER_SECRET_PREFIX):
            raise Exception(
                f"Invalid config: {key} still holds a placeholder value. Set a random secret, "
                "e.g. the output of `openssl rand -hex 32`."
            )


def reject_short_secrets(config):
    """Refuse short secrets on every instance that is not local development.

    Local development and the tests run on http://localhost with short throwaway keys.
    """
    if is_local_development(config):
        return
    for key, min_length in MIN_SECRET_LENGTHS.items():
        value = config.get(key)
        if isinstance(value, str) and value and len(value) < min_length:
            raise Exception(
                f"Invalid config: {key} must be at least {min_length} characters unless FRONTEND_HOST is a local"
                " http:// address."
                " Set a random secret, e.g. the output of `openssl rand -hex 32`."
            )


def _positive_megabytes(config, key):
    raw = config.get(key)
    try:
        size = int(raw)
    except (TypeError, ValueError):
        raise Exception(f"Invalid config: {key} must be a whole number of megabytes.")
    if size < 1:
        raise Exception(f"Invalid config: {key} must be at least 1.")
    config[key] = size
    return size


def _non_negative_int(config, key):
    raw = config.get(key, 0)
    try:
        value = int(raw)
    except (TypeError, ValueError):
        raise Exception(f"Invalid config: {key} must be a whole number.")
    if value < 0:
        raise Exception(f"Invalid config: {key} must be 0 or greater.")
    return value


def _int_in_range(config, key, default, minimum, maximum):
    raw = config.get(key, default)
    try:
        value = int(raw)
    except (TypeError, ValueError):
        raise Exception(f"Invalid config: {key} must be a whole number.")
    if value < minimum or (maximum is not None and value > maximum):
        bounds = f"at least {minimum}" if maximum is None else f"between {minimum} and {maximum}"
        raise Exception(f"Invalid config: {key} must be {bounds}.")
    return value


def _upload_bytes_limit(raw):
    """Bytes from a size such as "4Gi" or a byte count. Empty or 0 turns the limit off."""
    from util.storage_usage import parse_disk_space

    if raw is None or str(raw).strip() in ("", "0"):
        return 0
    size = parse_disk_space(raw)
    if size is None:
        raise Exception('Invalid config: UPLOAD_PENDING_BYTES_LIMIT must be a size such as "4Gi" or a byte count.')
    return size
