"""Filters of GET /api/ascents and GET /api/ticks, and the edit-ascent validation paths."""

import pytest

from error_handling.http_exceptions.bad_request import BadRequest
from extensions import db
from models.area import Area
from models.ascent import Ascent
from models.crag import Crag
from models.enums.line_type_enum import LineTypeEnum
from models.enums.starting_position_enum import StartingPositionEnum
from models.instance_settings import InstanceSettings
from models.line import Line
from models.sector import Sector
from models.user import User
from resources.ascent_resources import _ascent_video_from_payload
from util.propagating_boolean_attrs import update_crag_propagating_boolean_attr

ADMIN = "admin@localcrag.invalid.org"
MEMBER = "member@localcrag.invalid.org"
USER = "user@localcrag.invalid.org"


def _line(name, area_id, line_type, scale, author_grade, user_grade):
    line = Line()
    line.name = name
    line.description = ""
    line.area_id = area_id
    line.type = line_type
    line.grade_scale = scale
    line.author_grade_value = author_grade
    line.user_grade_value = user_grade
    line.starting_position = StartingPositionEnum.STAND
    db.session.add(line)
    db.session.flush()
    return line


def _ascent(email, line, date, flash=False, fa=False, with_kneepad=False):
    ascent = Ascent()
    ascent.line_id = line.id
    ascent.created_by_id = User.find_by_email(email).id
    ascent.flash = flash
    ascent.fa = fa
    ascent.soft = False
    ascent.hard = False
    ascent.with_kneepad = with_kneepad
    ascent.grade_value = line.author_grade_value
    ascent.rating = 3
    ascent.date = date
    ascent.ascent_date = date
    db.session.add(ascent)
    db.session.flush()
    return ascent


@pytest.fixture
def ascents():
    """
    Five ascents spread over two crags, three sectors and four areas.

    key  user    line (area / sector / crag)                          type     scale  author/user  flags
    a0   admin   super-spreader (shark-attack / pampelmousse / brione) BOULDER  FB     22 / 22      fa, kneepad
    a1   member  the-vessel (shark-attack / pampelmousse / brione)     BOULDER  FB     20 / 14      flash
    a2   member  other-area-line (another-area / pampelmousse / brione) BOULDER FB     10 / 10      -
    a3   user    upper-line (upper-area / upper-brione / brione)       SPORT    UIAA   17 / 17      flash, kneepad
    a4   admin   chiro-line (chiro-area / chiro-sector / chironico)    BOULDER  FB     24 / 18      fa
    """
    vessel = Line.find_by_slug("the-vessel")
    vessel.user_grade_value = 14
    db.session.add(vessel)

    upper_area = Area()
    upper_area.name = "Upper Area"
    upper_area.description = ""
    upper_area.sector_id = Sector.get_id_by_slug("upper-brione")
    upper_area.order_index = 0
    db.session.add(upper_area)
    chiro_sector = Sector()
    chiro_sector.name = "Chiro Sector"
    chiro_sector.description = ""
    chiro_sector.short_description = ""
    chiro_sector.crag_id = Crag.get_id_by_slug("chironico")
    chiro_sector.order_index = 0
    db.session.add(chiro_sector)
    db.session.flush()
    chiro_area = Area()
    chiro_area.name = "Chiro Area"
    chiro_area.description = ""
    chiro_area.sector_id = chiro_sector.id
    chiro_area.order_index = 0
    db.session.add(chiro_area)
    db.session.flush()

    other_line = _line("Other Area Line", Area.get_id_by_slug("another-area"), LineTypeEnum.BOULDER, "FB", 10, 10)
    upper_line = _line("Upper Line", upper_area.id, LineTypeEnum.SPORT, "UIAA", 17, 17)
    chiro_line = _line("Chiro Line", chiro_area.id, LineTypeEnum.BOULDER, "FB", 24, 18)

    result = {
        "a0": Ascent.query.filter_by(line_id=Line.get_id_by_slug("super-spreader")).one(),
        "a1": _ascent(MEMBER, vessel, "2024-05-01", flash=True),
        "a2": _ascent(MEMBER, other_line, "2024-03-01"),
        "a3": _ascent(USER, upper_line, "2024-06-01", flash=True, with_kneepad=True),
        "a4": _ascent(ADMIN, chiro_line, "2023-01-01", fa=True),
    }
    db.session.commit()
    return {key: str(ascent.id) for key, ascent in result.items()}


def _set_user_grades(value):
    settings = InstanceSettings.return_it()
    settings.display_user_grades = value
    db.session.add(settings)
    db.session.commit()


