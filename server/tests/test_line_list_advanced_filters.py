"""Advanced GET /api/lines filters (util/line_list_sql_filters.py)."""

import datetime

import pytest

from extensions import db
from models.area import Area
from models.ascent import Ascent
from models.enums.drying_enum import DryingEnum
from models.enums.line_type_enum import LineTypeEnum
from models.enums.starting_position_enum import StartingPositionEnum
from models.instance_settings import InstanceSettings
from models.line import Line
from models.user import User

# Seeded lines, see the `lines` fixture:
#
# slug            type     scale  author/user grade  author/user rating  start   video  fa_year  drying  bools
# the-vessel      BOULDER  FB     20 / 14            1 / None            STAND   no     None     None
# super-spreader  BOULDER  FB     22 / 22            5 / 3               SIT     yes    2024     None    overhang
# low-roof        BOULDER  FB     10 / 21            None / 4            CROUCH  no     2010     SLOW    roof, crimps
# sport-route     SPORT    UIAA   20 / 20            3 / None            STAND   no     None     FAST
V = "the-vessel"
S = "super-spreader"
R = "low-roof"
P = "sport-route"
ALL = {V, S, R, P}


def _new_line(name, area_slug, **attrs):
    line = Line()
    line.name = name
    line.description = ""
    line.area_id = Area.get_id_by_slug(area_slug)
    for key, value in attrs.items():
        setattr(line, key, value)
    db.session.add(line)
    return line


@pytest.fixture
def lines():
    vessel = Line.find_by_slug(V)
    vessel.user_grade_value = 14
    vessel.user_rating = None
    db.session.add(vessel)
    _new_line(
        "Low Roof",
        "shark-attack",
        type=LineTypeEnum.BOULDER,
        grade_scale="FB",
        author_grade_value=10,
        user_grade_value=21,
        author_rating=None,
        user_rating=4,
        starting_position=StartingPositionEnum.CROUCH,
        fa_year=2010,
        drying=DryingEnum.SLOW,
        roof=True,
        crimps=True,
    )
    _new_line(
        "Sport Route",
        "another-area",
        type=LineTypeEnum.SPORT,
        grade_scale="UIAA",
        author_grade_value=20,
        user_grade_value=20,
        author_rating=3,
        user_rating=None,
        starting_position=StartingPositionEnum.STAND,
        drying=DryingEnum.FAST,
    )
    db.session.commit()
    assert Line.find_by_slug(R) and Line.find_by_slug(P)


def _set_display(user_grades=False, user_ratings=False):
    settings = InstanceSettings.return_it()
    settings.display_user_grades = user_grades
    settings.display_user_ratings = user_ratings
    db.session.add(settings)
    db.session.commit()


def _slugs(client, query, token=None):
    kwargs = {"token": token} if token else {}
    rv = client.get(f"/api/lines?{query}&per_page=100", **kwargs)
    assert rv.status_code == 200, rv.text
    assert rv.json["hasNext"] is False
    return {item["slug"] for item in rv.json["items"]}


def test_seed_is_listed_without_filters(client, lines):
    assert _slugs(client, "page=1") == ALL


@pytest.mark.parametrize(
    "query,author_grades,user_grades",
    [
        ("line_type=BOULDER&grade_scale=FB&min_grade=15&max_grade=21", {V}, {R}),
        ("line_type=BOULDER&grade_scale=FB&min_grade=22&max_grade=22", {S}, {S}),
        ("line_type=BOULDER&grade_scale=FB&min_grade=0&max_grade=13", {R}, set()),
        ("line_type=BOULDER&grade_scale=FB&min_grade=0&max_grade=30", {V, S, R}, {V, S, R}),
        ("line_type=SPORT&grade_scale=UIAA&min_grade=15&max_grade=25", {P}, {P}),
        ("line_type=SPORT&grade_scale=FB&min_grade=0&max_grade=30", set(), set()),
    ],
)
def test_grade_range_uses_the_configured_grade_column(client, lines, query, author_grades, user_grades):
    _set_display(user_grades=False)
    assert _slugs(client, query) == author_grades

    _set_display(user_grades=True)
    assert _slugs(client, query) == user_grades


@pytest.mark.parametrize(
    "query,expected",
    [
        ("line_type=SPORT", {P}),
        ("line_type=BOULDER", {V, S, R}),
        ("grade_scale=UIAA", {P}),
        ("grade_scale=FB", {V, S, R}),
    ],
)
def test_line_type_and_scale_filter_without_grade_range(client, lines, query, expected):
    assert _slugs(client, query) == expected


@pytest.mark.parametrize(
    "query",
    [
        "min_grade=0&max_grade=30",
        "line_type=BOULDER&min_grade=0&max_grade=30",
        "grade_scale=FB&min_grade=0&max_grade=30",
        "line_type=BOULDER&grade_scale=FB&max_grade=30",
        "min_rating=1",
        "max_rating=4",
        "has_video=maybe",
        "climb_filter=sometimes",
        "required_bools=roof,notAKey",
    ],
)
def test_incomplete_or_invalid_filters_are_rejected(client, query):
    rv = client.get(f"/api/lines?{query}")
    assert rv.status_code == 400


