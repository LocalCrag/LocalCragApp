from marshmallow import fields

from marshmallow_schemas.base_entity_schema import BaseEntityMinSchema


class FileSchema(BaseEntityMinSchema):
    filename = fields.String(attribute="filename_with_host")
    originalFilename = fields.String(attribute="original_filename")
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
