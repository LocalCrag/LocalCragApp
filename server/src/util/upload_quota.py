"""Per-account upload limits for users who are not moderators.

Uploaded files that nothing references yet are kept for a week before cleanup
deletes them. Without a per-account limit one account could fill the upload
disk in that time and block uploads for everyone. Moderators, admins and the
superadmin are exempt from every limit here.
"""

import sqlalchemy as sa
from flask import current_app

from error_handling.http_exceptions.too_many_requests import TooManyRequests
from extensions import db
from messages.messages import ResponseMessage
from models.user import User
from uploader.errors import TooManyFilesInUpload, UploadQuotaExceeded
from uploader.upload_handler_utils import get_max_image_size
from util.file_links import unreferenced_files_where_sql
from util.rate_limit import limit_by_account
from util.videos import video_uploads_enabled

UPLOAD_RATE_BUCKET = "file-upload"
UPLOAD_RATE_WINDOW_SECONDS = 60 * 60
# Room for the multipart boundaries and part headers around the files.
MULTIPART_WRAPPER_BYTES = 1024 * 1024


def is_exempt_from_upload_limits(user: User) -> bool:
    return bool(user.moderator or user.admin or user.superadmin)


def enforce_upload_rate_limit(user: User) -> None:
    """Counts one upload request for the account. Raises TooManyRequests past the hourly limit."""
    if is_exempt_from_upload_limits(user):
        return
    max_calls = current_app.config.get("UPLOAD_RATE_LIMIT_PER_HOUR") or 0
    if max_calls <= 0:
        return
    try:
        limit_by_account(UPLOAD_RATE_BUCKET, str(user.id), max_calls, UPLOAD_RATE_WINDOW_SECONDS)
    except TooManyRequests:
        raise TooManyRequests(ResponseMessage.UPLOAD_RATE_LIMITED.value)


def upload_request_byte_limit(user: User) -> int:
    """
    Largest body the upload endpoint reads for this user.

    The general limit has to fit one video. While video uploads are off, a request can only
    hold images, so it is capped at the allowed number of images of the largest size.
    Exempt users and instances without a file count limit keep the general limit.
    """
    general_limit = current_app.config["MAX_UPLOAD_REQUEST_LENGTH"]
    if is_exempt_from_upload_limits(user):
        return general_limit
    max_files = current_app.config.get("UPLOAD_MAX_FILES_PER_REQUEST") or 0
    if max_files <= 0 or video_uploads_enabled():
        return general_limit
    return min(general_limit, max_files * get_max_image_size() + MULTIPART_WRAPPER_BYTES)


def assert_file_count_allowed(user: User, count: int) -> None:
    if is_exempt_from_upload_limits(user):
        return
    max_files = current_app.config.get("UPLOAD_MAX_FILES_PER_REQUEST") or 0
    if 0 < max_files < count:
        raise TooManyFilesInUpload(max_files)


def pending_upload_bytes(user_id) -> int:
    """Total size of the files this user uploaded that nothing references yet."""
    used = db.session.execute(
        sa.text(
            "SELECT COALESCE(SUM(files.file_size), 0) FROM files "
            f"WHERE files.created_by_id = :user_id AND {unreferenced_files_where_sql()}"
        ),
        {"user_id": user_id},
    ).scalar_one()
    return int(used or 0)


def remaining_upload_bytes(user: User) -> int | None:
    """
    Bytes the user may still upload before their unused files must be attached or cleaned up.
    None means no limit. Raises UploadQuotaExceeded when nothing is left.
    """
    if is_exempt_from_upload_limits(user):
        return None
    limit = current_app.config.get("UPLOAD_PENDING_BYTES_LIMIT") or 0
    if limit <= 0:
        return None
    remaining = limit - pending_upload_bytes(user.id)
    if remaining <= 0:
        raise UploadQuotaExceeded()
    return remaining


def assert_within_upload_quota(additional_bytes: int, remaining_bytes: int | None, reserved_bytes: int = 0) -> None:
    """Refuse a file that would take the user past `remaining_bytes`. None means no limit."""
    if remaining_bytes is None:
        return
    if max(reserved_bytes, 0) + additional_bytes > remaining_bytes:
        raise UploadQuotaExceeded()