def _ids(client, query, token=None):
    kwargs = {"token": token} if token else {}
    rv = client.get(f"/api/ascents?page=1&per_page=100&{query}", **kwargs)
    assert rv.status_code == 200, rv.text
    return [item["id"] for item in rv.json["items"]]


def _keys(ascents, ids):
    by_id = {value: key for key, value in ascents.items()}
    return [by_id[ascent_id] for ascent_id in ids]


def _filter_value(kind, value):
    if kind == "crag":
        return Crag.get_id_by_slug(value)
    if kind == "sector":
        return Sector.get_id_by_slug(value)
    if kind == "area":
        return Area.get_id_by_slug(value)
    if kind == "line":
        return Line.get_id_by_slug(value)
    return User.find_by_email(value).id


@pytest.mark.parametrize(
    "kind,value,expected",
    [
        ("crag", "brione", {"a0", "a1", "a2", "a3"}),
        ("crag", "chironico", {"a4"}),
        ("sector", "pampelmousse", {"a0", "a1", "a2"}),
        ("sector", "upper-brione", {"a3"}),
        ("sector", "chiro-sector", {"a4"}),
        ("area", "shark-attack", {"a0", "a1"}),
        ("area", "another-area", {"a2"}),
        ("line", "the-vessel", {"a1"}),
        ("line", "chiro-line", {"a4"}),
        ("user", MEMBER, {"a1", "a2"}),
        ("user", ADMIN, {"a0", "a4"}),
        ("user", "moderator@localcrag.invalid.org", set()),
    ],
)
def test_get_ascents_filters_by_location_and_user(client, ascents, kind, value, expected):
    query = f"{kind}_id={_filter_value(kind, value)}"
    assert set(_keys(ascents, _ids(client, query))) == expected


def test_get_ascents_location_and_user_filters_combine(client, ascents):
    member_id = User.find_by_email(MEMBER).id
    area_id = Area.get_id_by_slug("shark-attack")
    crag_id = Crag.get_id_by_slug("brione")

    assert _keys(ascents, _ids(client, f"user_id={member_id}&area_id={area_id}")) == ["a1"]
    assert set(_keys(ascents, _ids(client, f"user_id={member_id}&crag_id={crag_id}"))) == {"a1", "a2"}


@pytest.mark.parametrize(
    "query,expected",
    [
        ("line_type=SPORT", {"a3"}),
        ("line_type=BOULDER", {"a0", "a1", "a2", "a4"}),
        ("grade_scale=UIAA", {"a3"}),
        ("grade_scale=FB", {"a0", "a1", "a2", "a4"}),
        ("flash=1", {"a1", "a3"}),
        ("fa=1", {"a0", "a4"}),
        ("with_kneepad=1", {"a0", "a3"}),
        ("flash=1&with_kneepad=1", {"a3"}),
        ("fa=1&line_type=SPORT", set()),
    ],
)
def test_get_ascents_filters_by_type_scale_and_flags(client, ascents, query, expected):
    assert set(_keys(ascents, _ids(client, query))) == expected


@pytest.mark.parametrize(
    "query,author_grades,user_grades",
    [
        ("min_grade=15&max_grade=23", {"a0", "a1", "a3"}, {"a0", "a3", "a4"}),
        ("min_grade=15&max_grade=23&line_type=BOULDER", {"a0", "a1"}, {"a0", "a4"}),
        ("min_grade=24&max_grade=24", {"a4"}, set()),
        ("min_grade=14&max_grade=14", set(), {"a1"}),
    ],
)
def test_get_ascents_grade_range_uses_the_configured_grade_column(client, ascents, query, author_grades, user_grades):
    _set_user_grades(False)
    assert set(_keys(ascents, _ids(client, query))) == author_grades

    _set_user_grades(True)
    assert set(_keys(ascents, _ids(client, query))) == user_grades


@pytest.mark.parametrize(
    "query,author_order,user_order",
    [
        ("order_by=grade_value&order_direction=asc", ["a2", "a3", "a1", "a0", "a4"], ["a2", "a1", "a3", "a4", "a0"]),
        ("order_by=grade_value&order_direction=desc", ["a4", "a0", "a1", "a3", "a2"], ["a0", "a4", "a3", "a1", "a2"]),
        ("order_by=ascent_date&order_direction=asc", ["a4", "a2", "a0", "a1", "a3"], ["a4", "a2", "a0", "a1", "a3"]),
    ],
)
def test_get_ascents_ordering(client, ascents, query, author_order, user_order):
    _set_user_grades(False)
    assert _keys(ascents, _ids(client, query)) == author_order

    _set_user_grades(True)
    assert _keys(ascents, _ids(client, query)) == user_order


