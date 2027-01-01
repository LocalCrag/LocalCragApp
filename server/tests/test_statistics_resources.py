import datetime

from extensions import db
from models.area import Area
from models.ascent import Ascent
from models.enums.line_type_enum import LineTypeEnum
from models.enums.publication_status_enum import PublicationStatusEnum
from models.enums.starting_position_enum import StartingPositionEnum
from models.line import Line
from models.user import User


def _add_user(email, activated):
    user = User()
    user.email = email
    user.firstname = "Count"
    user.lastname = "Check"
    user.password = User.generate_hash("secret")
    user.activated = activated
    db.session.add(user)
    db.session.commit()
    return user


def test_sidebar_user_count_includes_unactivated_users(client):
    rows_before = User.query.count()
    _add_user("pending-count@localcrag.invalid.org", activated=False)
    _add_user("activated-count@localcrag.invalid.org", activated=True)

    assert User.get_user_count() == rows_before + 2

    rv = client.get("/api/statistics/instance")
    assert rv.status_code == 200
    assert rv.json["totals"]["totalUsers"] == rows_before + 2


def test_successful_get_instance_statistics(client):
    rv = client.get("/api/statistics/instance")
    assert rv.status_code == 200
    res = rv.json
    assert "totals" in res
    assert "totalAscents" in res["totals"]
    assert "ascentsLastWeek" in res["totals"]
    assert "totalLines" in res["totals"]
    assert "totalUsers" in res["totals"]
    assert isinstance(res["hardestAscentsLastMonth"], list)
    assert isinstance(res["latestFirstAscents"], list)
    assert "newestLines" not in res
    assert res["totals"]["totalAscents"] >= 1
    assert res["totals"]["totalLines"] >= 1
    assert res["totals"]["totalUsers"] >= 1

    # Sidebar ascent popovers (#1186) need location + ascent detail fields
    for ascent in res["hardestAscentsLastMonth"] + res["latestFirstAscents"]:
        assert "crag" in ascent and ascent["crag"] is not None
        assert "sector" in ascent and ascent["sector"] is not None
        assert "area" in ascent and ascent["area"] is not None
        assert "rating" in ascent
        assert "fa" in ascent
        assert "withKneepad" in ascent
        assert "comment" in ascent
        assert "date" in ascent or "year" in ascent


def _line_with_ascent(name, grade, ascent_date, created_by_id):
    line = Line()
    line.name = name
    line.type = LineTypeEnum.BOULDER
    line.area_id = Area.get_id_by_slug("shark-attack")
    line.grade_scale = "FB"
    line.author_grade_value = grade
    line.user_grade_value = grade
    line.starting_position = StartingPositionEnum.STAND
    db.session.add(line)
    db.session.flush()

    ascent = Ascent()

    ascent.rating = 3
    ascent.grade_value = grade
    ascent.date = ascent_date
    ascent.ascent_date = ascent_date
    ascent.created_by_id = created_by_id
    ascent.line_id = line.id
    db.session.add(ascent)
    return line


def test_hardest_ascents_last_month_tie_breaks_on_newest_date(client):
    """Cutoff grade keeps the newest climb, and a harder grade still ranks above it."""
    today = datetime.date.today()
    admin_id = User.find_by_email("admin@localcrag.invalid.org").id

    # Insert the older tied climb last so id order cannot accidentally match date order.
    for name, grade, days_ago in (
        ("Rank High Newer", 30, 2),
        ("Rank High Older", 30, 12),
        ("Rank Mid", 20, 5),
        ("Rank Low Newer", 10, 1),
        ("Rank Low Middle", 10, 8),
        ("Rank Outside Window", 99, 40),
        ("Rank Low Older", 10, 20),
    ):
        _line_with_ascent(name, grade, today - datetime.timedelta(days=days_ago), admin_id)
    db.session.commit()

    rv = client.get("/api/statistics/instance")
    assert rv.status_code == 200
    names = [ascent["line"]["name"] for ascent in rv.json["hardestAscentsLastMonth"]]
    assert names == [
        "Rank High Newer",
        "Rank High Older",
        "Rank Mid",
        "Rank Low Newer",
        "Rank Low Middle",
    ]


