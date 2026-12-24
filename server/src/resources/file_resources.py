import re

from botocore.exceptions import ClientError
from flask import Response, redirect, request
from flask.views import MethodView
from webargs.flaskparser import parser

from error_handling.http_exceptions.bad_request import BadRequest
from error_handling.http_exceptions.forbidden import Forbidden
from error_handling.http_exceptions.not_found import NotFound
from extensions import db
from marshmallow_schemas.file_schema import file_schema
from messages.messages import ResponseMessage
from models.file import File
from models.user import User
from uploader.errors import InvalidImageTransform, StorageFull, UploadQuotaExceeded
from uploader.file_storage import discard_stored_files
from uploader.media_upload_handler import transform_stored_image
from uploader.private_storage import is_missing_object_error, open_private_object
from util.auth_session import get_current_user, session_required
from util.bucket_placeholders import storage_base_url
from util.file_links import normalize_storage_filename
from util.secret_spots_auth import get_show_secret
from util.upload_quota import enforce_upload_rate_limit, remaining_upload_bytes
from webargs_schemas.file_args import file_focus_args, file_transform_args

_STORAGE_KEY = re.compile(r"^[A-Za-z0-9_-]{1,110}\.[A-Za-z0-9]{1,10}$")
_STREAM_CHUNK_BYTES = 64 * 1024
# Browsers may keep the file for an hour, shared caches must not keep it at all.
_PRIVATE_CACHE_CONTROL = "private, max-age=3600"


def _stream_and_close(body):
    """Yield the object in chunks and give the storage connection back, also when the client disconnects."""
    try:
        yield from body.iter_chunks(_STREAM_CHUNK_BYTES)
    finally:
        body.close()


class GetPrivateFile(MethodView):
    @session_required(optional=True)
    def get(self, filename):
        """
        Returns a stored file of a secret spot, or one of its thumbnails.
        Such files cannot be fetched from object storage directly. Only users who may see secret spots get them.
        A file that is public (again) is answered with a redirect to its storage URL.
        """
        if not _STORAGE_KEY.fullmatch(filename):
            raise NotFound()
        file = File.query.filter(File.filename.in_({filename, normalize_storage_filename(filename)})).first()
        if file is None:
            raise NotFound()
        if not file.private:
            base_url = storage_base_url()
            if base_url is None:
                raise NotFound()
            response = redirect(f"{base_url}/{filename}", code=302)
            response.headers["Cache-Control"] = "no-store"
            return response
        # Answers like a missing file, as the secret entities themselves do.
        if not get_show_secret():
            raise NotFound()

        try:
            stored = open_private_object(
                filename,
                byte_range=request.headers.get("Range"),
                if_none_match=request.headers.get("If-None-Match"),
            )
        except ClientError as error:
            status = error.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
            if status == 304:
                return Response(status=304, headers={"Cache-Control": _PRIVATE_CACHE_CONTROL})
            if status == 416:
                return Response(status=416)
            if is_missing_object_error(error):
                raise NotFound()
            raise

        headers = {
            "Content-Length": str(stored["ContentLength"]),
            "Accept-Ranges": "bytes",
            "Cache-Control": _PRIVATE_CACHE_CONTROL,
            "X-Content-Type-Options": "nosniff",
        }
        if stored.get("ETag"):
            headers["ETag"] = stored["ETag"]
        if stored.get("ContentRange"):
            headers["Content-Range"] = stored["ContentRange"]
        return Response(
            _stream_and_close(stored["Body"]),
            status=206 if stored.get("ContentRange") else 200,
            headers=headers,
            content_type=stored.get("ContentType") or "application/octet-stream",
            direct_passthrough=True,
        )


class UpdateFile(MethodView):
    @session_required(moderator=True)
    def patch(self, file_id):
        """
        Updates vertical focus metadata for an uploaded file.
        """
        file = db.session.get(File, file_id)
        if not file:
            raise NotFound()

        focus_data = parser.parse(file_focus_args, request)
        file.focus_y = focus_data["focusY"]
        db.session.commit()

        return file_schema.dump(file)


def user_can_transform_file(user: User, source: File) -> bool:
    """Moderators may edit any file. Everyone else may edit only files they uploaded.

    Admins and the superadmin are also moderators. A file with no creator (older rows,
    or rows inserted outside a request) is staff-only.
    """
    if user.moderator or user.admin or user.superadmin:
        return True
    return source.created_by_id is not None and source.created_by_id == user.id


class TransformFile(MethodView):
    @session_required()
    def post(self, file_id):
        """
        Stores a rotated and cropped copy of an uploaded image.
        The source file is left unchanged.
        """
        source = db.session.get(File, file_id)
        if not source:
            raise NotFound()

        user = get_current_user()
        if not user_can_transform_file(user, source):
            raise Forbidden(ResponseMessage.FORBIDDEN.value)

        transform = parser.parse(file_transform_args, request)
        # A transformed copy is a new stored file, so it counts like an upload.
        enforce_upload_rate_limit(user)
        try:
            quota_bytes = remaining_upload_bytes(user)
            transformed = transform_stored_image(
                source, transform["rotation"], transform.get("crop"), quota_bytes=quota_bytes
            )
        except InvalidImageTransform:
            raise BadRequest(ResponseMessage.INVALID_IMAGE_TRANSFORM.value)
        except UploadQuotaExceeded:
            raise BadRequest(ResponseMessage.UPLOAD_QUOTA_EXCEEDED.value)
        except StorageFull:
            raise BadRequest(ResponseMessage.STORAGE_FULL.value)

        if transformed is source:
            return file_schema.dump(source)

        try:
            db.session.add(transformed)
            db.session.commit()
        except Exception:
            # No row will point at the copy, so nothing would ever clean it up.
            discard_stored_files([transformed])
            raise
        return file_schema.dump(transformed), 201