@pytest.mark.parametrize(
    "query",
    [
        "order_by=rating",
        "order_by=grade_value&order_direction=sideways",
        "order_direction=up",
        "min_grade=10",
        "max_grade=20",
    ],
)
def test_get_ascents_rejects_invalid_ordering_and_half_grade_ranges(client, query):
    rv = client.get(f"/api/ascents?page=1&{query}")
    assert rv.status_code == 400


def test_get_ascents_hides_ascents_on_secret_lines(client, ascents, user_token, member_token):
    update_crag_propagating_boolean_attr(Crag.find_by_slug("chironico"), True, "secret")
    db.session.commit()

    assert "a4" not in _keys(ascents, _ids(client, ""))
    assert "a4" not in _keys(ascents, _ids(client, "", token=user_token))
    assert set(_keys(ascents, _ids(client, "", token=member_token))) == {"a0", "a1", "a2", "a3", "a4"}


def _ticks(client, query, token=None):
    kwargs = {"token": token} if token else {}
    rv = client.get(f"/api/ticks?{query}", **kwargs)
    assert rv.status_code == 200, rv.text
    return set(rv.json)


@pytest.mark.parametrize(
    "email,kind,value,expected",
    [
        (ADMIN, "crag", "brione", {"super-spreader"}),
        (ADMIN, "crag", "chironico", {"chiro-line"}),
        (ADMIN, "sector", "pampelmousse", {"super-spreader"}),
        (ADMIN, "sector", "upper-brione", set()),
        (USER, "sector", "upper-brione", {"upper-line"}),
        (MEMBER, "area", "shark-attack", {"the-vessel"}),
        (MEMBER, "area", "another-area", {"other-area-line"}),
        (MEMBER, "crag", "brione", {"the-vessel", "other-area-line"}),
    ],
)
def test_get_ticks_filters_by_location(client, ascents, email, kind, value, expected):
    user_id = User.find_by_email(email).id
    ticks = _ticks(client, f"user_id={user_id}&{kind}_id={_filter_value(kind, value)}")
    assert ticks == {str(Line.get_id_by_slug(slug)) for slug in expected}


def test_get_ticks_filters_by_line_ids(client, ascents):
    admin_id = User.find_by_email(ADMIN).id
    spreader = str(Line.get_id_by_slug("super-spreader"))
    chiro = str(Line.get_id_by_slug("chiro-line"))
    vessel = str(Line.get_id_by_slug("the-vessel"))

    assert _ticks(client, f"user_id={admin_id}&line_ids={spreader},{chiro},{vessel}") == {spreader, chiro}
    assert _ticks(client, f"user_id={admin_id}&line_ids={vessel}") == set()


@pytest.mark.parametrize(
    "query",
    [
        "",
        "crag_id=d2c864b4-ca80-4d01-a8bf-41521182b5d4",
        "user_id=d2c864b4-ca80-4d01-a8bf-41521182b5d4",
    ],
)
def test_get_ticks_requires_a_user_and_a_location(client, query):
    rv = client.get(f"/api/ticks?{query}")
    assert rv.status_code == 400


def test_get_ticks_leave_out_secret_lines(client, ascents, user_token, member_token):
    admin_id = User.find_by_email(ADMIN).id
    chiro = str(Line.get_id_by_slug("chiro-line"))
    spreader = str(Line.get_id_by_slug("super-spreader"))
    update_crag_propagating_boolean_attr(Crag.find_by_slug("chironico"), True, "secret")
    db.session.commit()
    query = f"user_id={admin_id}&line_ids={spreader},{chiro}"

    assert _ticks(client, query) == {spreader}
    assert _ticks(client, query, token=user_token) == {spreader}
    assert _ticks(client, query, token=member_token) == {spreader, chiro}


def _update_payload(**overrides):
    payload = {
        "flash": False,
        "fa": False,
        "soft": False,
        "hard": False,
        "withKneepad": False,
        "rating": 4,
        "comment": "Edited",
        "year": None,
        "gradeValue": 21,
        "line": str(Line.get_id_by_slug("super-spreader")),
        "date": "2024-04-20",
    }
    payload.update(overrides)
    return payload


@pytest.fixture
def seed_ascent():
    return Ascent.query.filter_by(line_id=Line.get_id_by_slug("super-spreader")).one()


