from datetime import date, datetime, timedelta, timezone

import pytest

from extensions import db
from models.area import Area
from models.closure_schedule import ClosureSchedule
from models.crag import Crag
from models.enums.closure_schedule_type_enum import ClosureScheduleTypeEnum
from models.enums.map_marker_type_enum import MapMarkerType
from models.line import Line
from models.line_path import LinePath
from models.sector import Sector
from models.topo_image import TopoImage
from util.scheduled_closure import apply_materialized_closures


def test_create_closed_line_in_open_area(client, moderator_token):
    line_data = {
        "name": "Secret Kingline",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 19,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 5,
        "faYear": 2016,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "FRENCH",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "morpho": True,
        "variant": False,
        "lowball": True,
        "noTopout": True,
        "badDropzone": True,
        "childFriendly": True,
        "roof": True,
        "slab": True,
        "vertical": True,
        "overhang": True,
        "athletic": True,
        "technical": True,
        "endurance": True,
        "cruxy": True,
        "dyno": True,
        "jugs": True,
        "sloper": True,
        "crimps": True,
        "pockets": True,
        "pinches": True,
        "undercling": True,
        "crack": True,
        "dihedral": True,
        "compression": True,
        "arete": True,
        "mantle": True,
        "secret": False,
        "closureSchedules": [
            {
                "scheduleType": "PERMANENT",
                "reason": "Uncooperative municipal association",
            }
        ],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["closed"] is True
    assert res["closedReasons"] == [{"reason": "Uncooperative municipal association"}]

    # Test, that area, sector and crag are still open

    rv = client.get("/api/areas/shark-attack")
    assert rv.status_code == 200
    res = rv.json
    assert res["closed"] is False

    rv = client.get("/api/sectors/pampelmousse")
    assert rv.status_code == 200
    res = rv.json
    assert res["closed"] is False

    rv = client.get("/api/crags/brione")
    assert rv.status_code == 200
    res = rv.json
    assert res["closed"] is False


def test_change_crag_to_closed_then_create_open_line_in_it(client, moderator_token, any_file):
    crag_data = {
        "name": "brione",
        "description": "Fodere et scandere. 2",
        "shortDescription": "Fodere et scandere 3.",
        "rules": "Parking only on Saturday and Sunday 2.",
        "rulesTitle": None,
        "portraitImage": str(any_file.id),
        "mapMarkers": [
            {
                "lat": 12.13,
                "lng": 42.42,
                "type": MapMarkerType.CRAG.value,
                "description": None,
                "name": None,
            }
        ],
        "secret": False,
        "closureSchedules": [
            {
                "scheduleType": "PERMANENT",
                "reason": "Aggressive hunting leaseholder",
            }
        ],
        "condicasterCragId": None,
    }

    rv = client.put("/api/crags/brione", token=moderator_token, json=crag_data)
    assert rv.status_code == 200
    res = rv.json
    assert res["closed"] is True

    # Test, that sectors, areas and lines are now also closed

    rv = client.get("/api/sectors/pampelmousse", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["closed"] is True

    rv = client.get("/api/sectors/upper-brione", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["closed"] is True


def test_remove_closure_schedule_from_crag(client, moderator_token, any_file):
    crag_data = {
        "name": "brione",
        "description": "Fodere et scandere. 2",
        "shortDescription": "Fodere et scandere 3.",
        "rules": "Parking only on Saturday and Sunday 2.",
        "rulesTitle": None,
        "portraitImage": str(any_file.id),
        "mapMarkers": [
            {
                "lat": 12.13,
                "lng": 42.42,
                "type": MapMarkerType.CRAG.value,
                "description": None,
                "name": None,
            }
        ],
        "secret": False,
        "closureSchedules": [
            {
                "scheduleType": "PERMANENT",
                "reason": "Temporary works",
            }
        ],
        "condicasterCragId": None,
    }

    rv = client.put("/api/crags/brione", token=moderator_token, json=crag_data)
    assert rv.status_code == 200
    assert len(rv.json["closureSchedules"]) == 1
    assert rv.json["closed"] is True

    crag_data["closureSchedules"] = []
    rv = client.put("/api/crags/brione", token=moderator_token, json=crag_data)
    assert rv.status_code == 200
    assert rv.json["closureSchedules"] == []
    assert rv.json["closed"] is False


def test_closure_schedule_of_other_entity_cannot_be_rewritten(client, moderator_token, any_file):
    def crag_data(name, closure_schedules):
        return {
            "name": name,
            "description": None,
            "shortDescription": None,
            "rules": None,
            "rulesTitle": None,
            "portraitImage": str(any_file.id),
            "mapMarkers": [],
            "secret": False,
            "closureSchedules": closure_schedules,
            "condicasterCragId": None,
        }

    rv = client.put(
        "/api/crags/brione",
        token=moderator_token,
        json=crag_data(
            "brione", [{"scheduleType": "FIXED", "reason": "Works", "startDate": "2020-01-01", "endDate": "2020-01-31"}]
        ),
    )
    assert rv.status_code == 200
    brione_schedule = rv.json["closureSchedules"][0]

    # Saving another crag with the id of brione's schedule must not touch that schedule
    foreign_payload = [{"id": brione_schedule["id"], "scheduleType": "PERMANENT", "reason": "Hijacked"}]
    rv = client.put("/api/crags/chironico", token=moderator_token, json=crag_data("chironico", foreign_payload))
    assert rv.status_code == 400

    rv = client.get("/api/crags/chironico", token=moderator_token)
    assert rv.status_code == 200
    assert rv.json["closed"] is False

    rv = client.get("/api/crags/brione", token=moderator_token)
    assert rv.status_code == 200
    assert rv.json["closed"] is False

    # The schedule is still editable through its owner and was not changed by the rejected request
    owner_payload = [dict(brione_schedule, reason="Works extended", endDate="2020-02-29")]
    schedule = ClosureSchedule.find_by_id(brione_schedule["id"])
    assert schedule.schedule_type == ClosureScheduleTypeEnum.FIXED
    assert schedule.reason == "Works"
    assert str(schedule.crag_id) == str(Crag.find_by_slug("brione").id)

    rv = client.put("/api/crags/brione", token=moderator_token, json=crag_data("brione", owner_payload))
    assert rv.status_code == 200
    assert len(rv.json["closureSchedules"]) == 1
    assert rv.json["closureSchedules"][0]["id"] == brione_schedule["id"]
    assert rv.json["closureSchedules"][0]["reason"] == "Works extended"


# Test that creating a closed line in a closed area doesn't change the closed state of it's parents
def test_secret_property_doesnt_change(client, moderator_token, any_file):
    # First make crag secret...
    crag_data = {
        "name": "Glees 2",
        "description": "Fodere et scandere. 2",
        "shortDescription": "Fodere et scandere 3.",
        "rules": "Parking only on Saturday and Sunday 2.",
        "rulesTitle": None,
        "portraitImage": str(any_file.id),
        "mapMarkers": [
            {
                "lat": 12.13,
                "lng": 42.42,
                "type": MapMarkerType.CRAG.value,
                "description": None,
                "name": None,
            }
        ],
        "secret": False,
        "closureSchedules": [
            {
                "scheduleType": "PERMANENT",
                "reason": "Naturschutzgebiet",
            }
        ],
        "condicasterCragId": None,
    }

    rv = client.put("/api/crags/brione", token=moderator_token, json=crag_data)
    assert rv.status_code == 200

    # Add a closed line
    line_data = {
        "name": "Secret Kingline",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 19,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 5,
        "faYear": 2016,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "FRENCH",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "morpho": True,
        "variant": False,
        "lowball": True,
        "noTopout": True,
        "badDropzone": True,
        "childFriendly": True,
        "roof": True,
        "slab": True,
        "vertical": True,
        "overhang": True,
        "athletic": True,
        "technical": True,
        "endurance": True,
        "cruxy": True,
        "dyno": True,
        "jugs": True,
        "sloper": True,
        "crimps": True,
        "pockets": True,
        "pinches": True,
        "undercling": True,
        "crack": True,
        "dihedral": True,
        "compression": True,
        "arete": True,
        "mantle": True,
        "secret": False,
        "closureSchedules": [
            {
                "scheduleType": "PERMANENT",
                "reason": "Private property",
            }
        ],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["closed"] is True

    # Test, that area, sector and crag are still closed

    rv = client.get("/api/areas/shark-attack", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["closed"] is True

    rv = client.get("/api/sectors/pampelmousse", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["closed"] is True

    rv = client.get("/api/crags/glees-2", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["closed"] is True


def _close_permanently(**owner):
    """Give a crag, sector, area or line a permanent closure schedule and materialize the closed flags."""
    db.session.add(ClosureSchedule(schedule_type=ClosureScheduleTypeEnum.PERMANENT, reason="Rockfall", **owner))
    db.session.commit()
    apply_materialized_closures()


def _ensure_line_path(line, topo_image):
    if LinePath.query.filter_by(line_id=line.id, topo_image_id=topo_image.id).count() == 0:
        LinePath.query.filter_by(line_id=line.id).delete(synchronize_session=False)
        db.session.add(
            LinePath(
                line_id=line.id,
                topo_image_id=topo_image.id,
                created_by_id=topo_image.created_by_id,
                order_index=0,
                order_index_for_line=0,
                path=[1.0, 1.0, 2.0, 2.0],
            )
        )
        db.session.commit()


def test_move_line_out_of_closed_area_reopens_line(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    target_area = Area.query.filter(Area.id != line.area_id).first()
    _close_permanently(area_id=line.area_id)
    assert Line.find_by_slug("the-vessel").closed is True
    assert target_area.closed is False

    rv = client.put(f"/api/lines/{line.slug}/move", token=moderator_token, json={"areaId": str(target_area.id)})
    assert rv.status_code == 200

    moved = Line.find_by_slug(line.slug)
    assert moved.area_id == target_area.id
    assert moved.closed is False
    assert moved.closure_is_permanent is False


def test_move_line_with_own_closure_out_of_closed_area_keeps_line_closed(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    target_area = Area.query.filter(Area.id != line.area_id).first()
    _close_permanently(area_id=line.area_id)
    _close_permanently(line_id=line.id)

    rv = client.put(f"/api/lines/{line.slug}/move", token=moderator_token, json={"areaId": str(target_area.id)})
    assert rv.status_code == 200

    moved = Line.find_by_slug(line.slug)
    assert moved.closed is True
    assert moved.closure_is_permanent is True


def test_move_area_out_of_closed_sector_reopens_area_and_lines(client, moderator_token):
    area = Area.find_by_slug("shark-attack")
    line_ids = [line.id for line in area.lines]
    assert line_ids
    target_sector = Sector.query.filter(Sector.id != area.sector_id).first()
    _close_permanently(sector_id=area.sector_id)
    assert Area.find_by_slug("shark-attack").closed is True
    assert target_sector.closed is False

    rv = client.put(f"/api/areas/{area.slug}/move", token=moderator_token, json={"sectorId": str(target_sector.id)})
    assert rv.status_code == 200

    moved = Area.find_by_slug(area.slug)
    assert moved.sector_id == target_sector.id
    assert moved.closed is False
    assert [line.closed for line in Line.query.filter(Line.id.in_(line_ids))] == [False] * len(line_ids)


def test_move_area_into_permanently_closed_sector_marks_closure_permanent(client, moderator_token):
    area = Area.find_by_slug("shark-attack")
    target_sector = Sector.query.filter(Sector.id != area.sector_id).first()
    _close_permanently(sector_id=target_sector.id)

    rv = client.put(f"/api/areas/{area.slug}/move", token=moderator_token, json={"sectorId": str(target_sector.id)})
    assert rv.status_code == 200

    moved = Area.find_by_slug(area.slug)
    assert moved.closed is True
    assert moved.closure_is_permanent is True


def test_move_sector_out_of_closed_crag_reopens_sector(client, moderator_token):
    sector = Sector.find_by_slug("pampelmousse")
    target_crag = Crag.query.filter(Crag.id != sector.crag_id).first()
    _close_permanently(crag_id=sector.crag_id)
    assert Sector.find_by_slug("pampelmousse").closed is True
    assert target_crag.closed is False

    rv = client.put(f"/api/sectors/{sector.slug}/move", token=moderator_token, json={"cragId": str(target_crag.id)})
    assert rv.status_code == 200

    moved = Sector.find_by_slug(sector.slug)
    assert moved.crag_id == target_crag.id
    assert moved.closed is False
    assert [area.closed for area in moved.areas] == [False] * len(moved.areas)


def test_move_topo_image_out_of_closed_area_reopens_connected_lines(client, moderator_token):
    source_area = Area.find_by_slug("shark-attack")
    topo_image = TopoImage.query.filter_by(area_id=source_area.id).first()
    line = Line.query.filter_by(area_id=source_area.id).first()
    target_area = Area.query.filter(Area.id != source_area.id).first()
    _ensure_line_path(line, topo_image)
    _close_permanently(area_id=source_area.id)
    assert Line.find_by_slug(line.slug).closed is True
    assert target_area.closed is False

    rv = client.put(
        f"/api/topo-images/{topo_image.id}/move", token=moderator_token, json={"areaId": str(target_area.id)}
    )
    assert rv.status_code == 200

    moved_line = Line.find_by_slug(line.slug)
    assert moved_line.area_id == target_area.id
    assert moved_line.closed is False


def test_move_line_into_closed_area_forces_line_closed(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    assert line.closed is False
    target_area = Area.query.filter(Area.id != line.area_id).first()
    assert target_area is not None

    _close_permanently(area_id=target_area.id)

    rv = client.put(
        f"/api/lines/{line.slug}/move",
        token=moderator_token,
        json={"areaId": str(target_area.id)},
    )
    assert rv.status_code == 200

    moved = Line.find_by_slug(line.slug)
    assert moved.area_id == target_area.id
    assert moved.closed is True


def test_move_area_into_closed_sector_forces_area_closed(client, moderator_token):
    area = Area.find_by_slug("shark-attack")
    assert area.closed is False
    target_sector = Sector.query.filter(Sector.id != area.sector_id).first()
    assert target_sector is not None

    _close_permanently(sector_id=target_sector.id)

    rv = client.put(
        f"/api/areas/{area.slug}/move",
        token=moderator_token,
        json={"sectorId": str(target_sector.id)},
    )
    assert rv.status_code == 200

    moved = Area.find_by_slug(area.slug)
    assert moved.sector_id == target_sector.id
    assert moved.closed is True


def test_move_sector_into_closed_crag_forces_sector_closed(client, moderator_token):
    sector = Sector.find_by_slug("pampelmousse")
    assert sector.closed is False
    target_crag = Crag.query.filter(Crag.id != sector.crag_id).first()
    assert target_crag is not None

    _close_permanently(crag_id=target_crag.id)

    rv = client.put(
        f"/api/sectors/{sector.slug}/move",
        token=moderator_token,
        json={"cragId": str(target_crag.id)},
    )
    assert rv.status_code == 200

    moved = Sector.find_by_slug(sector.slug)
    assert moved.crag_id == target_crag.id
    assert moved.closed is True


def test_move_topo_image_into_closed_area_forces_connected_lines_closed(client, moderator_token):
    source_area = Area.find_by_slug("shark-attack")
    assert source_area.closed is False
    topo_image = TopoImage.query.filter_by(area_id=source_area.id).first()
    assert topo_image is not None

    line = Line.query.filter_by(area_id=source_area.id).first()
    assert line is not None
    assert line.closed is False

    target_area = Area.query.filter(Area.id != source_area.id).first()
    assert target_area is not None

    _close_permanently(area_id=target_area.id)

    if LinePath.query.filter_by(line_id=line.id, topo_image_id=topo_image.id).count() == 0:
        LinePath.query.filter_by(line_id=line.id).delete(synchronize_session=False)
        db.session.add(
            LinePath(
                line_id=line.id,
                topo_image_id=topo_image.id,
                created_by_id=topo_image.created_by_id,
                order_index=0,
                order_index_for_line=0,
                path=[1.0, 1.0, 2.0, 2.0],
            )
        )
        db.session.commit()

    rv = client.put(
        f"/api/topo-images/{topo_image.id}/move",
        token=moderator_token,
        json={"areaId": str(target_area.id)},
    )
    assert rv.status_code == 200

    moved_line = Line.find_by_slug(line.slug)
    assert moved_line.area_id == target_area.id
    assert moved_line.closed is True


def test_line_inherits_reasons_and_permanent_flag_from_its_own_area(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    area = Area.find_by_id(line.area_id)
    area_data = {
        "name": area.name,
        "description": None,
        "shortDescription": None,
        "mapMarkers": [],
        "portraitImage": None,
        "secret": False,
        "condicasterCragId": None,
        "closureSchedules": [{"scheduleType": "PERMANENT", "reason": "Birds"}],
    }

    rv = client.put(f"/api/areas/{area.slug}", token=moderator_token, json=area_data)
    assert rv.status_code == 200
    assert rv.json["closed"] is True
    assert rv.json["closureIsPermanent"] is True
    assert rv.json["closedReasons"] == [{"reason": "Birds"}]

    for url in ("/api/lines/the-vessel", "/api/lines/the-vessel/closure-state"):
        rv = client.get(url)
        assert rv.status_code == 200
        assert rv.json["closed"] is True
        assert rv.json["closureIsPermanent"] is True
        assert rv.json["closedReasons"] == [{"reason": "Birds"}]


def test_multiple_active_closure_schedules_return_all_reasons(client, moderator_token, any_file):
    # The fixed closure must be active whenever the test runs.
    today = datetime.now(timezone.utc).date()
    start_date = (today - timedelta(days=30)).isoformat()
    end_date = (today + timedelta(days=30)).isoformat()
    crag_data = {
        "name": "brione",
        "description": "Fodere et scandere. 2",
        "shortDescription": "Fodere et scandere 3.",
        "rules": "Parking only on Saturday and Sunday 2.",
        "rulesTitle": None,
        "portraitImage": str(any_file.id),
        "mapMarkers": [
            {
                "lat": 12.13,
                "lng": 42.42,
                "type": MapMarkerType.CRAG.value,
                "description": None,
                "name": None,
            }
        ],
        "secret": False,
        "condicasterCragId": None,
        "closureSchedules": [
            {
                "scheduleType": "PERMANENT",
                "reason": "Aggressive gamekeeper",
            },
            {
                "scheduleType": "FIXED",
                "startDate": start_date,
                "endDate": end_date,
                "reason": "Access path washed away (again)",
            },
        ],
    }

    rv = client.put("/api/crags/brione", token=moderator_token, json=crag_data)
    assert rv.status_code == 200
    res = rv.json
    assert res["closed"] is True
    assert res["closureIsPermanent"] is True
    assert res["closedReasons"] == [
        {"reason": "Aggressive gamekeeper"},
        {
            "reason": "Access path washed away (again)",
            "startDate": start_date,
            "endDate": end_date,
        },
    ]


@pytest.mark.parametrize(
    "today,expected_closed",
    [
        (date(2027, 2, 28), False),
        (date(2027, 3, 1), True),
        (date(2028, 2, 29), True),
    ],
)
def test_annual_schedule_on_feb_29_can_be_saved_and_read_in_any_year(
    client, moderator_token, monkeypatch, today, expected_closed
):
    monkeypatch.setattr("util.scheduled_closure.instance_local_date", lambda: today)
    area_data = {
        "name": "Shark Attack",
        "description": None,
        "shortDescription": None,
        "mapMarkers": [],
        "portraitImage": None,
        "secret": False,
        "condicasterCragId": None,
        "closureSchedules": [
            {
                "scheduleType": "ANNUAL",
                "reason": "Nesting season",
                "startMonth": 2,
                "startDay": 29,
                "endMonth": 6,
                "endDay": 30,
            }
        ],
    }

    rv = client.put("/api/areas/shark-attack", token=moderator_token, json=area_data)
    assert rv.status_code == 200
    assert rv.json["closed"] is expected_closed

    rv = client.get("/api/areas/shark-attack")
    assert rv.status_code == 200
    assert rv.json["closed"] is expected_closed

    apply_materialized_closures(today)
    assert Area.find_by_slug("shark-attack").closed is expected_closed
