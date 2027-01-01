import datetime

from extensions import db
from models.ascent import Ascent
from models.crag import Crag
from models.enums.map_marker_type_enum import MapMarkerType
from models.line import Line
from models.user import User


def test_successful_create_crag(client, moderator_token, any_file):
    crag_data = {
        "name": "Glees",
        "description": "Fodere et scandere.",
        "shortDescription": "Fodere et scandere 2.",
        "rules": "Parking only on Saturday and Sunday.",
        "rulesTitle": "Important rules",
        "portraitImage": str(any_file.id),
        "mapMarkers": [
            {
                "lat": 12.13,
                "lng": 42.42,
                "type": MapMarkerType.CRAG.value,
                "name": None,
                "description": None,
            }
        ],
        "secret": False,
        "condicasterCragId": 1000044430,
        "condicasterCragName": "Magic Wood",
        "closureSchedules": [],
    }

    rv = client.post("/api/crags", token=moderator_token, json=crag_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["name"] == "Glees"
    assert res["slug"] == "glees"
    assert res["description"] == "Fodere et scandere."
    assert res["shortDescription"] == "Fodere et scandere 2."
    assert res["rules"] == "Parking only on Saturday and Sunday."
    assert res["rulesTitle"] == "Important rules"
    assert res["rulesUpdatedAt"] is not None
    assert res["mapMarkers"][0]["lat"] == 12.13
    assert res["mapMarkers"][0]["lng"] == 42.42
    assert res["portraitImage"]["id"] == str(any_file.id)
    assert res["id"] is not None
    assert res["lineCount"] == 0
    assert res["ascentCount"] == 0
    assert res["secret"] is False
    assert res["closed"] is False
    assert res["closureIsPermanent"] is False
    assert res["closedReasons"] == []
    assert res["condicasterCragId"] == 1000044430
    assert res["condicasterCragName"] == "Magic Wood"


def test_create_crag_invalid_condicaster_crag_id(client, moderator_token):
    crag_data = {
        "name": "Glees",
        "description": "Fodere et scandere.",
        "shortDescription": "Fodere et scandere 2.",
        "rules": "Parking only on Saturday and Sunday.",
        "rulesTitle": None,
        "portraitImage": None,
        "mapMarkers": [],
        "secret": False,
        "condicasterCragId": -1,
        "closureSchedules": [],
    }

    rv = client.post("/api/crags", token=moderator_token, json=crag_data)
    assert rv.status_code == 400


def test_successful_get_crags(client):
    crags = Crag.query.order_by(Crag.order_index).all()

    rv = client.get("/api/crags")
    assert rv.status_code == 200
    res = rv.json
    assert len(res) == len(crags)
    for r, crag in zip(res, crags):
        assert r["id"] == str(crag.id)
        assert r["slug"] == crag.slug
        assert r["name"] == crag.name
        assert r["orderIndex"] == crag.order_index
        assert r["secret"] == crag.secret
        assert r["shortDescription"] == crag.short_description
        assert r["portraitImage"] is None or r["portraitImage"]["id"] == crag.portrait_image_id
        assert r["closed"] == crag.closed
        assert "closedReasons" not in r
        assert "closureSchedules" not in r
        assert "upcomingClosureWarnings" not in r
        assert r["lineCount"] == crag.line_count
        assert r["ascentCount"] == crag.ascent_count


def test_successful_get_crag(client):
    crag = Crag.find_by_slug("brione")

    rv = client.get("/api/crags/brione")
    assert rv.status_code == 200
    res = rv.json
    assert res["id"] == str(crag.id)
    assert res["name"] == crag.name
    assert res["slug"] == crag.slug
    assert res["orderIndex"] == crag.order_index
    assert res["portraitImage"] is crag.portrait_image_id or res["portraitImage"]["id"] == crag.portrait_image_id
    assert res["description"] == crag.description
    assert res["shortDescription"] == crag.short_description
    assert res["rules"] == crag.rules
    assert res["rulesTitle"] == crag.rules_title
    assert res["rulesUpdatedAt"] == crag.rules_updated_at
    assert len(res["mapMarkers"]) == len(crag.map_markers)
    assert res["secret"] == crag.secret
    assert res["closed"] == crag.closed
    assert res["closedReasons"] == []
    assert "upcomingClosureWarnings" in res
    assert res["condicasterCragId"] == crag.condicaster_crag_id


def test_get_deleted_crag(client):
    rv = client.get("/api/crags/hohenfels")
    assert rv.status_code == 404
    res = rv.json
    assert res["message"] == "ENTITY_NOT_FOUND"


def test_successful_delete_crag(client, moderator_token):
    rv = client.delete("/api/crags/brione", token=moderator_token)
    assert rv.status_code == 204


def test_successful_edit_crag(client, moderator_token, any_file):
    crag_data = {
        "name": "Glees 2",
        "description": "Fodere et scandere. 2",
        "shortDescription": "Fodere et scandere 3.",
        "rules": "Parking only on Saturday and Sunday 2.",
        "rulesTitle": "Important rules",
        "portraitImage": str(any_file.id),
        "mapMarkers": [
            {
                "lat": 42.1,
                "lng": 42.2,
                "type": MapMarkerType.CRAG.value,
                "name": None,
                "description": None,
            }
        ],
        "secret": False,
        "condicasterCragId": 1000031051,
        "closureSchedules": [],
    }

    rv = client.put("/api/crags/brione", token=moderator_token, json=crag_data)
    assert rv.status_code == 200
    res = rv.json
    assert res["name"] == "Glees 2"
    assert res["slug"] == "glees-2"
    assert res["description"] == "Fodere et scandere. 2"
    assert res["shortDescription"] == "Fodere et scandere 3."
    assert res["rules"] == "Parking only on Saturday and Sunday 2."
    assert res["rulesTitle"] == "Important rules"
    assert res["rulesUpdatedAt"] is not None
    assert res["mapMarkers"][0]["lat"] == 42.1
    assert res["mapMarkers"][0]["lng"] == 42.2
    assert res["orderIndex"] == 0
    assert res["ascentCount"] == 1
    assert res["secret"] is False
    assert res["id"] is not None
    assert res["closed"] is False
    assert res["closureIsPermanent"] is False
    assert res["closedReasons"] == []
    assert res["condicasterCragId"] == 1000031051


def test_successful_order_crags(client, moderator_token):
    crags = Crag.query.order_by(Crag.order_index).all()

    rv = client.get("/api/crags")
    assert rv.status_code == 200
    res = rv.json
    assert res[0]["id"] == str(crags[0].id)
    assert res[0]["orderIndex"] == 0
    assert res[1]["id"] == str(crags[1].id)
    assert res[1]["orderIndex"] == 1

    new_order = {
        str(crags[0].id): 1,
        str(crags[1].id): 0,
    }
    rv = client.put("/api/crags/update-order", token=moderator_token, json=new_order)
    assert rv.status_code == 200

    rv = client.get("/api/crags")
    assert rv.status_code == 200
    res = rv.json
    assert res[0]["id"] == str(crags[1].id)
    assert res[0]["orderIndex"] == 0
    assert res[1]["id"] == str(crags[0].id)
    assert res[1]["orderIndex"] == 1


def test_order_crags_wrong_number_of_items(client, moderator_token):
    crags = Crag.query.order_by(Crag.order_index).all()

    new_order = {
        str(crags[0].id): 1,
        str(crags[1].id): 0,
        str(crags[1].id): 2,
    }
    rv = client.put("/api/crags/update-order", token=moderator_token, json=new_order)
    assert rv.status_code == 400


def test_order_crags_bad_indexes(client, moderator_token):
    crags = Crag.query.order_by(Crag.order_index).all()

    new_order = {
        str(crags[0].id): 2,
        str(crags[1].id): 0,
    }
    rv = client.put("/api/crags/update-order", token=moderator_token, json=new_order)
    assert rv.status_code == 400


def test_successful_get_crag_grades(client):
    rv = client.get("/api/crags/brione/grades")
    assert rv.status_code == 200
    res = rv.json
    assert res["BOULDER"]["FB"] == {"20": 1, "22": 1}


def test_crag_season(client):
    rv = client.get("/api/crags/brione/season")
    assert rv.status_code == 200
    res = rv.json
    assert len(res) == 12
    for month, percentage in res.items():
        assert 0 <= percentage <= 1
        assert month in map(str, range(1, 13))
    # All percentages have to add up to 1
    assert sum(res.values()) == 1


def test_crag_season_rejects_secret_crag(client, user_token, member_token):
    crag = Crag.find_by_slug("brione")
    crag.secret = True
    db.session.commit()

    assert client.get("/api/crags/brione/season").status_code == 404
    assert client.get("/api/crags/brione/season", token=user_token).status_code == 404

    rv = client.get("/api/crags/brione/season", token=member_token)
    assert rv.status_code == 200
    assert sum(rv.json.values()) == 1


def test_crag_season_excludes_secret_line_ascents(client, member_token):
    line = Line.find_by_slug("super-spreader")
    line.secret = True
    member = User.find_by_email("member@localcrag.invalid.org")
    vessel = Line.find_by_slug("the-vessel")
    ascent = Ascent()
    ascent.rating = 3
    ascent.grade_value = 20
    ascent.date = datetime.date(2024, 1, 10)
    ascent.ascent_date = datetime.date(2024, 1, 10)
    ascent.created_by_id = member.id
    ascent.line_id = vessel.id
    db.session.add(ascent)
    db.session.commit()

    rv = client.get("/api/crags/brione/season")
    assert rv.status_code == 200
    assert rv.json["1"] == 1
    assert rv.json["4"] == 0

    rv = client.get("/api/crags/brione/season", token=member_token)
    assert rv.status_code == 200
    assert rv.json["1"] == 0.5
    assert rv.json["4"] == 0.5


def test_find_crags_by_name_requires_moderator(client, member_token):
    rv = client.get("/api/crags/find-by-name?name=Brione", token=member_token)
    assert rv.status_code == 401


def test_find_crags_by_name(client, moderator_token):
    rv = client.get("/api/crags/find-by-name?name=brione", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert len(res) == 1
    assert res[0]["name"] == "Brione"
    assert res[0]["slug"] == "brione"
    assert "id" in res[0]

    rv = client.get("/api/crags/find-by-name?name=does-not-exist", token=moderator_token)
    assert rv.status_code == 200
    assert rv.json == []


def test_find_crags_by_name_excludes_id(client, moderator_token):
    crag = Crag.find_by_slug("brione")
    rv = client.get(
        f"/api/crags/find-by-name?name=brione&excludeId={crag.id}",
        token=moderator_token,
    )
    assert rv.status_code == 200
    assert rv.json == []


def test_find_crags_by_name_empty_returns_empty_list(client, moderator_token):
    rv = client.get("/api/crags/find-by-name?name=", token=moderator_token)
    assert rv.status_code == 200
    assert rv.json == []

    rv = client.get("/api/crags/find-by-name", token=moderator_token)
    assert rv.status_code == 200
    assert rv.json == []


def test_get_crags_includes_the_grade_distribution_of_every_crag(client):
    rv = client.get("/api/crags")
    assert rv.status_code == 200
    assert len(rv.json) > 0
    non_empty = 0
    for crag in rv.json:
        single = client.get(f"/api/crags/{crag['slug']}/grades")
        assert single.status_code == 200
        assert crag["gradeDistribution"] == single.json
        non_empty += 1 if single.json["BOULDER"] else 0
    assert non_empty > 0