def test_instance_statistics_excludes_secret_lines(client, moderator_token):
    line = Line.query.filter(Line.publication_status == PublicationStatusEnum.PUBLISHED).first()
    assert line is not None

    rv_before = client.get("/api/statistics/instance")
    total_lines_before = rv_before.json["totals"]["totalLines"]

    line.secret = True
    db.session.add(line)
    db.session.commit()

    rv = client.get("/api/statistics/instance")
    assert rv.status_code == 200
    assert rv.json["totals"]["totalLines"] == total_lines_before - 1

    rv_secret = client.get("/api/statistics/instance", token=moderator_token)
    assert rv_secret.status_code == 200
    assert rv_secret.json["totals"]["totalLines"] == total_lines_before


def test_successful_get_completion(client):
    admin_id = User.find_by_email("admin@localcrag.invalid.org").id
    ascent = Ascent.query.filter(Ascent.created_by_id == admin_id).all()[0]

    rv = client.get(f"/api/statistics/completion?min_grade=0&max_grade=28&user_id={admin_id}")
    assert rv.status_code == 200
    res = rv.json
    assert res["areas"][str(ascent.area_id)]["ascents"] == 1
    assert res["areas"][str(ascent.area_id)]["totalLines"] == 2
    assert res["sectors"][str(ascent.sector_id)]["ascents"] == 1
    assert res["sectors"][str(ascent.sector_id)]["totalLines"] == 2
    assert res["crags"][str(ascent.crag_id)]["ascents"] == 1
    assert res["crags"][str(ascent.crag_id)]["totalLines"] == 2


def test_successful_get_empty_grade_filtered_completion(client):
    admin_id = User.find_by_email("admin@localcrag.invalid.org").id

    rv = client.get(f"/api/statistics/completion?min_grade=28&max_grade=28&user_id={admin_id}")
    assert rv.status_code == 200
    res = rv.json
    assert not res["areas"]
    assert not res["sectors"]
    assert not res["crags"]


def test_successful_get_empty_user_filtered_completion(client):
    member_id = User.find_by_email("member@localcrag.invalid.org").id

    rv = client.get(f"/api/statistics/completion?min_grade=28&max_grade=28&user_id={member_id}")
    assert rv.status_code == 200
    res = rv.json
    assert not res["areas"]
    assert not res["sectors"]
    assert not res["crags"]


def _add_unticked_sport_line(area_id):
    line = Line()
    line.name = "Unticked sport route"
    line.type = LineTypeEnum.SPORT
    line.area_id = area_id
    line.author_rating = 3
    line.user_rating = 3
    line.grade_scale = "UIAA"
    line.author_grade_value = 10
    line.user_grade_value = 10
    line.starting_position = StartingPositionEnum.STAND
    db.session.add(line)
    db.session.commit()
    return line


def _assert_completion(res, ascent, ascents, total_lines):
    for level, spot_id in (("areas", ascent.area_id), ("sectors", ascent.sector_id), ("crags", ascent.crag_id)):
        assert res[level][str(spot_id)] == {"ascents": ascents, "totalLines": total_lines}


def test_completion_line_type_filter_applies_to_ascents(client):
    admin_id = User.find_by_email("admin@localcrag.invalid.org").id
    ascent = Ascent.query.filter(Ascent.created_by_id == admin_id).one()
    assert Line.find_by_id(ascent.line_id).type == LineTypeEnum.BOULDER
    _add_unticked_sport_line(ascent.area_id)

    rv = client.get(f"/api/statistics/completion?line_type=SPORT&user_id={admin_id}")
    assert rv.status_code == 200
    _assert_completion(rv.json, ascent, ascents=0, total_lines=1)

    rv = client.get(f"/api/statistics/completion?line_type=BOULDER&user_id={admin_id}")
    assert rv.status_code == 200
    _assert_completion(rv.json, ascent, ascents=1, total_lines=2)


