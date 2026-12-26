from marshmallow import validate
from webargs import fields

from webargs_schemas.uuid_string import UUIDString

comment_args = {
    "message": fields.Str(required=True, validate=validate.Length(min=1, max=10000)),
    "objectType": fields.Str(
        required=True,
        validate=validate.OneOf(["Line", "Area", "Sector", "Crag", "Region", "Post", "RockExplorerFeature", "Ascent"]),
    ),
    "objectId": UUIDString(required=True),
    "parentId": UUIDString(required=False, allow_none=True),
}

comment_update_args = {
    "message": fields.Str(required=True, validate=validate.Length(min=1, max=10000)),
}
