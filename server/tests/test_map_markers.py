import uuid

from extensions import db
from models.area import Area
from models.crag import Crag
from models.enums.map_marker_type_enum import MapMarkerType
from models.map_marker import MapMarker
from models.sector import Sector


def _marker(lat, lng, marker_type, marker_id=None, name=None):
    payload = {
        "lat": lat,
        "lng": lng,
        "type": marker_type,
        "name": name,
        "description": None,
    }
    if marker_id is not None:
        payload["id"] = str(marker_id)
    return payload


def _crag_body(name, markers, portrait_id, secret=False):
    return {
        "name": name,
        "description": "Fodere et scandere.",
        "shortDescription": "Short description.",
        "rules": "Parking only on Saturday and Sunday.",
        "rulesTitle": None,
        "portraitImage": portrait_id,
        "mapMarkers": markers,
        "secret": secret,
        "condicasterCragId": None,
        "closureSchedules": [],
    }


def _sector_body(name, markers):
    return {
        "name": name,
        "description": "Sector description.",
        "shortDescription": "Sector short.",
        "portraitImage": None,
        "rules": None,
        "rulesTitle": None,
        "secret": False,
        "mapMarkers": markers,
        "condicasterCragId": None,
        "closureSchedules": [],
    }


def _area_body(name, markers):
    return {
        "name": name,
        "description": "Area description.",
        "shortDescription": "Area short.",
        "portraitImage": None,
        "secret": False,
        "mapMarkers": markers,
        "condicasterCragId": None,
        "closureSchedules": [],
    }


def _topo_body(image_id, markers, title="Draft wall"):
    return {
        "image": str(image_id),
        "title": title,
        "description": None,
        "mapMarkers": markers,
    }


def _same_id(left, right) -> bool:
    if left is None or right is None:
        return left is right
    return uuid.UUID(str(left)) == uuid.UUID(str(right))


def _assert_unchanged(marker_id, lat, lng, name, marker_type, **foreign_keys):
    db.session.expire_all()
    marker = MapMarker.find_by_id(marker_id)
    assert marker.lat == lat
    assert marker.lng == lng
    assert marker.name == name
    assert marker.type == marker_type
    for column, value in foreign_keys.items():
        assert _same_id(getattr(marker, column), value)


def test_owned_marker_id_updates_that_marker(client, moderator_token, member_token, any_file):
    portrait_id = str(any_file.id)
    created = client.post(
        "/api/crags",
        token=moderator_token,
        json=_crag_body(
            "Hidden Crag",
            [_marker(12.13, 42.42, MapMarkerType.CRAG.value, name="Hidden pin")],
            portrait_id,
            secret=True,
        ),
    )
    assert created.status_code == 201, created.text
    crag_slug = created.json["slug"]
    crag_marker_id = created.json["mapMarkers"][0]["id"]

    updated_crag = client.put(
        f"/api/crags/{crag_slug}",
        token=moderator_token,
        json=_crag_body(
            "Hidden Crag",
            [_marker(42.1, 42.2, MapMarkerType.CRAG.value, crag_marker_id, name="Hidden pin")],
            portrait_id,
            secret=True,
        ),
    )
    assert updated_crag.status_code == 200, updated_crag.text
    assert updated_crag.json["mapMarkers"][0]["id"] == crag_marker_id
    assert updated_crag.json["mapMarkers"][0]["lat"] == 42.1
    assert updated_crag.json["mapMarkers"][0]["lng"] == 42.2
    assert len(updated_crag.json["mapMarkers"]) == 1

    sector = client.put(
        "/api/sectors/pampelmousse",
        token=moderator_token,
        json=_sector_body(
            "Pampelmousse",
            [_marker(12.13, 42.42, MapMarkerType.SECTOR.value, name="Sector pin")],
        ),
    )
    assert sector.status_code == 200, sector.text
    sector_marker_id = sector.json["mapMarkers"][0]["id"]
    moved_sector = client.put(
        "/api/sectors/pampelmousse",
        token=moderator_token,
        json=_sector_body(
            "Pampelmousse",
            [_marker(42.1, 42.2, MapMarkerType.SECTOR.value, sector_marker_id, name="Sector pin")],
        ),
    )
    assert moved_sector.status_code == 200, moved_sector.text
    assert moved_sector.json["mapMarkers"][0]["id"] == sector_marker_id
    assert moved_sector.json["mapMarkers"][0]["lat"] == 42.1

    area = Area.find_by_slug("shark-attack")
    area_marker_id = str(area.map_markers[0].id)
    moved_area = client.put(
        "/api/areas/shark-attack",
        token=moderator_token,
        json=_area_body(
            "Shark Attack",
            [_marker(42.1, 42.2, MapMarkerType.AREA.value, area_marker_id, name="Area pin")],
        ),
    )
    assert moved_area.status_code == 200, moved_area.text
    assert moved_area.json["mapMarkers"][0]["id"] == area_marker_id
    assert moved_area.json["mapMarkers"][0]["lat"] == 42.1
    assert len(moved_area.json["mapMarkers"]) == 1

    drafted = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json=_topo_body(
            any_file.id,
            [_marker(12.13, 42.42, MapMarkerType.TOPO_IMAGE.value, name="Topo pin")],
        ),
    )
    assert drafted.status_code == 201, drafted.text
    image_id = drafted.json["id"]
    topo_marker_id = drafted.json["mapMarkers"][0]["id"]
    moved_topo = client.put(
        f"/api/topo-images/{image_id}",
        token=member_token,
        json=_topo_body(
            any_file.id,
            [_marker(42.1, 42.2, MapMarkerType.TOPO_IMAGE.value, topo_marker_id, name="Topo pin")],
            title="Moved pin",
        ),
    )
    assert moved_topo.status_code == 200, moved_topo.text
    assert moved_topo.json["mapMarkers"][0]["id"] == topo_marker_id
    assert moved_topo.json["mapMarkers"][0]["lat"] == 42.1
    assert len(moved_topo.json["mapMarkers"]) == 1


