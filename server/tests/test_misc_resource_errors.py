"""Validation and error branches of the map marker, mention and health resources."""

import uuid
from unittest.mock import patch

import pytest

from error_handling.http_exceptions.bad_request import BadRequest
from extensions import db
from models.area import Area
from models.crag import Crag
from models.enums.map_marker_type_enum import (
    MapMarkerType,
    disabled_marker_types_area,
    disabled_marker_types_crag,
    disabled_marker_types_sector,
    disabled_marker_types_topo_image,
)
from models.line import Line
from models.map_marker import MapMarker
from models.sector import Sector
from models.topo_image import TopoImage
from resources.map_resources import (
    _marker_id_key,
    create_or_update_markers,
    validate_marker_type,
)
from resources.mention_resources import _parse_uuid

PARENTS = {
    "crag": (Crag, "crags", disabled_marker_types_crag, MapMarkerType.CRAG),
    "sector": (Sector, "sectors", disabled_marker_types_sector, MapMarkerType.SECTOR),
    "area": (Area, "areas", disabled_marker_types_area, MapMarkerType.AREA),
    "topo_image": (TopoImage, "topo images", disabled_marker_types_topo_image, MapMarkerType.TOPO_IMAGE),
}


def _parent(kind):
    if kind == "crag":
        return Crag.find_by_slug("brione")
    if kind == "sector":
        return Sector.find_by_slug("pampelmousse")
    if kind == "area":
        return Area.find_by_slug("shark-attack")
    return TopoImage.query.first()


def _marker_json(marker_type, *, marker_id=None, lat=1.0, lng=2.0):
    return {"id": marker_id, "lat": lat, "lng": lng, "name": "Pin", "description": "<p>x</p>", "type": marker_type}


# Map markers


@pytest.mark.parametrize("marker_type", list(MapMarkerType), ids=lambda t: t.value)
@pytest.mark.parametrize("kind", list(PARENTS))
def test_marker_type_rules_for_every_parent_and_type(client, kind, marker_type):
    _model, label, disabled, _own = PARENTS[kind]
    parent = _parent(kind)

    if marker_type in disabled:
        with pytest.raises(BadRequest) as error:
            validate_marker_type(_marker_json(marker_type), parent)
        assert error.value.message == f"Map marker type '{marker_type.value}' is not allowed for {label}."
    else:
        validate_marker_type(_marker_json(marker_type), parent)


@pytest.mark.parametrize(
    "kind,message",
    [
        ("crag", "Crags can only have one CRAG type map marker."),
        ("sector", "Sectors can only have one SECTOR type map marker."),
        ("area", "Areas can only have one AREA type map marker."),
        ("topo_image", "Topo images can only have one map marker."),
    ],
)
def test_parent_accepts_only_one_marker_of_its_own_type(client, kind, message):
    own_type = PARENTS[kind][3]
    parent = _parent(kind)
    before = MapMarker.query.count()

    with pytest.raises(BadRequest) as error:
        create_or_update_markers([_marker_json(own_type), _marker_json(own_type, lat=3.0)], parent)

    assert error.value.message == message
    assert MapMarker.query.count() == before


@pytest.mark.parametrize("supplied_id", [str(uuid.uuid4()), "not-a-uuid", 12345])
def test_marker_id_that_is_not_on_the_spot_is_refused(client, supplied_id):
    crag = _parent("crag")

    with pytest.raises(BadRequest) as error:
        create_or_update_markers([_marker_json(MapMarkerType.PARKING, marker_id=supplied_id)], crag)

    assert error.value.message == "Map marker does not belong to this spot."


def test_marker_of_another_spot_is_refused(client):
    other = MapMarker()
    other.lat, other.lng, other.name, other.type = 1.0, 2.0, "Other", MapMarkerType.PARKING
    other.crag = Crag.find_by_slug("chironico")
    db.session.add(other)
    db.session.commit()

    with pytest.raises(BadRequest):
        create_or_update_markers([_marker_json(MapMarkerType.PARKING, marker_id=str(other.id))], _parent("crag"))

    assert db.session.get(MapMarker, other.id).name == "Other"


