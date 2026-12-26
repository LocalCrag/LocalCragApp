from marshmallow import validate
from webargs import fields

from webargs_schemas.uuid_string import UUIDString

region_args = {
    "name": fields.Str(required=True, validate=validate.Length(max=120)),
    "description": fields.Str(required=True, allow_none=True),
    "rules": fields.Str(required=True, allow_none=True),
    "rulesTitle": fields.Str(required=True, allow_none=True, validate=validate.Length(max=255)),
    "image": UUIDString(required=True, allow_none=True),
}
