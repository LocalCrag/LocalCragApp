import math

from marshmallow import ValidationError, validate
from webargs import fields

from models.enums.line_type_enum import LineTypeEnum
from models.enums.rock_explorer_access_issue_enum import RockExplorerAccessIssueEnum
from models.enums.rock_explorer_potential_enum import RockExplorerPotentialEnum
from models.enums.rock_explorer_rock_quality_enum import RockExplorerRockQualityEnum
from models.enums.rock_explorer_rock_type_enum import RockExplorerRockTypeEnum
from webargs_schemas.map_marker_args import validate_latitude, validate_longitude

# Size limits. The client records one path position every 5 m, so 20,000 positions are 100 km.
FEATURE_DESCRIPTION_MAX_LENGTH = 5000
ITEM_DESCRIPTION_MAX_LENGTH = 2000
MAX_TOPO_LINKS = 100
MAX_PARKING_SITES = 50
MAX_PATHS = 100
MAX_PATH_POSITIONS = 20000
MAX_TOTAL_PATH_POSITIONS = 50000
MAX_PATH_POSITION_LENGTH = 6
MAX_POLYGON_RINGS = 10
MAX_POLYGON_POSITIONS = 5000

_potential = fields.Str(
    load_default=None,
    allow_none=True,
    validate=validate.OneOf([e.value for e in RockExplorerPotentialEnum]),
)
_rock_quality = fields.Str(
    load_default=None,
    allow_none=True,
    validate=validate.OneOf([e.value for e in RockExplorerRockQualityEnum]),
)
_rock_type = fields.Str(
    load_default=None,
    allow_none=True,
    validate=validate.OneOf([e.value for e in RockExplorerRockTypeEnum]),
)
_grade_line_type = fields.Str(
    load_default=None,
    allow_none=True,
    validate=validate.OneOf([e.value for e in LineTypeEnum]),
)
_access_issues = fields.List(
    fields.Str(validate=validate.OneOf([e.value for e in RockExplorerAccessIssueEnum])),
    load_default=list,
    validate=validate.Length(max=len(RockExplorerAccessIssueEnum)),
)

_topo_link_item = {
    "objectType": fields.Str(
        required=True,
        validate=validate.OneOf(["Line", "Area", "Sector", "Crag"]),
    ),
    "objectId": fields.UUID(required=True),
}

_parking_site_item = {
    "id": fields.Str(required=True, validate=validate.Length(min=1, max=64)),
    "lat": fields.Float(required=True, validate=validate_latitude),
    "lng": fields.Float(required=True, validate=validate_longitude),
    "title": fields.Str(load_default=None, allow_none=True, validate=validate.Length(max=120)),
    "description": fields.Str(
        load_default=None, allow_none=True, validate=validate.Length(max=ITEM_DESCRIPTION_MAX_LENGTH)
    ),
}


def _is_number(value):
    return not isinstance(value, bool) and isinstance(value, (int, float)) and math.isfinite(value)


def _validate_position(position, label, max_length=3):
    """
    A GeoJSON position: `[lng, lat]`, optionally followed by an altitude. Recorded path positions
    may carry up to MAX_PATH_POSITION_LENGTH values (altitude, timestamp, accuracy), each a number or null.
    """
    if not isinstance(position, (list, tuple)) or not 2 <= len(position) <= max_length:
        raise ValidationError(f"Each {label} position must be [lng, lat].")
    if not _is_number(position[0]) or not _is_number(position[1]):
        raise ValidationError(f"{label} coordinates must be numbers.")
    if any(value is not None and not _is_number(value) for value in position[2:]):
        raise ValidationError(f"{label} coordinates must be numbers.")
    validate_longitude(position[0])
    validate_latitude(position[1])


def _validate_geometry_keys(geometry, label):
    if not isinstance(geometry, dict):
        raise ValidationError(f"{label} geometry must be an object.")
    if set(geometry) - {"type", "coordinates"}:
        raise ValidationError(f"{label} geometry may only contain type and coordinates.")


def validate_path_linestring(geometry):
    """Validate a GeoJSON LineString with at most MAX_PATH_POSITIONS positions."""
    _validate_geometry_keys(geometry, "path")
    if geometry.get("type") != "LineString":
        raise ValidationError("path geometry.type must be LineString.")
    coordinates = geometry.get("coordinates")
    if not isinstance(coordinates, list) or len(coordinates) < 2:
        raise ValidationError("path LineString requires at least 2 positions.")
    if len(coordinates) > MAX_PATH_POSITIONS:
        raise ValidationError(f"path LineString may have at most {MAX_PATH_POSITIONS} positions.")
    for position in coordinates:
        _validate_position(position, "LineString", MAX_PATH_POSITION_LENGTH)