def test_markers_are_updated_added_and_removed(client):
    crag = _parent("crag")
    first = create_or_update_markers([_marker_json(MapMarkerType.PARKING), _marker_json(MapMarkerType.OTHER)], crag)
    crag.map_markers = first
    db.session.commit()
    kept, dropped = first

    saved = create_or_update_markers(
        [
            _marker_json(MapMarkerType.PARKING, marker_id=str(kept.id).upper(), lat=9.0),
            _marker_json(MapMarkerType.ACCESS_POINT),
        ],
        crag,
    )
    db.session.flush()

    assert saved[0] is kept and kept.lat == 9.0
    assert saved[1].id != dropped.id and saved[1].type == MapMarkerType.ACCESS_POINT
    dropped_id = dropped.id
    db.session.commit()
    db.session.expire_all()
    assert db.session.get(MapMarker, dropped_id) is None
    assert {marker.id for marker in Crag.find_by_slug("brione").map_markers} >= {kept.id}


@pytest.mark.parametrize(
    "value,expected",
    [
        (None, None),
        ("", None),
        ("nope", None),
        (object(), None),
        ("12345678-1234-5678-1234-567812345678", "12345678-1234-5678-1234-567812345678"),
        ("12345678123456781234567812345678", "12345678-1234-5678-1234-567812345678"),
        (uuid.UUID("12345678-1234-5678-1234-567812345678"), "12345678-1234-5678-1234-567812345678"),
    ],
)
def test_marker_id_key_is_a_canonical_uuid_or_none(value, expected):
    assert _marker_id_key(value) == expected


@pytest.mark.parametrize("param", ["crag-id", "sector-id", "area-id"])
def test_markers_of_an_unknown_parent_are_an_empty_collection(client, param):
    rv = client.get(f"/api/maps/markers?{param}={uuid.uuid4()}")

    assert rv.status_code == 200
    assert rv.json == {"type": "FeatureCollection", "features": []}


# Mentions


@pytest.mark.parametrize("mention_id", ["not-a-uuid", "1234", "00000000-0000-0000-0000-00000000000g"])
def test_mention_with_a_malformed_id_is_not_found(client, mention_id):
    rv = client.get(f"/api/mentions/line/{mention_id}")

    assert rv.status_code == 404


@pytest.mark.parametrize("mention_type", ["LINE", "Line", " line "])
def test_mention_type_ignores_case_and_spaces(client, mention_type):
    line = Line.find_by_slug("the-vessel")

    rv = client.get(f"/api/mentions/{mention_type}/{line.id}")

    assert rv.status_code == 200
    assert rv.json["type"] == "LINE"
    assert rv.json["item"]["slug"] == "the-vessel"


def test_mention_that_cannot_be_serialized_is_not_found(client):
    line = Line.find_by_slug("the-vessel")

    with patch("resources.mention_resources.serialize_search_result", return_value=None):
        rv = client.get(f"/api/mentions/line/{line.id}")

    assert rv.status_code == 404


# Health


def test_health_reports_a_failed_database(client, s3_mock):
    with patch.object(db.session, "execute", side_effect=RuntimeError("db down")):
        rv = client.get("/api/health")

    assert rv.status_code == 503
    assert rv.json == {"server": "healthy", "database": "Connection failed", "s3": "healthy"}


def test_health_reports_database_and_storage_failures_together(client):
    with patch.object(db.session, "execute", side_effect=RuntimeError("db down")):
        with patch("resources.health_resources.get_s3_client", side_effect=RuntimeError("no s3")):
            rv = client.get("/api/health")

    assert rv.status_code == 503
    assert rv.json == {"server": "healthy", "database": "Connection failed", "s3": "Connection failed"}


@pytest.mark.parametrize("value", ["not-a-uuid", None, 12345, ""])
def test_mention_id_parser_returns_none_for_non_uuids(value):
    """The route's uuid converter answers 404 first; the parser is the second guard."""
    assert _parse_uuid(value) is None


def test_mention_id_parser_reads_uuids():
    value = uuid.uuid4()
    assert _parse_uuid(str(value)) == value