@pytest.mark.parametrize("token_fixture", ["member_token", "moderator_token", "superadmin_token"])
def test_update_ascent_of_another_user_is_unauthorized(client, seed_ascent, request, token_fixture):
    rv = client.put(
        f"/api/ascents/{seed_ascent.id}",
        token=request.getfixturevalue(token_fixture),
        json=_update_payload(comment="Hijacked"),
    )

    assert rv.status_code == 401
    db.session.refresh(seed_ascent)
    assert seed_ascent.comment == "Yeeha!"


@pytest.mark.parametrize(
    "grade_value",
    [
        -1,  # project proposal
        -5,
        999,  # not a grade of the FB scale
    ],
)
def test_update_ascent_rejects_project_and_unknown_grades(client, admin_token, seed_ascent, grade_value):
    rv = client.put(f"/api/ascents/{seed_ascent.id}", token=admin_token, json=_update_payload(gradeValue=grade_value))

    assert rv.status_code == 400
    db.session.refresh(seed_ascent)
    assert seed_ascent.grade_value == 22


@pytest.mark.parametrize("gym", [False, True])
def test_update_ascent_fa_flag_respects_gym_mode(client, admin_token, seed_ascent, gym):
    settings = InstanceSettings.return_it()
    settings.gym_mode = gym
    db.session.add(settings)
    db.session.commit()

    rv = client.put(f"/api/ascents/{seed_ascent.id}", token=admin_token, json=_update_payload(fa=True))

    assert rv.status_code == 201
    assert rv.json["fa"] is (not gym)
    db.session.refresh(seed_ascent)
    assert seed_ascent.fa is (not gym)


def test_update_ascent_with_year_sets_the_ascent_date(client, admin_token, seed_ascent):
    rv = client.put(
        f"/api/ascents/{seed_ascent.id}",
        token=admin_token,
        json=_update_payload(year=2019, date=None),
    )

    assert rv.status_code == 201
    db.session.refresh(seed_ascent)
    assert seed_ascent.year == 2019
    assert seed_ascent.ascent_date.isoformat() == "2019-01-01"


def test_update_ascent_sets_keeps_and_clears_the_video(client, admin_token, seed_ascent):
    url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
    rv = client.put(
        f"/api/ascents/{seed_ascent.id}",
        token=admin_token,
        json=_update_payload(video={"url": url, "title": "  "}),
    )
    assert rv.status_code == 201
    assert rv.json["video"]["url"] == url
    assert rv.json["video"]["title"] == "Video"
    video_id = rv.json["video"]["id"]

    # Sending the same video back keeps the stored row.
    rv = client.put(
        f"/api/ascents/{seed_ascent.id}",
        token=admin_token,
        json=_update_payload(video={"id": video_id, "url": url, "title": "Video"}),
    )
    assert rv.status_code == 201
    assert rv.json["video"]["id"] == video_id

    # The same id with a new title updates the stored row in place.
    rv = client.put(
        f"/api/ascents/{seed_ascent.id}",
        token=admin_token,
        json=_update_payload(video={"id": video_id, "url": url, "title": "Send"}),
    )
    assert rv.status_code == 201
    assert rv.json["video"]["id"] == video_id
    assert rv.json["video"]["title"] == "Send"

    # Leaving the video out of the payload keeps it.
    rv = client.put(f"/api/ascents/{seed_ascent.id}", token=admin_token, json=_update_payload())
    assert rv.status_code == 201
    assert rv.json["video"]["id"] == video_id

    rv = client.put(f"/api/ascents/{seed_ascent.id}", token=admin_token, json=_update_payload(video=None))
    assert rv.status_code == 201
    assert rv.json["video"] is None
    db.session.refresh(seed_ascent)
    assert seed_ascent.video is None


@pytest.mark.parametrize(
    "video",
    [
        {"url": "https://example.com/my-send.mp4", "title": "Send"},
        {"url": "not a url", "title": "Send"},
        {"fileId": "8d64b102-95cd-4123-a2d1-4bb1f7c77ba0", "title": "Upload", "source": "upload"},
    ],
)
def test_update_ascent_rejects_invalid_video(client, admin_token, seed_ascent, video):
    rv = client.put(f"/api/ascents/{seed_ascent.id}", token=admin_token, json=_update_payload(video=video))

    assert rv.status_code == 400
    db.session.refresh(seed_ascent)
    assert seed_ascent.video is None


def test_ascent_video_from_payload_maps_validation_errors_to_bad_request():
    # The request schema rejects these links first, so the helper guards direct callers.
    with pytest.raises(BadRequest):
        _ascent_video_from_payload({"video": {"url": "https://example.com/v.mp4", "title": "x"}})
    assert _ascent_video_from_payload({"video": None}) is None
    assert _ascent_video_from_payload({}) is None
