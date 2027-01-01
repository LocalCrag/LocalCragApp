import datetime

import pytz

from extensions import db
from models.area import Area
from models.ascent import Ascent
from models.enums.line_type_enum import LineTypeEnum
from models.enums.publication_status_enum import PublicationStatusEnum
from models.enums.starting_position_enum import StartingPositionEnum
from models.file import File
from models.history_item import HistoryItem
from models.line import Line
from models.line_path import LinePath
from models.scale import Scale
from models.topo_image import TopoImage
from models.user import User
from util.propagating_boolean_attrs import (
    update_area_propagating_boolean_attr,
    update_line_propagating_boolean_attr,
)


def _boulder_line_payload(name, author_grade, assumed_min=None, assumed_max=None):
    return {
        "name": name,
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": author_grade,
        "assumedGradeMin": assumed_min,
        "assumedGradeMax": assumed_max,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 5,
        "faYear": None,
        "faDate": None,
        "faName": None,
        "startingPosition": "STAND",
        "eliminate": False,
        "traverse": False,
        "highball": False,
        "morpho": False,
        "variant": False,
        "lowball": False,
        "noTopout": False,
        "badDropzone": False,
        "childFriendly": False,
        "roof": False,
        "slab": False,
        "vertical": False,
        "overhang": False,
        "athletic": False,
        "technical": False,
        "endurance": False,
        "cruxy": False,
        "dyno": False,
        "jugs": False,
        "sloper": False,
        "crimps": False,
        "pockets": False,
        "pinches": False,
        "undercling": False,
        "crack": False,
        "dihedral": False,
        "compression": False,
        "arete": False,
        "mantle": False,
        "secret": False,
        "closureSchedules": [],
    }


def test_successful_move_line_to_different_area(client, moderator_token):
    """A line can be re-parented to another area."""
    line: Line = Line.find_by_slug("super-spreader")
    original_area_id = str(line.area_id)

    target_area_obj = Area.query.filter(Area.id != line.area_id).first()
    assert target_area_obj is not None

    rv = client.put(
        f"/api/lines/{line.slug}/move",
        token=moderator_token,
        json={"areaId": str(target_area_obj.id)},
    )
    assert rv.status_code == 200
    res = rv.json
    assert res["slug"] == line.slug

    moved_line = Line.find_by_slug(line.slug)
    assert str(moved_line.area_id) != original_area_id


def test_move_line_deletes_all_line_paths(client, moderator_token):
    line: Line = Line.find_by_slug("super-spreader")

    # Ensure two topo images exist in the source area.
    topo_images = TopoImage.query.filter_by(area_id=line.area_id).order_by(TopoImage.order_index.asc()).all()
    assert len(topo_images) > 0
    topo_image_1 = topo_images[0]
    if len(topo_images) > 1:
        topo_image_2 = topo_images[1]
    else:
        other_file = File.query.filter(File.id != topo_image_1.file_id).first()
        assert other_file is not None
        topo_image_2 = TopoImage(
            area_id=line.area_id,
            file_id=other_file.id,
            created_by_id=topo_image_1.created_by_id,
            order_index=topo_image_1.order_index + 1,
            title=None,
            description=None,
        )

        db.session.add(topo_image_2)
        db.session.commit()

    # Create two line paths for this line
    LinePath.query.filter_by(line_id=line.id).delete(synchronize_session=False)

    lp1 = LinePath(
        topo_image_id=topo_image_1.id,
        line_id=line.id,
        created_by_id=topo_image_1.created_by_id,
        order_index=0,
        order_index_for_line=0,
        path=[1.0, 1.0, 2.0, 2.0],
    )
    lp2 = LinePath(
        topo_image_id=topo_image_2.id,
        line_id=line.id,
        created_by_id=topo_image_2.created_by_id,
        order_index=0,
        order_index_for_line=1,
        path=[3.0, 3.0, 4.0, 4.0],
    )
    db.session.add(lp1)
    db.session.add(lp2)
    db.session.commit()

    assert LinePath.query.filter_by(line_id=line.id).count() == 2

    target_area_obj = Area.query.filter(Area.id != line.area_id).first()
    assert target_area_obj is not None

    rv = client.put(
        f"/api/lines/{line.slug}/move",
        token=moderator_token,
        json={"areaId": str(target_area_obj.id)},
    )
    assert rv.status_code == 200

    assert LinePath.query.filter_by(line_id=line.id).count() == 0


