from flask import has_request_context
from marshmallow import fields

from marshmallow_schemas.base_entity_schema import BaseEntityMinSchema
from util.auth_session import get_current_user
from util.security_util import current_user_is_admin, current_user_is_moderator


def can_see_original_filename(file) -> bool:
    """Only the uploader and moderators/admins see the name the file had on the uploader's device."""
    if not has_request_context():
        return False
    if current_user_is_moderator() or current_user_is_admin():
        return True
    user = get_current_user()
    return user is not None and file.created_by_id is not None and str(file.created_by_id) == str(user.id)


class FileSchema(BaseEntityMinSchema):
    filename = fields.String(attribute="filename_with_host")
    originalFilename = fields.Method("get_original_filename")
    width = fields.Integer()
    height = fields.Integer()
    thumbnailXS = fields.Boolean(attribute="thumbnail_xs")
    thumbnailS = fields.Boolean(attribute="thumbnail_s")
    thumbnailM = fields.Boolean(attribute="thumbnail_m")
    thumbnailL = fields.Boolean(attribute="thumbnail_l")
    thumbnailXL = fields.Boolean(attribute="thumbnail_xl")
    focusY = fields.Float(attribute="focus_y", allow_none=True)
    fileSize = fields.Integer(attribute="file_size")
    createdById = fields.String(attribute="created_by_id", allow_none=True)

    def get_original_filename(self, obj):
        if can_see_original_filename(obj):
            return obj.original_filename
        return None


class UploadedFileSchema(FileSchema):
    """Upload response only. Camera GPS is not read back from the database."""

    exifLat = fields.Method("get_upload_exif_lat")
    exifLng = fields.Method("get_upload_exif_lng")

    def get_upload_exif_lat(self, obj):
        return getattr(obj, "upload_exif_lat", None)

    def get_upload_exif_lng(self, obj):
        return getattr(obj, "upload_exif_lng", None)


file_schema = FileSchema()
files_schema = FileSchema(many=True)
uploaded_files_schema = UploadedFileSchema(many=True)