def test_completion_grade_scale_filter_applies_to_ascents(client):
    admin_id = User.find_by_email("admin@localcrag.invalid.org").id
    ascent = Ascent.query.filter(Ascent.created_by_id == admin_id).one()
    _add_unticked_sport_line(ascent.area_id)

    rv = client.get(f"/api/statistics/completion?line_type=SPORT&grade_scale=UIAA&user_id={admin_id}")
    assert rv.status_code == 200
    _assert_completion(rv.json, ascent, ascents=0, total_lines=1)

    rv = client.get(f"/api/statistics/completion?line_type=BOULDER&grade_scale=FB&user_id={admin_id}")
    assert rv.status_code == 200
    _assert_completion(rv.json, ascent, ascents=1, total_lines=2)


def test_completion_ignores_ascents_of_archived_lines(client):
    admin_id = User.find_by_email("admin@localcrag.invalid.org").id
    ascent = Ascent.query.filter(Ascent.created_by_id == admin_id).one()
    line = Line.find_by_id(ascent.line_id)
    line.publication_status = PublicationStatusEnum.ARCHIVED
    db.session.add(line)
    db.session.commit()

    rv = client.get(f"/api/statistics/completion?user_id={admin_id}")
    assert rv.status_code == 200
    _assert_completion(rv.json, ascent, ascents=0, total_lines=1)


def test_completion_excludes_closed_lines_by_default(client):
    admin_id = User.find_by_email("admin@localcrag.invalid.org").id
    ascent = Ascent.query.filter(Ascent.created_by_id == admin_id).first()
    assert ascent is not None

    line = Line.find_by_id(ascent.line_id)
    line.closed = True
    db.session.add(line)
    db.session.commit()

    rv = client.get(f"/api/statistics/completion?min_grade=0&max_grade=28&user_id={admin_id}")
    assert rv.status_code == 200
    res = rv.json
    assert res["areas"][str(ascent.area_id)]["ascents"] == 0
    assert res["areas"][str(ascent.area_id)]["totalLines"] == 1
    assert res["sectors"][str(ascent.sector_id)]["ascents"] == 0
    assert res["sectors"][str(ascent.sector_id)]["totalLines"] == 1
    assert res["crags"][str(ascent.crag_id)]["ascents"] == 0
    assert res["crags"][str(ascent.crag_id)]["totalLines"] == 1


def test_completion_can_include_closed_lines(client):
    admin_id = User.find_by_email("admin@localcrag.invalid.org").id
    ascent = Ascent.query.filter(Ascent.created_by_id == admin_id).first()
    assert ascent is not None

    line = Line.find_by_id(ascent.line_id)
    line.closed = True
    db.session.add(line)
    db.session.commit()

    rv = client.get(f"/api/statistics/completion?min_grade=0&max_grade=28&include_closed=1&user_id={admin_id}")
    assert rv.status_code == 200
    res = rv.json
    assert res["areas"][str(ascent.area_id)]["ascents"] == 1
    assert res["areas"][str(ascent.area_id)]["totalLines"] == 2
    assert res["sectors"][str(ascent.sector_id)]["ascents"] == 1
    assert res["sectors"][str(ascent.sector_id)]["totalLines"] == 2
    assert res["crags"][str(ascent.crag_id)]["ascents"] == 1
    assert res["crags"][str(ascent.crag_id)]["totalLines"] == 2


def test_completion_excludes_closed_parent_spots_by_default(client):
    admin_id = User.find_by_email("admin@localcrag.invalid.org").id
    ascent = Ascent.query.filter(Ascent.created_by_id == admin_id).first()
    assert ascent is not None

    area = Area.find_by_id(ascent.area_id)
    area.closed = True
    db.session.add(area)
    db.session.commit()

    rv = client.get(f"/api/statistics/completion?min_grade=0&max_grade=28&user_id={admin_id}")
    assert rv.status_code == 200
    res = rv.json
    assert str(ascent.area_id) not in res["areas"]
    assert str(ascent.sector_id) not in res["sectors"]
    assert str(ascent.crag_id) not in res["crags"]