def test_successful_create_line(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "color": "#334433",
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
        "variant": True,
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
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["name"] == "Es"
    assert res["slug"] == "es"
    assert res["description"] == "Super Boulder"
    assert res["videos"][0]["url"] == "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
    assert res["color"] == "#334433"
    assert res["authorGradeValue"] == 19
    assert "userGradeValue" in res
    assert res["gradeScale"] == "FB"
    assert res["type"] == "BOULDER"
    assert res["authorRating"] == 5
    assert "userRating" in res
    assert res["ascentCount"] == 0
    assert res["commentCount"] == 0
    assert res["faYear"] == 2016
    assert res["faDate"] is None
    assert res["faName"] == "Dave Graham"
    assert res["faUsers"] == []
    assert res["bolter"] is None
    assert res["boltDate"] is None
    assert res["startingPosition"] == "FRENCH"
    assert res["drying"] is None
    assert res["eliminate"] is True
    assert res["traverse"] is True
    assert res["highball"] is True
    assert res["lowball"] is True
    assert res["morpho"] is True
    assert res["variant"] is True
    assert res["noTopout"] is True
    assert res["badDropzone"] is True
    assert res["childFriendly"] is True
    assert res["roof"] is True
    assert res["slab"] is True
    assert res["vertical"] is True
    assert res["overhang"] is True
    assert res["athletic"] is True
    assert res["technical"] is True
    assert res["endurance"] is True
    assert res["cruxy"] is True
    assert res["dyno"] is True
    assert res["jugs"] is True
    assert res["sloper"] is True
    assert res["crimps"] is True
    assert res["pockets"] is True
    assert res["pinches"] is True
    assert res["undercling"] is True
    assert res["crack"] is True
    assert res["dihedral"] is True
    assert res["compression"] is True
    assert res["arete"] is True
    assert res["mantle"] is True
    assert res["secret"] is False
    assert res["id"] is not None
    assert len(res["linePaths"]) == 0
    assert res["closed"] is False
    assert res["closedReasons"] == []


def test_successful_create_and_edit_sport_line_with_bolter(client, moderator_token):
    line_data = {
        "name": "Bolted Beauty",
        "description": "Sport route",
        "videos": None,
        "color": None,
        "authorGradeValue": 17,
        "gradeScale": "UIAA",
        "type": "SPORT",
        "authorRating": 4,
        "faYear": 2018,
        "faDate": None,
        "faName": "First Climber",
        "bolter": "Kurt Albert",
        "boltDate": "2017-05-20",
        "startingPosition": "STAND",
        "eliminate": False,
        "traverse": False,
        "highball": False,
        "morpho": False,
        "variant": False,
        "lowball": False,
        "noTopout": False,
        "badDropzone": False,
        "childFriendly": False,
        "roof": False,
        "slab": False,
        "vertical": True,
        "overhang": False,
        "athletic": False,
        "technical": False,
        "endurance": False,
        "cruxy": False,
        "dyno": False,
        "jugs": False,
        "sloper": False,
        "crimps": False,
        "pockets": False,
        "pinches": False,
        "undercling": False,
        "crack": False,
        "dihedral": False,
        "compression": False,
        "arete": False,
        "mantle": False,
        "secret": False,
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["type"] == "SPORT"
    assert res["bolter"] == "Kurt Albert"
    assert res["boltDate"] == "2017-05-20"

    line_data["bolter"] = "Kurt Albert & friends"
    line_data["boltDate"] = "2017-06-01"
    line_data["type"] = "BOULDER"
    line_data["gradeScale"] = "FB"
    line_data["authorGradeValue"] = 19

    rv = client.put(f"/api/lines/{res['slug']}", token=moderator_token, json=line_data)
    assert rv.status_code == 200
    res = rv.json
    assert res["type"] == "BOULDER"
    assert res["bolter"] is None
    assert res["boltDate"] is None


def test_successful_create_line_with_project_status(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": -1,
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
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["name"] == "Es"
    assert res["slug"] == "es"
    assert res["description"] == "Super Boulder"
    assert res["videos"][0]["url"] == "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
    assert res["videos"][0]["title"] == "Video"
    assert res["authorGradeValue"] == -1
    assert res["assumedGradeMin"] is None
    assert res["assumedGradeMax"] is None
    assert res["gradeScale"] == "FB"
    assert res["type"] == "BOULDER"
    assert res["authorRating"] == 5
    assert res["ascentCount"] == 0
    assert res["commentCount"] == 0
    assert res["faYear"] is None  # Should be set to None automatically for projects!
    assert res["faName"] is None  # Should be set to None automatically for projects!
    assert res["projectOwner"] is None
    assert res["projectClosedSince"] is None
    assert res["startingPosition"] == "FRENCH"
    assert res["eliminate"] is True
    assert res["traverse"] is True
    assert res["highball"] is True
    assert res["morpho"] is True
    assert res["lowball"] is True
    assert res["noTopout"] is True
    assert res["badDropzone"] is True
    assert res["childFriendly"] is True
    assert res["roof"] is True
    assert res["slab"] is True
    assert res["vertical"] is True
    assert res["overhang"] is True
    assert res["athletic"] is True
    assert res["technical"] is True
    assert res["endurance"] is True
    assert res["cruxy"] is True
    assert res["dyno"] is True
    assert res["jugs"] is True
    assert res["sloper"] is True
    assert res["crimps"] is True
    assert res["pockets"] is True
    assert res["pinches"] is True
    assert res["undercling"] is True
    assert res["crack"] is True
    assert res["dihedral"] is True
    assert res["compression"] is True
    assert res["arete"] is True
    assert res["mantle"] is True
    assert res["secret"] is False
    assert res["id"] is not None
    assert len(res["linePaths"]) == 0
    assert res["closed"] is False
    assert res["closedReasons"] == []


def test_closed_project_stores_owner_and_closed_since(client, moderator_token):
    line_data = _boulder_line_payload("Quiet Project", -2)
    line_data["projectOwner"] = "  Alex Megos  "
    line_data["projectClosedSince"] = "2020-05-01"

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["authorGradeValue"] == -2
    assert res["projectOwner"] == "Alex Megos"
    assert res["projectOwnerUser"] is None
    assert res["projectClosedSince"] == "2020-05-01"
    assert res["faName"] is None

    line_data["authorGradeValue"] = -1
    updated = client.put(f"/api/lines/{res['slug']}", token=moderator_token, json=line_data)
    assert updated.status_code == 200
    assert updated.json["projectOwner"] is None
    assert updated.json["projectOwnerUser"] is None
    assert updated.json["projectClosedSince"] is None

    line_data["authorGradeValue"] = -2
    line_data["projectOwner"] = "Alex Megos"
    line_data["projectClosedSince"] = "2024-01-15"
    restored = client.put(f"/api/lines/{res['slug']}", token=moderator_token, json=line_data)
    assert restored.status_code == 200
    assert restored.json["projectOwner"] == "Alex Megos"
    assert restored.json["projectClosedSince"] == "2024-01-15"


def test_closed_project_can_belong_to_a_user(client, moderator_token):
    owner = User.find_by_email("moderator@localcrag.invalid.org")
    line_data = _boulder_line_payload("Owned Project", -2)
    line_data["projectOwner"] = "Alex Megos"
    line_data["projectOwnerUserId"] = str(owner.id)
    line_data["projectClosedSince"] = "2021-06-02"

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["projectOwner"] is None
    assert res["projectOwnerUser"]["id"] == str(owner.id)
    assert res["projectOwnerUser"]["slug"] == owner.slug
    assert res["projectOwnerUser"]["firstname"] == owner.firstname
    assert res["projectClosedSince"] == "2021-06-02"

    line_data["authorGradeValue"] = 8
    cleared = client.put(f"/api/lines/{res['slug']}", token=moderator_token, json=line_data)
    assert cleared.status_code == 200
    assert cleared.json["projectOwner"] is None
    assert cleared.json["projectOwnerUser"] is None

    missing = _boulder_line_payload("Missing Owner", -2)
    missing["projectOwnerUserId"] = "00000000-0000-4000-8000-000000000000"
    rejected = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=missing)
    assert rejected.status_code == 400


def test_graded_line_drops_closed_project_claim(client, moderator_token):
    line_data = _boulder_line_payload("Sent Boulder", 12)
    line_data["projectOwner"] = "Alex Megos"
    line_data["projectClosedSince"] = "2020-05-01"

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    assert rv.json["projectOwner"] is None
    assert rv.json["projectClosedSince"] is None


def test_closed_project_rejects_future_closed_since(client, moderator_token):
    line_data = _boulder_line_payload("Future Project", -2)
    line_data["projectOwner"] = "Alex Megos"
    line_data["projectClosedSince"] = "2999-01-01"

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_create_line_invalid_fa_year(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 19,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 5,
        "faYear": 9000,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "FRENCH",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "lowball": True,
        "morpho": True,
        "variant": False,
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
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_create_line_invalid_rating(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 19,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 6,
        "faYear": 2014,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "FRENCH",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "lowball": True,
        "morpho": True,
        "variant": False,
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
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_create_line_invalid_video_url(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "sdfsdfsdf", "title": "Video"}],
        "authorGradeValue": 19,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 5,
        "faYear": 2014,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "FRENCH",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "lowball": True,
        "morpho": True,
        "variant": False,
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
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_create_line_invalid_grade_value(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 42,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 5,
        "faYear": 2000,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "FRENCH",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "lowball": True,
        "morpho": True,
        "variant": False,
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
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_create_line_invalid_grade_scale_for_line_type(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 19,
        "gradeScale": "FB",
        "type": "TRAD",
        "authorRating": 5,
        "faYear": 2000,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "FRENCH",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "lowball": True,
        "morpho": True,
        "variant": False,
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
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_create_line_invalid_grade_scale(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 19,
        "gradeScale": "TRESGDFGD",
        "type": "BOULDER",
        "authorRating": 5,
        "faYear": 2000,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "FRENCH",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "lowball": True,
        "morpho": True,
        "variant": False,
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
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_create_line_invalid_line_type(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 19,
        "gradeScale": "FB",
        "type": "WEIRD",
        "authorRating": 5,
        "faYear": 2000,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "FRENCH",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "lowball": True,
        "morpho": True,
        "variant": False,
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
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_create_line_invalid_line_starting_position(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 19,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 5,
        "faYear": 2000,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "PRE_CLIPPED",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "lowball": True,
        "morpho": True,
        "variant": False,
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
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_create_line_invalid_video_payload(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [
            {
                "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            }
        ],
        "authorGradeValue": 19,
        "gradeScale": "FB",
        "type": "WEIRD",
        "authorRating": 5,
        "faYear": 2000,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "SIT",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "lowball": True,
        "morpho": True,
        "variant": False,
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
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_create_line_invalid_color(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "color": "#0x3120",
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
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_successful_get_lines(client):
    lines = Line.query.all()

    rv = client.get("/api/lines")
    assert rv.status_code == 200
    res = rv.json["items"]
    assert len(res) == len(lines)
    for r, line in zip(sorted(res, key=lambda r: r["id"]), sorted(lines, key=lambda l: str(l.id))):  # noqa: E741
        assert r["id"] == str(line.id)
        assert r["slug"] == line.slug
        assert r["name"] == line.name
        assert r["ascentCount"] == line.ascent_count
        assert r["commentCount"] == line.comment_count
        assert r["secret"] == line.secret
        assert r["color"] == line.color
        assert len(r["linePaths"]) == len(line.line_paths)
        assert r["closed"] == line.closed
        assert "closedReasons" not in r
        assert "closureSchedules" not in r
        assert r["area"]["id"] == str(line.area.id)
        assert r["area"]["slug"] == line.area.slug
        assert r["area"]["name"] == line.area.name
        assert r["sector"]["id"] == str(line.area.sector.id)
        assert r["sector"]["slug"] == line.area.sector.slug
        assert r["sector"]["name"] == line.area.sector.name
        assert r["crag"]["id"] == str(line.area.sector.crag.id)
        assert r["crag"]["slug"] == line.area.sector.crag.slug
        assert r["crag"]["name"] == line.area.sector.crag.name


def test_successful_get_lines_order_by_ascent_count_ascending(client):
    rv = client.get("/api/lines?order_by=ascent_count&order_direction=asc")
    assert rv.status_code == 200
    res = rv.json["items"]
    assert [line["slug"] for line in res] == ["the-vessel", "super-spreader"]


def test_successful_get_lines_order_by_ascent_count_descending(client):
    rv = client.get("/api/lines?order_by=ascent_count&order_direction=desc")
    assert rv.status_code == 200
    res = rv.json["items"]
    assert [line["slug"] for line in res] == ["super-spreader", "the-vessel"]


def test_successful_get_lines_order_by_name_ascending_regression(client):
    rv = client.get("/api/lines?order_by=name&order_direction=asc")
    assert rv.status_code == 200
    res = rv.json["items"]
    assert [line["slug"] for line in res] == ["super-spreader", "the-vessel"]


def test_successful_get_lines_order_by_time_created_ascending(client):
    stairs = Line.find_by_slug("the-vessel")
    super_spreader = Line.find_by_slug("super-spreader")
    stairs.time_created = datetime.datetime(2020, 1, 1, tzinfo=pytz.utc)
    super_spreader.time_created = datetime.datetime(2021, 1, 1, tzinfo=pytz.utc)
    db.session.commit()

    rv = client.get("/api/lines?order_by=time_created&order_direction=asc")
    assert rv.status_code == 200
    res = rv.json["items"]
    assert [line["slug"] for line in res] == ["the-vessel", "super-spreader"]


def test_successful_get_lines_order_by_time_created_descending(client):
    stairs = Line.find_by_slug("the-vessel")
    super_spreader = Line.find_by_slug("super-spreader")
    stairs.time_created = datetime.datetime(2020, 1, 1, tzinfo=pytz.utc)
    super_spreader.time_created = datetime.datetime(2021, 1, 1, tzinfo=pytz.utc)
    db.session.commit()

    rv = client.get("/api/lines?order_by=time_created&order_direction=desc")
    assert rv.status_code == 200
    res = rv.json["items"]
    assert [line["slug"] for line in res] == ["super-spreader", "the-vessel"]


def test_successful_get_lines_order_by_topo_position_ascending(client):
    rv = client.get("/api/lines?order_by=topo_position&order_direction=asc")
    assert rv.status_code == 200
    res = rv.json["items"]
    assert [line["slug"] for line in res] == ["the-vessel", "super-spreader"]


def test_successful_get_lines_order_by_topo_position_descending(client):
    rv = client.get("/api/lines?order_by=topo_position&order_direction=desc")
    assert rv.status_code == 200
    res = rv.json["items"]
    assert [line["slug"] for line in res] == ["super-spreader", "the-vessel"]


def test_get_lines_order_by_topo_position_respects_area_order_within_sector(client):
    """Topo image order_index is per-area; sector/crag lists must sort by area order first."""
    first_area = Area.find_by_slug("shark-attack")
    second_area = Area.find_by_slug("another-area")
    template_topo = TopoImage.query.filter_by(area_id=first_area.id).first()
    admin_id = template_topo.created_by_id

    second_area_topo = TopoImage(
        area_id=second_area.id,
        file_id=template_topo.file_id,
        created_by_id=admin_id,
        order_index=0,
        title=None,
        description=None,
    )
    db.session.add(second_area_topo)
    db.session.flush()

    second_area_line = Line()
    second_area_line.name = "Second Area Topo First"
    second_area_line.area_id = second_area.id
    second_area_line.grade_scale = "FB"
    second_area_line.author_grade_value = 10
    second_area_line.user_grade_value = 10
    second_area_line.type = LineTypeEnum.BOULDER
    second_area_line.starting_position = StartingPositionEnum.SIT
    db.session.add(second_area_line)
    db.session.flush()

    db.session.add(
        LinePath(
            topo_image_id=second_area_topo.id,
            line_id=second_area_line.id,
            created_by_id=admin_id,
            order_index=0,
            order_index_for_line=0,
            path=[1.0, 1.0, 2.0, 2.0],
        )
    )
    db.session.commit()

    rv = client.get("/api/lines?sector_slug=pampelmousse&order_by=topo_position&order_direction=asc")
    assert rv.status_code == 200
    assert [line["slug"] for line in rv.json["items"]] == [
        second_area_line.slug,
        "the-vessel",
        "super-spreader",
    ]

    rv = client.get("/api/lines?crag_slug=brione&order_by=topo_position&order_direction=asc")
    assert rv.status_code == 200
    assert [line["slug"] for line in rv.json["items"]] == [
        second_area_line.slug,
        "the-vessel",
        "super-spreader",
    ]

    rv = client.get("/api/lines?sector_slug=pampelmousse&order_by=topo_position&order_direction=desc")
    assert rv.status_code == 200
    assert [line["slug"] for line in rv.json["items"]] == [
        "super-spreader",
        "the-vessel",
        second_area_line.slug,
    ]


def test_get_lines_order_by_topo_position_lines_without_paths_last(client):
    template = Line.find_by_slug("super-spreader")
    line_without_paths = Line()
    line_without_paths.name = "No Topo Line"
    line_without_paths.area_id = template.area_id
    line_without_paths.grade_scale = "FB"
    line_without_paths.author_grade_value = 10
    line_without_paths.user_grade_value = 10
    line_without_paths.type = LineTypeEnum.BOULDER
    line_without_paths.starting_position = StartingPositionEnum.SIT
    db.session.add(line_without_paths)
    db.session.commit()

    rv = client.get("/api/lines?order_by=topo_position&order_direction=asc")
    assert rv.status_code == 200
    assert [line["slug"] for line in rv.json["items"]][-1] == line_without_paths.slug

    rv = client.get("/api/lines?order_by=topo_position&order_direction=desc")
    assert rv.status_code == 200
    assert [line["slug"] for line in rv.json["items"]][-1] == line_without_paths.slug

    db.session.delete(line_without_paths)
    db.session.commit()


def test_successful_get_line(client):
    rv = client.get("/api/lines/super-spreader")
    assert rv.status_code == 200
    res = rv.json
    assert res["name"] == "Super-Spreader"
    assert res["slug"] == "super-spreader"
    assert res["description"] == "<p>Awesome fridge boulder!</p>"
    assert res["videos"][0]["url"] == "https://www.youtube.com/watch?v=8A_9oHuTkQA"
    assert res["color"] is None
    assert res["authorGradeValue"] == 22
    assert "userGradeValue" in res
    assert res["gradeScale"] == "FB"
    assert res["type"] == "BOULDER"
    assert res["authorRating"] == 5
    assert res["ascentCount"] == 1
    assert res["gradeVotes"]["gradeScale"] == "FB"
    assert res["gradeVotes"]["lineType"] == "BOULDER"
    assert res["gradeVotes"]["authorGradeValue"] == 22
    assert res["gradeVotes"]["userGradeValue"] == 22
    assert res["gradeVotes"]["votes"] == {"22": 1}
    assert res["ratingDistribution"]["count"] == 1
    assert res["ratingDistribution"]["average"] == 3
    assert res["ratingDistribution"]["distribution"]["3"] == 1
    assert res["ratingDistribution"]["distribution"]["5"] == 0
    assert res["faYear"] == 2024
    assert res["faDate"] is None
    assert res["faName"] == "Felix Engelmann"
    assert len(res["faUsers"]) == 1
    assert res["faUsers"][0]["firstname"] == "admin"
    assert res["faUsers"][0]["lastname"] == "admin"
    assert res["faUsers"][0]["slug"] == "admin-admin"
    assert res["faUsers"][0]["id"] is not None
    assert res["faUsers"][0]["date"] == "2024-04-16"
    assert res["faUsers"][0]["year"] is None
    assert res["startingPosition"] == "SIT"
    assert res["eliminate"] is False
    assert res["traverse"] is False
    assert res["highball"] is False
    assert res["lowball"] is False
    assert res["morpho"] is False
    assert res["variant"] is False
    assert res["noTopout"] is True
    assert res["badDropzone"] is False
    assert res["childFriendly"] is False
    assert res["roof"] is False
    assert res["slab"] is False
    assert res["vertical"] is False
    assert res["overhang"] is True
    assert res["athletic"] is True
    assert res["technical"] is False
    assert res["endurance"] is False
    assert res["cruxy"] is True
    assert res["dyno"] is False
    assert res["jugs"] is False
    assert res["sloper"] is True
    assert res["crimps"] is False
    assert res["pockets"] is False
    assert res["pinches"] is False
    assert res["undercling"] is False
    assert res["crack"] is False
    assert res["dihedral"] is False
    assert res["compression"] is True
    assert res["arete"] is False
    assert res["mantle"] is False
    assert res["secret"] is False
    assert res["id"] is not None
    assert len(res["linePaths"]) == 2
    assert isinstance(res["linePaths"][0]["topoImage"]["id"], str)
    assert res["linePaths"][0]["orderIndex"] == 0
    assert res["linePaths"][0]["topoImage"]["orderIndex"] == 0
    assert res["closed"] is False
    assert res["closedReasons"] == []


def test_line_get_fa_users_super_spreader():
    line = Line.find_by_slug("super-spreader")
    fa_users = line.get_fa_users()
    assert len(fa_users) == 1
    assert fa_users[0]["user"].firstname == "admin"
    assert fa_users[0]["user"].lastname == "admin"
    assert fa_users[0]["user"].slug == "admin-admin"
    assert fa_users[0]["year"] is None
    assert fa_users[0]["date"] == datetime.date(2024, 4, 16)


def test_line_get_fa_users_empty_when_no_fa_ascents():
    line = Line.find_by_slug("the-vessel")
    assert line.get_fa_users() == []


def test_line_get_fa_users_shared_fa_ordered_by_ascent_date(client):
    """Two FA ascents on the same line are ordered by ascent_date ASC, then lastname/firstname."""
    line = Line.find_by_slug("the-vessel")
    member = User.find_by_email("member@localcrag.invalid.org")
    admin = User.find_by_email("admin@localcrag.invalid.org")

    # Member FA first (earlier date) — should appear first despite lastname "member" > "admin"
    member_ascent = Ascent()
    member_ascent.fa = True
    member_ascent.grade_value = 11
    member_ascent.rating = 2
    member_ascent.date = datetime.date(2020, 1, 1)
    member_ascent.ascent_date = datetime.date(2020, 1, 1)
    member_ascent.created_by_id = member.id
    member_ascent.line_id = line.id
    db.session.add(member_ascent)

    admin_ascent = Ascent()
    admin_ascent.fa = True
    admin_ascent.grade_value = 11
    admin_ascent.rating = 2
    admin_ascent.year = 2021
    admin_ascent.ascent_date = datetime.date(2021, 1, 1)
    admin_ascent.created_by_id = admin.id
    admin_ascent.line_id = line.id
    db.session.add(admin_ascent)
    db.session.commit()

    fa_users = line.get_fa_users()
    assert len(fa_users) == 2
    assert fa_users[0]["user"].slug == "member-member"
    assert fa_users[0]["date"] == datetime.date(2020, 1, 1)
    assert fa_users[0]["year"] is None
    assert fa_users[1]["user"].slug == "admin-admin"
    assert fa_users[1]["year"] == 2021
    assert fa_users[1]["date"] is None

    # API GET also returns ordered faUsers with ascent year/date; faName stays untouched
    rv = client.get("/api/lines/the-vessel")
    assert rv.status_code == 200
    res = rv.json
    assert [u["slug"] for u in res["faUsers"]] == ["member-member", "admin-admin"]
    assert res["faUsers"][0]["date"] == "2020-01-01"
    assert res["faUsers"][0]["year"] is None
    assert res["faUsers"][1]["year"] == 2021
    assert res["faUsers"][1]["date"] is None
    assert res["faName"] is None


def test_get_line_fa_users_does_not_sync_fa_name(client):
    """faName remains the free-text column; faUsers does not overwrite it."""
    line = Line.find_by_slug("super-spreader")
    original_fa_name = line.fa_name

    rv = client.get("/api/lines/super-spreader")
    assert rv.status_code == 200
    assert rv.json["faName"] == original_fa_name
    assert len(rv.json["faUsers"]) == 1
    assert rv.json["faUsers"][0]["date"] == "2024-04-16"
    assert rv.json["faUsers"][0]["year"] is None

    db.session.refresh(line)
    assert line.fa_name == original_fa_name


def test_get_deleted_line(client):
    rv = client.get("/api/lines/line-no-longer-exists")
    assert rv.status_code == 404
    res = rv.json
    assert res["message"] == "ENTITY_NOT_FOUND"


def test_successful_delete_line(client, moderator_token):
    rv = client.delete("/api/lines/super-spreader", token=moderator_token)
    assert rv.status_code == 204


def test_successful_edit_line(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "color": "#123456",
        "authorGradeValue": 19,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 5,
        "faYear": 2016,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "STAND",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "lowball": True,
        "noTopout": True,
        "badDropzone": True,
        "childFriendly": True,
        "roof": True,
        "slab": True,
        "vertical": True,
        "overhang": True,
        "athletic": True,
        "morpho": True,
        "variant": True,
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
        "closureSchedules": [],
    }

    rv = client.put("/api/lines/the-vessel", token=moderator_token, json=line_data)
    assert rv.status_code == 200
    res = rv.json
    assert res["name"] == "Es"
    assert res["slug"] == "es"
    assert res["description"] == "Super Boulder"
    assert res["videos"][0]["url"] == "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
    assert res["color"] == "#123456"
    assert res["authorGradeValue"] == 19
    assert res["gradeScale"] == "FB"
    assert res["type"] == "BOULDER"
    assert res["authorRating"] == 5
    assert res["ascentCount"] == 0
    assert res["faYear"] == 2016
    assert res["faDate"] is None
    assert res["faName"] == "Dave Graham"
    assert res["startingPosition"] == "STAND"
    assert res["eliminate"] is True
    assert res["traverse"] is True
    assert res["highball"] is True
    assert res["lowball"] is True
    assert res["morpho"] is True
    assert res["variant"] is True
    assert res["noTopout"] is True
    assert res["badDropzone"] is True
    assert res["childFriendly"] is True
    assert res["roof"] is True
    assert res["slab"] is True
    assert res["vertical"] is True
    assert res["overhang"] is True
    assert res["athletic"] is True
    assert res["technical"] is True
    assert res["endurance"] is True
    assert res["cruxy"] is True
    assert res["dyno"] is True
    assert res["jugs"] is True
    assert res["sloper"] is True
    assert res["crimps"] is True
    assert res["pockets"] is True
    assert res["pinches"] is True
    assert res["undercling"] is True
    assert res["crack"] is True
    assert res["dihedral"] is True
    assert res["compression"] is True
    assert res["arete"] is True
    assert res["mantle"] is True
    assert res["secret"] is False
    assert res["id"] is not None
    assert len(res["linePaths"]) == 1
    assert isinstance(res["linePaths"][0]["topoImage"]["id"], str)
    assert res["linePaths"][0]["orderIndex"] == 1
    assert res["linePaths"][0]["topoImage"]["orderIndex"] == 0
    assert res["closed"] is False
    assert res["closedReasons"] == []


def test_edit_line_change_grade_to_project_if_line_has_ascents(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "gradeValue": -1,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 5,
        "faYear": 2016,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "STAND",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "lowball": True,
        "morpho": True,
        "variant": False,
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
        "closureSchedules": [],
    }

    rv = client.put("/api/lines/super-spreader", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_edit_line_without_ascents_updates_user_grade_and_rating(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    assert (line.author_grade_value, line.user_grade_value) == (20, 20)
    assert (line.author_rating, line.user_rating) == (1, 1)

    rv = client.put("/api/lines/the-vessel", token=moderator_token, json=_boulder_line_payload("The Vessel", 23))

    assert rv.status_code == 200
    assert (rv.json["authorGradeValue"], rv.json["userGradeValue"]) == (23, 23)
    assert (rv.json["authorRating"], rv.json["userRating"]) == (5, 5)


def test_edit_project_to_graded_line_updates_user_grade(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    line.author_grade_value = -1
    line.user_grade_value = -1
    db.session.add(line)
    db.session.commit()

    rv = client.put("/api/lines/the-vessel", token=moderator_token, json=_boulder_line_payload("The Vessel", 19))

    assert rv.status_code == 200
    assert (rv.json["authorGradeValue"], rv.json["userGradeValue"]) == (19, 19)


def test_edit_line_with_ascents_keeps_the_voted_grade_and_rating(client, moderator_token):
    # The sample ascent on this line votes grade 22 and rating 3.
    rv = client.put(
        "/api/lines/super-spreader", token=moderator_token, json=_boulder_line_payload("Super-Spreader", 15)
    )

    assert rv.status_code == 200
    assert (rv.json["authorGradeValue"], rv.json["userGradeValue"]) == (15, 22)
    assert (rv.json["authorRating"], rv.json["userRating"]) == (5, 3)


def test_edit_line_with_ascents_to_a_scale_without_the_voted_grade(client, moderator_token):
    fb_scale = Scale.query.filter_by(type=LineTypeEnum.BOULDER, name="FB").one()
    scale = Scale()
    scale.name = "Tiny"
    scale.type = LineTypeEnum.BOULDER
    scale.grades = [grade for grade in fb_scale.grades if grade["value"] <= 2]
    scale.grade_brackets = fb_scale.grade_brackets
    db.session.add(scale)
    db.session.commit()

    line_data = _boulder_line_payload("Super-Spreader", 2)
    line_data["gradeScale"] = "Tiny"
    rv = client.put("/api/lines/super-spreader", token=moderator_token, json=line_data)

    # The sample ascent is a "hard" vote for grade 22, which the new scale does not have.
    assert rv.status_code == 200
    assert (rv.json["authorGradeValue"], rv.json["userGradeValue"]) == (2, 2)


def test_rejected_line_update_commits_nothing(client, moderator_token, monkeypatch):
    line = Line.find_by_slug("super-spreader")
    assert line.ascent_count > 0
    old_name = line.name
    old_grade = line.author_grade_value
    history_items_before = HistoryItem.query.count()

    # The test transaction hides the difference between flushed and committed state, so the commits
    # of the request are recorded together with what they would have persisted.
    committed = []
    real_commit = db.session.commit

    def recording_commit():
        committed.append((line.name, line.author_grade_value, HistoryItem.query.count()))
        real_commit()

    monkeypatch.setattr(db.session, "commit", recording_commit)

    line_data = _boulder_line_payload("Renamed by a rejected update", -1)
    rv = client.put("/api/lines/super-spreader", token=moderator_token, json=line_data)
    monkeypatch.undo()

    assert rv.status_code == 400
    assert rv.json["message"] == "Cannot change a line to a project if it has been ticked!"
    assert all(state == (old_name, old_grade, history_items_before) for state in committed)


def test_line_update_writes_grade_history_after_saving(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    line_id = line.id
    old_grade = line.author_grade_value
    new_grade = old_grade + 1
    history_items_before = HistoryItem.query.filter_by(object_id=line_id).count()

    rv = client.put("/api/lines/the-vessel", token=moderator_token, json=_boulder_line_payload("The Vessel", new_grade))

    assert rv.status_code == 200
    assert rv.json["authorGradeValue"] == new_grade
    items = HistoryItem.query.filter_by(object_id=line_id, property_name="grade_value").all()
    assert HistoryItem.query.filter_by(object_id=line_id).count() == history_items_before + 1
    assert (items[-1].old_value, items[-1].new_value) == (str(old_grade), str(new_grade))


def test_successful_get_lines_for_line_editor(client, moderator_token):
    rv = client.get("/api/lines/for-line-editor/shark-attack", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert len(res) == 2


def test_lines_for_line_editor_require_a_session(client):
    rv = client.get("/api/lines/for-line-editor/shark-attack")
    assert rv.status_code == 401


def test_lines_for_line_editor_hide_secret_lines(client, user_token):
    user = User.query.filter_by(email="user@localcrag.invalid.org").one()
    area = Area.find_by_slug("shark-attack")
    line = Line.query.filter_by(area_id=area.id).first()
    line.publication_status = PublicationStatusEnum.DRAFT
    line.created_by_id = user.id
    db.session.add(line)
    db.session.commit()

    visible = client.get("/api/lines/for-line-editor/shark-attack", token=user_token)
    assert visible.status_code == 200
    assert [item["id"] for item in visible.json] == [str(line.id)]

    update_line_propagating_boolean_attr(line, True, "secret")
    db.session.commit()

    hidden = client.get("/api/lines/for-line-editor/shark-attack", token=user_token)
    assert hidden.status_code == 200
    assert hidden.json == []


def test_lines_for_line_editor_respect_secret_areas(client, moderator_token, user_token):
    area = Area.find_by_slug("shark-attack")
    update_area_propagating_boolean_attr(area, True, "secret")
    db.session.commit()

    assert client.get("/api/lines/for-line-editor/shark-attack", token=user_token).status_code == 404
    rv = client.get("/api/lines/for-line-editor/shark-attack", token=moderator_token)
    assert rv.status_code == 200
    assert len(rv.json) == 2


def test_create_line_with_fa_date_only(client, moderator_token):
    line_data = {
        "name": "DateOnly",
        "description": "FA Date Only Test",
        "videos": [],
        "authorGradeValue": 10,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 3,
        "faYear": None,
        "faDate": "2020-05-15",
        "faName": "Test Climber",
        "startingPosition": "FRENCH",
        "eliminate": False,
        "traverse": False,
        "highball": False,
        "morpho": False,
        "variant": False,
        "lowball": False,
        "noTopout": False,
        "badDropzone": False,
        "childFriendly": False,
        "roof": False,
        "slab": False,
        "vertical": False,
        "overhang": False,
        "athletic": False,
        "technical": False,
        "endurance": False,
        "cruxy": False,
        "dyno": False,
        "jugs": False,
        "sloper": False,
        "crimps": False,
        "pockets": False,
        "pinches": False,
        "undercling": False,
        "crack": False,
        "dihedral": False,
        "compression": False,
        "arete": False,
        "mantle": False,
        "secret": False,
        "closureSchedules": [],
    }
    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["faYear"] is None
    assert res["faDate"] == "2020-05-15"


def test_create_line_with_fa_date_and_year_raises_400(client, moderator_token):
    line_data = {
        "name": "DateAndYear",
        "description": "FA Date and Year Test",
        "videos": [],
        "authorGradeValue": 10,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 3,
        "faYear": 2020,
        "faDate": "2020-05-15",
        "faName": "Test Climber",
        "startingPosition": "FRENCH",
        "eliminate": False,
        "traverse": False,
        "highball": False,
        "morpho": False,
        "variant": False,
        "lowball": False,
        "noTopout": False,
        "badDropzone": False,
        "childFriendly": False,
        "roof": False,
        "slab": False,
        "vertical": False,
        "overhang": False,
        "athletic": False,
        "technical": False,
        "endurance": False,
        "cruxy": False,
        "dyno": False,
        "jugs": False,
        "sloper": False,
        "crimps": False,
        "pockets": False,
        "pinches": False,
        "undercling": False,
        "crack": False,
        "dihedral": False,
        "compression": False,
        "arete": False,
        "mantle": False,
        "secret": False,
        "closureSchedules": [],
    }
    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_create_project_line_with_fa_date_and_year_raises_400(client, moderator_token):
    line_data = {
        "name": "ProjectWithBothFaFields",
        "description": "Project with both FA year and date",
        "videos": [],
        "authorGradeValue": -1,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 5,
        "faYear": 2016,
        "faDate": "2020-05-15",
        "faName": "Dave Graham",
        "startingPosition": "FRENCH",
        "eliminate": False,
        "traverse": False,
        "highball": False,
        "morpho": False,
        "variant": False,
        "lowball": False,
        "noTopout": False,
        "badDropzone": False,
        "childFriendly": False,
        "roof": False,
        "slab": False,
        "vertical": False,
        "overhang": False,
        "athletic": False,
        "technical": False,
        "endurance": False,
        "cruxy": False,
        "dyno": False,
        "jugs": False,
        "sloper": False,
        "crimps": False,
        "pockets": False,
        "pinches": False,
        "undercling": False,
        "crack": False,
        "dihedral": False,
        "compression": False,
        "arete": False,
        "mantle": False,
        "secret": False,
        "closureSchedules": [],
    }
    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 400


def test_get_lines_rejects_invalid_required_bool(client):
    rv = client.get("/api/lines?required_bools=notARealKey")
    assert rv.status_code == 400


def test_get_lines_required_bools_highball_filters_lines(client):
    """required_bools must constrain to lines where the flag is true in the database."""
    rv = client.get("/api/lines?required_bools=highball&per_page=50")
    assert rv.status_code == 200
    assert rv.json["items"] == []

    line: Line = Line.find_by_slug("the-vessel")
    line.highball = True
    db.session.add(line)
    db.session.commit()

    rv2 = client.get("/api/lines?required_bools=highball&per_page=50")
    assert rv2.status_code == 200
    slugs = {item["slug"] for item in rv2.json["items"]}
    assert slugs == {"the-vessel"}
    assert all(item["highball"] is True for item in rv2.json["items"])


def test_get_lines_required_bools_undercling_filters_lines(client):
    """required_bools=undercling keeps lines marked with that hold type."""
    rv = client.get("/api/lines?required_bools=undercling&per_page=50")
    assert rv.status_code == 200
    assert rv.json["items"] == []

    line: Line = Line.find_by_slug("the-vessel")
    line.undercling = True
    db.session.add(line)
    db.session.commit()

    rv2 = client.get("/api/lines?required_bools=undercling&per_page=50")
    assert rv2.status_code == 200
    slugs = {item["slug"] for item in rv2.json["items"]}
    assert slugs == {"the-vessel"}
    assert all(item["undercling"] is True for item in rv2.json["items"])


def test_get_lines_required_bools_variant_filters_lines(client):
    """required_bools=variant keeps variant lines and leaves the rest out."""
    rv = client.get("/api/lines?required_bools=variant&per_page=50")
    assert rv.status_code == 200
    assert rv.json["items"] == []

    line: Line = Line.find_by_slug("the-vessel")
    line.variant = True
    db.session.add(line)
    db.session.commit()

    rv2 = client.get("/api/lines?required_bools=variant&per_page=50")
    assert rv2.status_code == 200
    slugs = {item["slug"] for item in rv2.json["items"]}
    assert slugs == {"the-vessel"}
    assert all(item["variant"] is True for item in rv2.json["items"])


def test_get_lines_rejects_partial_grade_filter(client):
    rv = client.get("/api/lines?min_grade=0")
    assert rv.status_code == 400


def test_get_lines_rejects_invalid_starting_position(client):
    rv = client.get("/api/lines?starting_position=NOT_A_POSITION")
    assert rv.status_code == 400


def test_get_lines_starting_position_filters_lines(client):
    rv = client.get("/api/lines?starting_position=SIT&per_page=50")
    assert rv.status_code == 200
    slugs = {item["slug"] for item in rv.json["items"]}
    assert slugs == {"super-spreader"}
    assert all(item["startingPosition"] == "SIT" for item in rv.json["items"])


def test_get_lines_rejects_invalid_drying(client):
    rv = client.get("/api/lines?drying=NOT_A_VALUE")
    assert rv.status_code == 400


def test_get_lines_drying_filters_lines(client):
    from models.enums.drying_enum import DryingEnum

    rv = client.get("/api/lines?drying=FAST&per_page=50")
    assert rv.status_code == 200
    assert rv.json["items"] == []

    line: Line = Line.find_by_slug("the-vessel")
    line.drying = DryingEnum.FAST
    db.session.add(line)
    db.session.commit()

    rv2 = client.get("/api/lines?drying=FAST&per_page=50")
    assert rv2.status_code == 200
    slugs = {item["slug"] for item in rv2.json["items"]}
    assert slugs == {"the-vessel"}
    assert all(item["drying"] == "FAST" for item in rv2.json["items"])


def test_create_line_with_drying(client, moderator_token):
    line_data = {
        "name": "Quick Dry",
        "description": None,
        "videos": None,
        "authorGradeValue": 10,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": None,
        "faYear": None,
        "faDate": None,
        "faName": None,
        "startingPosition": "STAND",
        "drying": "SLOW",
        "eliminate": False,
        "traverse": False,
        "highball": False,
        "morpho": False,
        "variant": False,
        "lowball": False,
        "noTopout": False,
        "badDropzone": False,
        "childFriendly": False,
        "roof": False,
        "slab": False,
        "vertical": False,
        "overhang": False,
        "athletic": False,
        "technical": False,
        "endurance": False,
        "cruxy": False,
        "dyno": False,
        "jugs": False,
        "sloper": False,
        "crimps": False,
        "pockets": False,
        "pinches": False,
        "undercling": False,
        "crack": False,
        "dihedral": False,
        "compression": False,
        "arete": False,
        "mantle": False,
        "secret": False,
        "closureSchedules": [],
    }
    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    assert rv.json["drying"] == "SLOW"
    slug = rv.json["slug"]

    line_data["drying"] = "FAST"
    rv2 = client.put(f"/api/lines/{slug}", token=moderator_token, json=line_data)
    assert rv2.status_code == 200
    assert rv2.json["drying"] == "FAST"

    line_data["drying"] = None
    rv3 = client.put(f"/api/lines/{slug}", token=moderator_token, json=line_data)
    assert rv3.status_code == 200
    assert rv3.json["drying"] is None


def test_find_lines_by_name(client, moderator_token):
    line = Line.query.filter_by(publication_status=PublicationStatusEnum.PUBLISHED).first()
    assert line is not None

    rv = client.get(f"/api/lines/find-by-name?name={line.name}", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert len(res) >= 1
    match = next(item for item in res if item["slug"] == line.slug)
    assert match["area"]["slug"]
    assert match["area"]["sector"]["slug"]
    assert match["area"]["sector"]["crag"]["slug"]

    rv = client.get(
        f"/api/lines/find-by-name?name={line.name}&excludeId={line.id}",
        token=moderator_token,
    )
    assert rv.status_code == 200
    assert all(item["id"] != str(line.id) for item in rv.json)


def test_create_project_with_assumed_grade_bounds(client, moderator_token):
    rv = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Hard Project", -1, 16, 20),
    )
    assert rv.status_code == 201
    assert rv.json["authorGradeValue"] == -1
    assert rv.json["assumedGradeMin"] == 16
    assert rv.json["assumedGradeMax"] == 20


def test_assumed_grade_bounds_require_both_ends(client, moderator_token):
    rv = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("One Bound", -1, 16, None),
    )
    assert rv.status_code == 400


def test_assumed_grade_bounds_reject_inverted_range(client, moderator_token):
    rv = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Inverted", -1, 20, 16),
    )
    assert rv.status_code == 400


def test_assumed_grade_bounds_reject_unknown_grade(client, moderator_token):
    rv = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Unknown Grade", -1, 16, 999),
    )
    assert rv.status_code == 400


def test_graded_line_drops_assumed_grade_bounds(client, moderator_token):
    payload = _boulder_line_payload("Graded With Bounds", 19, 16, 20)
    payload["faYear"] = 2016
    payload["faName"] = "Dave Graham"
    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=payload)
    assert rv.status_code == 201
    assert rv.json["assumedGradeMin"] is None
    assert rv.json["assumedGradeMax"] is None


def test_updating_project_to_real_grade_clears_assumed_bounds(client, moderator_token):
    payload = _boulder_line_payload("Promoted Project", -1, 16, 20)
    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=payload)
    assert rv.status_code == 201
    slug = rv.json["slug"]

    payload["authorGradeValue"] = 19
    payload["faYear"] = 2016
    payload["faName"] = "Dave Graham"
    payload["assumedGradeMin"] = 16
    payload["assumedGradeMax"] = 20
    updated = client.put(f"/api/lines/{slug}", token=moderator_token, json=payload)
    assert updated.status_code == 200
    assert updated.json["authorGradeValue"] == 19
    assert updated.json["assumedGradeMin"] is None
    assert updated.json["assumedGradeMax"] is None
