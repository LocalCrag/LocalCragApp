from marshmallow import fields

from extensions import ma
from models.enums.line_type_enum import LineTypeEnum


class ScaleSchema(ma.SQLAlchemySchema):
    name = fields.String()
    type = fields.Enum(LineTypeEnum, by_value=True)
    grades = fields.List(fields.Dict)
    gradeBrackets = fields.Dict(attribute="grade_brackets")
    isDefault = fields.Boolean(attribute="is_default")


scale_schema = ScaleSchema()
scales_schema = ScaleSchema(many=True)
