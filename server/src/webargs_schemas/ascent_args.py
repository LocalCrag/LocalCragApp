from marshmallow import validate
from webargs import fields

from webargs_schemas.line_args import (
    validate_fa_date,
    validate_fa_year,
    validate_rating,
)
from webargs_schemas.uuid_string import UUIDString
from webargs_schemas.video_args import AscentVideoArgsSchema

FA_REMOVAL_MESSAGE_MAX_LENGTH = 2000
ASCENT_COMMENT_MAX_LENGTH = 5000

ticks_args = {
    "user": fields.String(required=False),
    "area": fields.String(required=False),
    "sector": fields.String(required=False),
    "crag": fields.String(required=False),
}

ascent_args = {
    "line": UUIDString(required=True, allow_none=False),
    "flash": fields.Boolean(required=True),
    "fa": fields.Boolean(required=True),
    "withKneepad": fields.Boolean(required=True),
    "soft": fields.Boolean(required=True),
    "hard": fields.Boolean(required=True),
    "gradeValue": fields.Integer(required=True),
    "rating": fields.Integer(required=True, allow_none=False, validate=validate_rating),
    "comment": fields.Str(required=True, allow_none=True, validate=validate.Length(max=ASCENT_COMMENT_MAX_LENGTH)),
    "video": fields.Nested(AscentVideoArgsSchema(), required=False, allow_none=True),
    "year": fields.Integer(required=True, allow_none=True, validate=validate_fa_year),
    "date": fields.Date(
        required=True,
        allow_none=True,
        format="iso8601",
        validate=validate_fa_date,
    ),
}

moderate_ascent_videos_args = {
    "video": fields.Nested(AscentVideoArgsSchema(), required=True, allow_none=True),
    "message": fields.Str(
        required=False,
        allow_none=True,
        load_default=None,
        validate=validate.Length(max=FA_REMOVAL_MESSAGE_MAX_LENGTH),
    ),
}

clear_ascent_fa_args = {
    "message": fields.Str(
        required=False,
        allow_none=True,
        load_default=None,
        validate=validate.Length(max=FA_REMOVAL_MESSAGE_MAX_LENGTH),
    ),
}


def cross_validate_ascent_args(args):
    if args["soft"] and args["hard"]:
        return False
    # An ascent has either a year or a full date, never both and never neither.
    if (args["year"] is None) == (args["date"] is None):
        return False
    return True
