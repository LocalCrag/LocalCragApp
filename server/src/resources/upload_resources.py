from flask import request
from flask.views import MethodView
from werkzeug.exceptions import RequestEntityTooLarge

from error_handling.http_exceptions.bad_request import BadRequest
from extensions import db
from marshmallow_schemas.file_schema import uploaded_files_schema
from messages.messages import ResponseMessage
from uploader.errors import (
    FilesizeLimitExceeded,
    InvalidFiletypeUploaded,
    StorageFull,
    TooManyFilesInUpload,
    UploadQuotaExceeded,
    VideoProcessingFailed,
)
from uploader.file_storage import discard_stored_files
from uploader.media_upload_handler import handle_file_upload
from uploader.upload_handler_utils import get_max_file_size, get_max_image_size
from util.auth_session import get_current_user, session_required
from util.upload_quota import (
    assert_file_count_allowed,
    enforce_upload_rate_limit,
    remaining_upload_bytes,
    upload_request_byte_limit,
)
from util.videos import video_uploads_enabled


class UploadFile(MethodView):

    @session_required()
    def post(self):
        """
        Uploads a file and creates a file model object for it.
        Users who are not moderators are limited in requests per hour, files per request,
        and the total size of their uploads that are not used anywhere yet.
        """
        user = get_current_user()
        # Count the request before the body is read, so refused requests cost little.
        enforce_upload_rate_limit(user)
        # Uploads are the only requests allowed past the general body limit. A declared
        # length over the limit is refused before the body is read.
        request.max_content_length = upload_request_byte_limit(user)
        try:
            files = []
            camera_gps = []
            reserved_bytes = 0
            file_payloads = request.files.getlist("upload")
            assert_file_count_allowed(user, len(file_payloads))
            quota_bytes = remaining_upload_bytes(user)
            try:
                for file_payload in file_payloads:
                    file = handle_file_upload(file_payload, reserved_bytes=reserved_bytes, quota_bytes=quota_bytes)
                    # Listed before anything else can fail, so its objects are removed with the rest.
                    files.append(file)
                    reserved_bytes += file.file_size or 0
                    camera_gps.append(
                        (
                            getattr(file, "upload_exif_lat", None),
                            getattr(file, "upload_exif_lng", None),
                        )
                    )
                # Rows are added only once every file was accepted, so a refused
                # file leaves nothing in the session.
                db.session.add_all(files)
                db.session.commit()
            except Exception:
                # One refused file fails the whole request and no row is saved.
                # The files accepted before it are already in storage.
                discard_stored_files(files)
                raise
            # Commit expires the rows. Put the camera GPS back on the objects
            # so the response can carry it without a database column.
            for file, (lat, lng) in zip(files, camera_gps):
                file.upload_exif_lat = lat
                file.upload_exif_lng = lng
            return uploaded_files_schema.dump(files), 201
        except InvalidFiletypeUploaded:
            raise BadRequest(ResponseMessage.INVALID_FILETYPE_UPLOADED.value)
        except FilesizeLimitExceeded as e:
            raise BadRequest(ResponseMessage.FILESIZE_LIMIT_EXCEEDED.value, extras=e.max_filesize)
        except StorageFull:
            raise BadRequest(ResponseMessage.STORAGE_FULL.value)
        except UploadQuotaExceeded:
            raise BadRequest(ResponseMessage.UPLOAD_QUOTA_EXCEEDED.value)
        except VideoProcessingFailed:
            raise BadRequest(ResponseMessage.VIDEO_PROCESSING_FAILED.value)
        except TooManyFilesInUpload as e:
            raise BadRequest(ResponseMessage.TOO_MANY_FILES_IN_UPLOAD.value, extras=e.max_files)
        except RequestEntityTooLarge:
            limit = get_max_file_size() if video_uploads_enabled() else get_max_image_size()
            raise BadRequest(ResponseMessage.FILESIZE_LIMIT_EXCEEDED.value, extras=limit)