def test_marker_save_rejects_an_id_from_another_spot(client, moderator_token, member_token, any_file):
    portrait_id = str(any_file.id)
    created = client.post(
        "/api/crags",
        token=moderator_token,
        json=_crag_body(
            "Hidden Crag",
            [_marker(12.13, 42.42, MapMarkerType.CRAG.value, name="Hidden pin")],
            portrait_id,
            secret=True,
        ),
    )
    assert created.status_code == 201, created.text
    secret_crag = Crag.find_by_slug(created.json["slug"])
    secret_marker_id = created.json["mapMarkers"][0]["id"]

    area = Area.find_by_slug("shark-attack")
    area_marker = area.map_markers[0]
    area_marker_id = str(area_marker.id)
    area_lat = area_marker.lat
    area_lng = area_marker.lng

    sector_saved = client.put(
        "/api/sectors/pampelmousse",
        token=moderator_token,
        json=_sector_body(
            "Pampelmousse",
            [_marker(7.5, 8.5, MapMarkerType.SECTOR.value, name="Sector pin")],
        ),
    )
    assert sector_saved.status_code == 200, sector_saved.text
    sector_marker_id = sector_saved.json["mapMarkers"][0]["id"]
    sector = Sector.find_by_slug("pampelmousse")

    drafted = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json=_topo_body(any_file.id, [_marker(3.5, 4.5, MapMarkerType.TOPO_IMAGE.value, name="Own pin")]),
    )
    assert drafted.status_code == 201, drafted.text
    image_id = drafted.json["id"]
    own_topo_marker_id = drafted.json["mapMarkers"][0]["id"]

    stolen_on_create = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json=_topo_body(
            any_file.id,
            [_marker(1.0, 2.0, MapMarkerType.TOPO_IMAGE.value, secret_marker_id, name="Moved")],
            title="Stolen on create",
        ),
    )
    assert stolen_on_create.status_code == 400
    assert stolen_on_create.json["message"] == "Map marker does not belong to this spot."
    _assert_unchanged(
        secret_marker_id,
        12.13,
        42.42,
        "Hidden pin",
        MapMarkerType.CRAG,
        crag_id=secret_crag.id,
        sector_id=None,
        area_id=None,
        topo_image_id=None,
    )

    stolen_on_update = client.put(
        f"/api/topo-images/{image_id}",
        token=member_token,
        json=_topo_body(
            any_file.id,
            [_marker(1.0, 2.0, MapMarkerType.TOPO_IMAGE.value, area_marker_id, name="Moved")],
            title="Stolen on update",
        ),
    )
    assert stolen_on_update.status_code == 400
    assert stolen_on_update.json["message"] == "Map marker does not belong to this spot."
    _assert_unchanged(
        area_marker_id,
        area_lat,
        area_lng,
        None,
        MapMarkerType.AREA,
        area_id=area.id,
        crag_id=None,
        sector_id=None,
        topo_image_id=None,
    )
    _assert_unchanged(
        own_topo_marker_id,
        3.5,
        4.5,
        "Own pin",
        MapMarkerType.TOPO_IMAGE,
        topo_image_id=image_id,
    )

    stolen_by_crag = client.put(
        "/api/crags/chironico",
        token=moderator_token,
        json=_crag_body(
            "Chironico",
            [_marker(1.0, 2.0, MapMarkerType.CRAG.value, secret_marker_id, name="Moved")],
            portrait_id,
        ),
    )
    assert stolen_by_crag.status_code == 400
    assert stolen_by_crag.json["message"] == "Map marker does not belong to this spot."

    stolen_by_sector = client.put(
        "/api/sectors/upper-brione",
        token=moderator_token,
        json=_sector_body(
            "Upper Brione",
            [
                _marker(9.0, 9.0, MapMarkerType.PARKING.value, name="Lot"),
                _marker(1.0, 2.0, MapMarkerType.SECTOR.value, sector_marker_id, name="Moved"),
            ],
        ),
    )
    assert stolen_by_sector.status_code == 400
    _assert_unchanged(
        sector_marker_id,
        7.5,
        8.5,
        "Sector pin",
        MapMarkerType.SECTOR,
        sector_id=sector.id,
        crag_id=None,
        area_id=None,
        topo_image_id=None,
    )

    stolen_by_area = client.put(
        "/api/areas/another-area",
        token=moderator_token,
        json=_area_body(
            "Another Area",
            [_marker(1.0, 2.0, MapMarkerType.AREA.value, area_marker_id, name="Moved")],
        ),
    )
    assert stolen_by_area.status_code == 400
    _assert_unchanged(
        secret_marker_id,
        12.13,
        42.42,
        "Hidden pin",
        MapMarkerType.CRAG,
        crag_id=secret_crag.id,
        topo_image_id=None,
    )

    unknown_id = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json=_topo_body(
            any_file.id,
            [_marker(1.0, 2.0, MapMarkerType.TOPO_IMAGE.value, "00000000-0000-4000-8000-000000000001")],
            title="Unknown pin",
        ),
    )
    assert unknown_id.status_code == 400
    assert unknown_id.json["message"] == "Map marker does not belong to this spot."

    garbage_id = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json=_topo_body(
            any_file.id,
            [_marker(1.0, 2.0, MapMarkerType.TOPO_IMAGE.value, "not-a-uuid")],
            title="Garbage pin",
        ),
    )
    assert garbage_id.status_code == 400
    assert garbage_id.json["message"] == "Map marker does not belong to this spot."


