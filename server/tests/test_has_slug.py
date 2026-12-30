import pytest

from extensions import db
from models.area import Area
from models.crag import Crag
from models.enums.line_type_enum import LineTypeEnum
from models.enums.starting_position_enum import StartingPositionEnum
from models.line import Line
from models.region import Region
from models.sector import Sector
from models.user import User


def _line_payload(name):
    return {
        "name": name,
        "description": "",
        "videos": [],
        "authorGradeValue": 19,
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


def _new_line(name):
    line = Line()
    line.name = name
    line.type = LineTypeEnum.BOULDER
    line.area_id = Area.get_id_by_slug("shark-attack")
    line.author_rating = 1
    line.user_rating = 1
    line.grade_scale = "FB"
    line.author_grade_value = 20
    line.user_grade_value = 20
    line.starting_position = StartingPositionEnum.STAND
    return line


@pytest.mark.parametrize("name", ["???", "!", "Юрий", "王 伟"])
def test_create_line_without_slug_characters_gets_fallback_slug(client, moderator_token, name):
    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=_line_payload(name))

    assert rv.status_code == 201
    assert rv.json["name"] == name
    assert rv.json["slug"] == "line"
    assert client.get("/api/lines/line").status_code == 200


def test_fallback_slugs_are_numbered(client, moderator_token):
    slugs = [
        client.post("/api/areas/shark-attack/lines", token=moderator_token, json=_line_payload(name)).json["slug"]
        for name in ["???", "!", "…"]
    ]

    assert slugs == ["line", "line-1", "line-2"]


def test_register_with_non_latin_name_gets_fallback_slug(client, smtp_mock):
    user_data = {
        "firstname": "Юрий",
        "lastname": "Гагарин",
        "email": "yuri@localcrag.invalid.org",
        "password": "chosen-password-1",
    }

    rv = client.post("/api/users", json=user_data)

    assert rv.status_code == 200
    created = User.find_by_email("yuri@localcrag.invalid.org")
    assert created.firstname == "Юрий"
    assert created.slug == "user"


def test_every_topo_level_gets_a_fallback_slug():
    crag = Crag()
    crag.name = "???"
    crag.region_id = Region.query.first().id
    sector = Sector()
    sector.name = "???"
    sector.crag_id = Crag.get_id_by_slug("brione")
    area = Area()
    area.name = "???"
    area.sector_id = Sector.get_id_by_slug("pampelmousse")
    db.session.add_all([crag, sector, area])
    db.session.flush()

    assert (crag.slug, sector.slug, area.slug) == ("crag", "sector", "area")


def test_rename_to_name_without_slug_characters_replaces_the_slug():
    line = Line.find_by_slug("super-spreader")
    line.name = "???"
    db.session.add(line)
    db.session.flush()

    assert line.slug == "line"

    # A further rename of the same kind keeps the fallback slug.
    line.name = "!!!"
    db.session.add(line)
    db.session.flush()

    assert line.slug == "line"


def test_names_with_slug_characters_are_unchanged():
    mixed = _new_line("Юрий Smith 7")
    plain = _new_line("Line")
    db.session.add_all([mixed, plain])
    db.session.flush()

    assert mixed.slug == "smith-7"
    assert plain.slug == "line"

    fallback = _new_line("???")
    db.session.add(fallback)
    db.session.flush()

    assert fallback.slug == "line-1"
