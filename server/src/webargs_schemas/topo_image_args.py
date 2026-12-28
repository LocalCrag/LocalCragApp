from marshmallow import validate
from webargs import fields

from webargs_schemas.map_marker_args import map_marker_args
from webargs_schemas.uuid_string import UUIDString

topo_image_args = {
    "image": UUIDString(required=True, allow_none=False),
    "description": fields.Str(required=True, allow_none=True),
    "title": fields.Str(required=True, allow_none=True, validate=validate.Length(max=120)),
    "mapMarkers": fields.List(fields.Nested(map_marker_args), required=True, allow_none=False),
}
