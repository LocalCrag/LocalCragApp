from marshmallow import validate
from webargs import fields

from webargs_schemas.uuid_string import UUIDString

moderator_task_args = {
    "title": fields.Str(required=True, validate=validate.Length(min=1, max=120)),
    "description": fields.Str(required=False, allow_none=True),
    "objectType": fields.Str(required=True, validate=validate.OneOf(["Line", "Area", "Sector", "Crag", "Region"])),
    "objectId": UUIDString(required=True),
    "assignedToId": UUIDString(required=False, allow_none=True),
}

moderator_task_update_args = {
    "title": fields.Str(required=True, validate=validate.Length(min=1, max=120)),
    "description": fields.Str(required=False, allow_none=True),
    "assignedToId": UUIDString(required=False, allow_none=True),
}