def test_marker_type_rules_apply_per_spot(client, moderator_token, member_token, any_file):
    sector_wrong_type = client.put(
        "/api/sectors/pampelmousse",
        token=moderator_token,
        json=_sector_body("Pampelmousse", [_marker(1.0, 2.0, MapMarkerType.CRAG.value)]),
    )
    assert sector_wrong_type.status_code == 400
    assert sector_wrong_type.json["message"] == "Map marker type 'CRAG' is not allowed for sectors."

    two_sector_pins = client.put(
        "/api/sectors/pampelmousse",
        token=moderator_token,
        json=_sector_body(
            "Pampelmousse",
            [_marker(1.0, 2.0, MapMarkerType.SECTOR.value), _marker(3.0, 4.0, MapMarkerType.SECTOR.value)],
        ),
    )
    assert two_sector_pins.status_code == 400
    assert two_sector_pins.json["message"] == "Sectors can only have one SECTOR type map marker."

    area_wrong_type = client.put(
        "/api/areas/shark-attack",
        token=moderator_token,
        json=_area_body("Shark Attack", [_marker(1.0, 2.0, MapMarkerType.SECTOR.value)]),
    )
    assert area_wrong_type.status_code == 400

    topo_wrong_type = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json=_topo_body(any_file.id, [_marker(1.0, 2.0, MapMarkerType.PARKING.value)]),
    )
    assert topo_wrong_type.status_code == 400
    assert topo_wrong_type.json["message"] == "Map marker type 'PARKING' is not allowed for topo images."

    two_topo_pins = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json=_topo_body(
            any_file.id,
            [_marker(1.0, 2.0, MapMarkerType.TOPO_IMAGE.value), _marker(3.0, 4.0, MapMarkerType.TOPO_IMAGE.value)],
        ),
    )
    assert two_topo_pins.status_code == 400
    assert two_topo_pins.json["message"] == "Topo images can only have one map marker."

    sector_with_parking = client.put(
        "/api/sectors/pampelmousse",
        token=moderator_token,
        json=_sector_body(
            "Pampelmousse",
            [_marker(1.0, 2.0, MapMarkerType.SECTOR.value), _marker(3.0, 4.0, MapMarkerType.PARKING.value)],
        ),
    )
    assert sector_with_parking.status_code == 200, sector_with_parking.text
