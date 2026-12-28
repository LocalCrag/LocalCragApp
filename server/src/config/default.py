from datetime import timedelta


class DefaultConfig(object):
    SQLALCHEMY_DATABASE_URI = "postgresql://root:@127.0.0.1/localcrag"
    SQLALCHEMY_ENGINE_OPTIONS = {"connect_args": {"options": "-c timezone=utc"}}
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SECRET_KEY = ""
    # Encrypts authenticator (TOTP) secrets. Required once anyone uses an authenticator.
    TOTP_ENCRYPTION_KEY = ""
    # Absolute lifetime of a login. A session also ends after SESSION_IDLE_TIMEOUT_DAYS without a request.
    SESSION_LIFETIME = timedelta(days=30)
    SESSION_IDLE_TIMEOUT_DAYS = 14
    SESSION_COOKIE_SECURE = True
    SESSION_COOKIE_SAMESITE = "Lax"
    ERROR_404_HELP = False
    PRINT_MAILS_TO_CONSOLE = False
    SYSTEM_EMAIL = "YOUR_SYSTEM_EMAIL"
    SMTP_HOST = "YOUR_SMTP_HOST"
    SMTP_USER = "YOUR_SMTP_USER"
    SMTP_PASSWORD = "YOUR_SMTP_PASSWORD"
    SMTP_PORT = "YOUR_SMTP_PORT"
    SMTP_TYPE = None  # smtps, starttls, plain, disabled
    FRONTEND_HOST = None  # Base URL of the SPA
    SUPERADMIN_FIRSTNAME = ""
    SUPERADMIN_LASTNAME = ""
    SUPERADMIN_EMAIL = ""
    CLIENT_MAX_BODY_SIZE = 2048
    MAX_FILE_SIZE = 2048
    MAX_IMAGE_SIZE = 50
    S3_PASSWORD = None
    S3_USER = None
    S3_ENDPOINT = None
    S3_REGION = None
    S3_BUCKET = None
    S3_ACCESS_ENDPOINT = None
    S3_ADDRESSING = "virtual"
    # Set on Kubernetes when SeaweedFS is the object store. Points at the
    # volume server status endpoint, which reports the data disk size.
    STORAGE_CAPACITY_URL = None
    # Total size of the upload disk for every other installation, for example
    # "100Gi". Shown on the admin storage bar. An upload is refused when this
    # value is set and the new file would not fit.
    STORAGE_DISK_SPACE = None
    SENTRY_DSN = ""
    SENTRY_ENABLED = False
    LOG_LEVEL = "INFO"
    # In-progress uploads. Empty uses a directory under the system temp dir,
    # outside the folder served at /uploads.
    UPLOAD_TMP_DIR = None
    # Switches every rate limit (login, two-factor, mail). Keep it on for public instances.
    RATE_LIMIT_ENABLED = True
    # Upload limits for users who are not moderators. Moderators and admins have none.
    # Total size of a user's uploads that are not used anywhere yet, for example "4Gi"
    # or a byte count. Unused uploads are deleted after a week. 0 turns the limit off.
    UPLOAD_PENDING_BYTES_LIMIT = "4Gi"
    # Upload requests per account and hour. 0 turns the limit off. Like the other rate
    # limits, it is skipped while RATE_LIMIT_ENABLED is off.
    UPLOAD_RATE_LIMIT_PER_HOUR = 60
    # Files in one upload request. 0 turns the limit off.
    UPLOAD_MAX_FILES_PER_REQUEST = 20
    # A daily job deletes objects in S3_BUCKET that no files row references, such as the
    # leftovers of an upload request that was killed. The bucket must hold nothing but
    # this instance's uploads while the job is on.
    ORPHAN_SWEEP_ENABLED = True
    # Objects younger than this many days are never deleted.
    ORPHAN_SWEEP_MIN_AGE_DAYS = 7
    # The job deletes nothing, and logs an error, when more than this percentage of the
    # bucket's objects is unreferenced. That is what a wrong bucket or a database restored
    # to an older state looks like.
    ORPHAN_SWEEP_MAX_PERCENT = 20
    # Hand mails to the SMTP server on a background thread instead of inside the request.
    MAIL_SEND_IN_BACKGROUND = True
    # Recompute a line's community grade and rating on a background thread after an ascent changes.
    ASCENT_GRADE_UPDATE_IN_BACKGROUND = True
    # How many reverse proxies append X-Forwarded-For. 0 trusts only the socket
    # peer, which is correct when the server is reached directly. The Helm chart
    # sets 1 because Traefik is the only proxy in front of the pod.
    TRUSTED_PROXY_HOPS = 0
