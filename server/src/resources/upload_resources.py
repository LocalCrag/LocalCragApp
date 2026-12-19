from flask import current_app, request
from flask.views import MethodView
from werkzeug.exceptions import RequestEntityTooLarge

from error_handling.http_exceptions.bad_request import BadRequest
from extensions import db
from marshmallow_schemas.file_schema import uploaded_files_schema
from messages.messages import ResponseMessage
from uploader.errors import FilesizeLimitExceeded, InvalidFiletypeUploaded, StorageFull
from uploader.media_upload_handler import handle_file_upload
from uploader.upload_handler_utils import get_max_file_size, get_max_image_size
from util.auth_session import (
    session_required,
)
from util.videos import video_uploads_enabled


class UploadFile(MethodView):

    @session_required()
    def post(self):
        """
        Uploads a file and creates a file model object for it.
        """
        # Uploads are the only requests allowed past the general body limit.
        request.max_content_length = current_app.config["MAX_UPLOAD_REQUEST_LENGTH"]
        try:
            files = []
            camera_gps = []
            reserved_bytes = 0
            file_payloads = request.files.getlist("upload")
            for file_payload in file_payloads:
                file = handle_file_upload(file_payload, reserved_bytes=reserved_bytes)
                reserved_bytes += file.file_size or 0
                camera_gps.append(
                    (
                        getattr(file, "upload_exif_lat", None),
                        getattr(file, "upload_exif_lng", None),
                    )
                )
                db.session.add(file)
                files.append(file)
            db.session.commit()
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
        except RequestEntityTooLarge:
            limit = get_max_file_size() if video_uploads_enabled() else get_max_image_size()
            raise BadRequest(ResponseMessage.FILESIZE_LIMIT_EXCEEDED.value, extras=limit)
