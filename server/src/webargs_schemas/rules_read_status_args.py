from marshmallow import validate
from webargs import fields

from webargs_schemas.uuid_string import UUIDString

mark_rules_read_args = {
    "entityType": fields.Str(
        required=True,
        validate=validate.OneOf(["Region", "Crag", "Sector"]),
    ),
    "entityId": UUIDString(required=True),
    "acknowledgedRulesUpdatedAt": fields.DateTime(required=True, allow_none=True),
}
