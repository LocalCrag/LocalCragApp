from marshmallow import fields
from marshmallow_enum import EnumField

from extensions import ma
from marshmallow_schemas.line_schema import LineFaUserSchema
from models.enums.line_type_enum import LineTypeEnum


class RatingControversySpotSchema(ma.Schema):
    name = fields.String()
    slug = fields.String()


class RatingControversyLineSchema(ma.Schema):
    id = fields.String()
    name = fields.String()
    slug = fields.String()
    type = EnumField(LineTypeEnum, by_value=True)
    gradeScale = fields.String(attribute="grade_scale")
    authorGradeValue = fields.Integer(attribute="author_grade_value")
    userGradeValue = fields.Integer(attribute="user_grade_value")
    authorRating = fields.Integer(attribute="author_rating", allow_none=True)
    userRating = fields.Integer(attribute="user_rating", allow_none=True)
    ascentCount = fields.Integer(attribute="ascent_count")
    gradeDiffers = fields.Method("get_grade_differs")
    ratingDiffers = fields.Method("get_rating_differs")
    faLogs = fields.Method("get_fa_logs")
    authorFaDate = fields.Date(attribute="fa_date", allow_none=True)
    authorFaYear = fields.Integer(attribute="fa_year", allow_none=True)
    authorFaName = fields.String(attribute="fa_name", allow_none=True)
    earliestFaDate = fields.Method("get_earliest_fa_date")
    earliestFaYear = fields.Method("get_earliest_fa_year")
    area = fields.Nested(RatingControversySpotSchema())
    sector = fields.Nested(RatingControversySpotSchema(), attribute="area.sector")
    crag = fields.Nested(RatingControversySpotSchema(), attribute="area.sector.crag")

    def get_grade_differs(self, line):
        return line.author_grade_value != line.user_grade_value

    def get_rating_differs(self, line):
        return line.author_rating is not None and line.author_rating != line.user_rating

    def get_fa_logs(self, line):
        return LineFaUserSchema(many=True).dump(getattr(line, "fa_logs", None) or [])

    def get_earliest_fa_date(self, line):
        earliest = getattr(line, "earliest_fa", None) or {}
        date = earliest.get("date")
        return date.isoformat() if date else None

    def get_earliest_fa_year(self, line):
        earliest = getattr(line, "earliest_fa", None) or {}
        return earliest.get("year")


rating_controversy_lines_schema = RatingControversyLineSchema(many=True)