def validate_feature_geometry(geometry):
    """Validate the GeoJSON Point or Polygon of a feature. None means no geometry (drafts)."""
    if geometry is None:
        return
    coordinates = geometry.get("coordinates")
    if geometry.get("type") == "Point":
        _validate_position(coordinates, "Point")
        return
    if not isinstance(coordinates, list) or not 1 <= len(coordinates) <= MAX_POLYGON_RINGS:
        raise ValidationError(f"Polygon requires between 1 and {MAX_POLYGON_RINGS} rings.")
    total = 0
    for ring in coordinates:
        if not isinstance(ring, list) or len(ring) < 4:
            raise ValidationError("Each Polygon ring requires at least 4 positions.")
        total += len(ring)
        if total > MAX_POLYGON_POSITIONS:
            raise ValidationError(f"Polygon may have at most {MAX_POLYGON_POSITIONS} positions.")
        for position in ring:
            _validate_position(position, "Polygon")
        if list(ring[0][:2]) != list(ring[-1][:2]):
            raise ValidationError("Each Polygon ring must end at its first position.")


def validate_paths(paths):
    validate_unique_item_ids(paths)
    if len(paths) > MAX_PATHS:
        raise ValidationError(f"A feature may have at most {MAX_PATHS} paths.")
    if sum(len(path["geometry"]["coordinates"]) for path in paths) > MAX_TOTAL_PATH_POSITIONS:
        raise ValidationError(f"The paths of a feature may have at most {MAX_TOTAL_PATH_POSITIONS} positions.")


def validate_parking_sites(parking_sites):
    validate_unique_item_ids(parking_sites)
    if len(parking_sites) > MAX_PARKING_SITES:
        raise ValidationError(f"A feature may have at most {MAX_PARKING_SITES} parking sites.")


_path_item = {
    "id": fields.Str(required=True, validate=validate.Length(min=1, max=64)),
    "source": fields.Str(
        load_default="manual",
        validate=validate.OneOf(["gps", "manual"]),
    ),
    "title": fields.Str(load_default=None, allow_none=True, validate=validate.Length(max=120)),
    "description": fields.Str(
        load_default=None, allow_none=True, validate=validate.Length(max=ITEM_DESCRIPTION_MAX_LENGTH)
    ),
    "geometry": fields.Dict(required=True, validate=validate_path_linestring),
}

_feature_geometry = {
    "type": fields.Str(required=True, validate=validate.OneOf(["Point", "Polygon"])),
    "coordinates": fields.Field(required=True),
}


def validate_unique_item_ids(items):
    ids = [item["id"] for item in items]
    if len(ids) != len(set(ids)):
        raise ValidationError("ids must be unique.")


rock_explorer_feature_args = {
    "title": fields.Str(load_default=None, allow_none=True, validate=validate.Length(max=120)),
    "description": fields.Str(
        load_default=None, allow_none=True, validate=validate.Length(max=FEATURE_DESCRIPTION_MAX_LENGTH)
    ),
    "status": fields.Str(
        load_default="published",
        validate=validate.OneOf(["draft", "published"]),
    ),
    "recordingDeviceId": fields.Str(
        load_default=None,
        allow_none=True,
        validate=validate.Length(min=1, max=128),
    ),
    "potential": _potential,
    "rockQuality": _rock_quality,
    "rockType": _rock_type,
    "gradeLineType": _grade_line_type,
    "gradeScale": fields.Str(load_default=None, allow_none=True, validate=validate.Length(max=32)),
    "gradeValueMin": fields.Int(load_default=None, allow_none=True),
    "gradeValueMax": fields.Int(load_default=None, allow_none=True),
    "accessIssues": _access_issues,
    "topoLinks": fields.List(
        fields.Nested(_topo_link_item), load_default=list, validate=validate.Length(max=MAX_TOPO_LINKS)
    ),
    "parkingSites": fields.List(
        fields.Nested(_parking_site_item),
        load_default=list,
        validate=validate_parking_sites,
    ),
    "paths": fields.List(
        fields.Nested(_path_item),
        load_default=list,
        validate=validate_paths,
    ),
    "geometry": fields.Nested(
        _feature_geometry, required=False, allow_none=True, load_default=None, validate=validate_feature_geometry
    ),
}


def cross_validate_rock_explorer_feature_args(args):
    grade_min = args.get("gradeValueMin")
    grade_max = args.get("gradeValueMax")
    if grade_min is not None and grade_max is not None and grade_max < grade_min:
        raise ValidationError({"gradeValueMax": ["gradeValueMax must be greater than or equal to gradeValueMin."]})

    status = args.get("status") or "published"
    if status == "published":
        if args.get("geometry") is None:
            raise ValidationError({"geometry": ["Geometry is required for published features."]})
        if args.get("potential") is None:
            raise ValidationError({"potential": ["Potential is required for published features."]})
    elif status == "draft":
        if not args.get("recordingDeviceId"):
            raise ValidationError({"recordingDeviceId": ["Recording device id is required for drafts."]})


rock_explorer_clone_args = {
    "recordingDeviceId": fields.Str(required=True, validate=validate.Length(min=1, max=128)),
}