@pytest.mark.parametrize(
    "min_rating,max_rating,author_ratings,user_ratings",
    [
        # A missing rating counts as 0, so it lands in the lowest range.
        (0, 1, {V, R}, {V, P}),
        (0, 0, {R}, {V, P}),
        (3, 5, {S, P}, {S, R}),
        (5, 5, {S}, set()),
        (1, 5, {V, S, P}, {S, R}),
    ],
)
def test_rating_range_treats_missing_ratings_as_zero(
    client, lines, min_rating, max_rating, author_ratings, user_ratings
):
    query = f"min_rating={min_rating}&max_rating={max_rating}"

    _set_display(user_ratings=False)
    assert _slugs(client, query) == author_ratings

    _set_display(user_ratings=True)
    assert _slugs(client, query) == user_ratings


@pytest.mark.parametrize(
    "query,expected",
    [
        ("starting_position=CROUCH", {R}),
        ("starting_position=STAND", {V, P}),
        ("starting_position=%20SIT%20", {S}),
        ("starting_position=LAYDOWN", set()),
        ("drying=SLOW", {R}),
        ("drying=FAST", {P}),
        ("has_video=yes", {S}),
        ("has_video=YES", {S}),
        ("has_video=no", {V, R, P}),
        ("has_video=any", ALL),
    ],
)
def test_position_drying_and_video_filters(client, lines, query, expected):
    assert _slugs(client, query) == expected


@pytest.mark.parametrize(
    "query,expected",
    [
        # Lines without an FA year never match a year bound.
        ("fa_year_from=2015", {S}),
        ("fa_year_to=2015", {R}),
        ("fa_year_from=2010&fa_year_to=2024", {S, R}),
        ("fa_year_from=2024&fa_year_to=2024", {S}),
        ("fa_year_from=2011&fa_year_to=2023", set()),
        ("fa_year_from=1900", {S, R}),
    ],
)
def test_fa_year_bounds_only_match_lines_with_a_year(client, lines, query, expected):
    assert _slugs(client, query) == expected


def test_fa_year_bounds_match_lines_with_an_exact_fa_date(client, lines):
    _new_line(
        "Dated Line",
        "shark-attack",
        type=LineTypeEnum.BOULDER,
        grade_scale="FB",
        author_grade_value=10,
        user_grade_value=10,
        starting_position=StartingPositionEnum.STAND,
        fa_date=datetime.date(2018, 5, 1),
    )
    db.session.commit()
    assert _slugs(client, "fa_year_from=2018&fa_year_to=2018") == {"dated-line"}
    assert _slugs(client, "fa_year_from=2015") == {S, "dated-line"}
    assert _slugs(client, "fa_year_to=2017") == {R}


@pytest.mark.parametrize(
    "bools,expected",
    [
        ("roof", {R}),
        ("roof,crimps", {R}),
        ("overhang,sloper", {S}),
        ("roof,sloper", set()),
        (",%20roof%20,,", {R}),
        ("", ALL),
    ],
)
def test_required_bools_must_all_be_true(client, lines, bools, expected):
    assert _slugs(client, f"required_bools={bools}") == expected


def test_filters_combine_with_and(client, lines):
    _set_display(user_grades=False)
    query = "line_type=BOULDER&grade_scale=FB&min_grade=0&max_grade=30&has_video=no&starting_position=CROUCH"
    assert _slugs(client, query) == {R}
    assert _slugs(client, query + "&fa_year_from=2020") == set()


@pytest.fixture
def member_ascent(lines):
    member = User.find_by_email("member@localcrag.invalid.org")
    ascent = Ascent()
    ascent.line_id = Line.get_id_by_slug(R)
    ascent.created_by_id = member.id
    ascent.flash = False
    ascent.fa = False
    ascent.soft = False
    ascent.hard = False
    ascent.with_kneepad = False
    ascent.grade_value = 21
    ascent.rating = 4
    ascent.year = 2025
    ascent.ascent_date = "2025-01-01"
    db.session.add(ascent)
    db.session.commit()


@pytest.mark.parametrize(
    "token_fixture,climbed,not_climbed",
    [
        # Anonymous visitors have no ticks: "climbed" matches nothing, "not climbed" everything.
        (None, set(), ALL),
        # The admin owns the seed ascent on super-spreader.
        ("admin_token", {S}, ALL - {S}),
        ("member_token", {R}, ALL - {R}),
        ("user_token", set(), ALL),
    ],
)
def test_climb_filter_uses_the_session_users_ascents(
    client, member_ascent, request, token_fixture, climbed, not_climbed
):
    token = request.getfixturevalue(token_fixture) if token_fixture else None

    assert _slugs(client, "climb_filter=climbed", token) == climbed
    assert _slugs(client, "climb_filter=not_climbed", token) == not_climbed
    assert _slugs(client, "climb_filter=ANY", token) == ALL
