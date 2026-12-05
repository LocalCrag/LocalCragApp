import datetime

from marshmallow import Schema, ValidationError, validate
from webargs import fields

from models.enums.drying_enum import DryingEnum
from models.enums.line_type_enum import LineTypeEnum
from models.enums.starting_position_enum import StartingPositionEnum
from util.validators import color_validator
from webargs_schemas.closure_schedule_args import closure_schedules_field
from webargs_schemas.video_args import VideosArgsSchema


def validate_fa_year(year: int):
    current_year = datetime.date.today().year
    if not 1900 <= year <= current_year:
        raise ValidationError(f"FA year must be between 1900 and {current_year}.")


def validate_fa_date(fa_date: datetime.date):
    if fa_date > datetime.date.today():
        raise ValidationError("FA date cannot be in the future.")


def validate_set_date(set_date: datetime.date):
    if set_date > datetime.date.today():
        raise ValidationError("Set date cannot be in the future.")


def validate_bolt_date(bolt_date: datetime.date):
    if bolt_date > datetime.date.today():
        raise ValidationError("Bolt date cannot be in the future.")


def validate_project_closed_since(closed_since: datetime.date):
    if closed_since > datetime.date.today():
        raise ValidationError("Closed since cannot be in the future.")


def validate_rating(value: int):
    if not (1 <= value <= 5):
        raise ValidationError("Rating must be between 1 and 5.")


class BatchLineArgsSchema(Schema):
    name = fields.Str(required=True, validate=validate.Length(max=120))
    color = fields.Str(required=False, allow_none=True, validate=color_validator)
    startingPosition = fields.Enum(StartingPositionEnum, required=True, allow_none=False)
    authorGradeValue = fields.Integer(required=True, allow_none=False, validate=validate.Range(min=-2))
    faName = fields.Str(required=False, allow_none=True, load_default=None, validate=validate.Length(max=120))
    routesetter = fields.Str(required=False, allow_none=True, load_default=None, validate=validate.Length(max=120))


class LineArgsSchema(BatchLineArgsSchema):
    faName = fields.Str(required=True, allow_none=True, validate=validate.Length(max=120))
    assumedGradeMin = fields.Integer(required=False, allow_none=True, load_default=None)
    assumedGradeMax = fields.Integer(required=False, allow_none=True, load_default=None)
    description = fields.Str(required=True, allow_none=True)
    videos = fields.List(fields.Nested(VideosArgsSchema()), required=True, allow_none=True)
    gradeScale = fields.Str(required=True, allow_none=False, validate=validate.Length(max=120))
    type = fields.Enum(LineTypeEnum, required=True, allow_none=False)
    authorRating = fields.Integer(required=True, allow_none=True, validate=validate_rating)
    faYear = fields.Integer(required=True, allow_none=True, validate=validate_fa_year)
    faDate = fields.Date(required=True, allow_none=True, validate=validate_fa_date)
    routesetter = fields.Str(required=False, allow_none=True, load_default=None, validate=validate.Length(max=120))
    setDate = fields.Date(required=False, allow_none=True, load_default=None, validate=validate_set_date)
    bolter = fields.Str(required=False, allow_none=True, load_default=None, validate=validate.Length(max=120))
    boltDate = fields.Date(required=False, allow_none=True, load_default=None, validate=validate_bolt_date)
    projectOwner = fields.Str(required=False, allow_none=True, load_default=None, validate=validate.Length(max=120))
    projectOwnerUserId = fields.UUID(required=False, allow_none=True, load_default=None)
    projectClosedSince = fields.Date(
        required=False, allow_none=True, load_default=None, validate=validate_project_closed_since
    )
    drying = fields.Enum(DryingEnum, required=False, allow_none=True, load_default=None)
    secret = fields.Boolean(required=True, allow_none=False)
    variant = fields.Boolean(required=True, allow_none=False)
    eliminate = fields.Boolean(required=True, allow_none=False)
    traverse = fields.Boolean(required=True, allow_none=False)
    highball = fields.Boolean(required=True, allow_none=False)
    lowball = fields.Boolean(required=True, allow_none=False)
    morpho = fields.Boolean(required=True, allow_none=False)
    noTopout = fields.Boolean(required=True, allow_none=False)
    badDropzone = fields.Boolean(required=True, allow_none=False)
    childFriendly = fields.Boolean(required=True, allow_none=False)
    roof = fields.Boolean(required=True, allow_none=False)
    slab = fields.Boolean(required=True, allow_none=False)
    vertical = fields.Boolean(required=True, allow_none=False)
    overhang = fields.Boolean(required=True, allow_none=False)
    athletic = fields.Boolean(required=True, allow_none=False)
    technical = fields.Boolean(required=True, allow_none=False)
    endurance = fields.Boolean(required=True, allow_none=False)
    cruxy = fields.Boolean(required=True, allow_none=False)
    dyno = fields.Boolean(required=True, allow_none=False)
    jugs = fields.Boolean(required=True, allow_none=False)
    sloper = fields.Boolean(required=True, allow_none=False)
    crimps = fields.Boolean(required=True, allow_none=False)
    pockets = fields.Boolean(required=True, allow_none=False)
    pinches = fields.Boolean(required=True, allow_none=False)
    undercling = fields.Boolean(required=True, allow_none=False)
    crack = fields.Boolean(required=True, allow_none=False)
    dihedral = fields.Boolean(required=True, allow_none=False)
    compression = fields.Boolean(required=True, allow_none=False)
    arete = fields.Boolean(required=True, allow_none=False)
    mantle = fields.Boolean(required=True, allow_none=False)
    closureSchedules = closure_schedules_field
    faSuggestionForProject = fields.UUID(required=False, allow_none=True, load_default=None)


batch_line_args = BatchLineArgsSchema()
line_args = LineArgsSchema()


def cross_validate_line_args(args):
    if args.get("faYear") and args.get("faDate"):
        return False
    return True
