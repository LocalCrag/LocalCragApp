import datetime

from extensions import db
from models.ascent import Ascent
from models.instance_settings import InstanceSettings
from models.line import Line
from models.user import User


def _ascent(line: Line):
    ascent = Ascent()
    ascent.grade_value = line.user_grade_value
    # Ascent ratings are required; a line without a community rating still gets a valid tick.
    ascent.rating = line.user_rating if line.user_rating is not None else 3
    ascent.date = "2024-04-16"
    ascent.ascent_date = "2024-04-16"
    ascent.created_by_id = User.find_by_email("admin@localcrag.invalid.org").id
    ascent.line_id = line.id
    db.session.add(ascent)
    db.session.flush()


def _settings(**flags):
    settings = InstanceSettings.return_it()
    for name, value in flags.items():
        setattr(settings, name, value)
    db.session.add(settings)
    db.session.flush()
    return settings


def test_rating_controversies_require_a_moderator(client, user_token):
    anonymous = client.get("/api/rating-controversies")
    assert anonymous.status_code == 401

    denied = client.get("/api/rating-controversies", token=user_token)
    assert denied.status_code == 401


def test_grade_mismatch_without_an_ascent_is_excluded(client, moderator_token):
    vessel = Line.find_by_slug("the-vessel")
    vessel.user_grade_value = vessel.author_grade_value + 6
    db.session.flush()

    rv = client.get("/api/rating-controversies?kind=grade", token=moderator_token)
    assert rv.status_code == 200, rv.json
    assert "the-vessel" not in {item["slug"] for item in rv.json["items"]}


def test_lists_grade_and_rating_controversies_separately(client, moderator_token):
    vessel = Line.find_by_slug("the-vessel")
    vessel.user_grade_value = vessel.author_grade_value + 6
    db.session.flush()
    _ascent(vessel)

    grades = client.get("/api/rating-controversies?kind=grade&minAscents=1", token=moderator_token)
    assert grades.status_code == 200, grades.json
    assert grades.json["kind"] == "grade"
    assert grades.json["compareGrades"] is True
    assert grades.json["compareRatings"] is True
    grade_slugs = {item["slug"]: item for item in grades.json["items"]}
    assert grade_slugs["the-vessel"]["gradeDiffers"] is True
    assert grade_slugs["the-vessel"]["ascentCount"] >= 1
    assert grade_slugs["the-vessel"]["crag"]["slug"]
    assert "super-spreader" not in grade_slugs

    ratings = client.get("/api/rating-controversies?kind=rating&minAscents=1", token=moderator_token)
    rating_slugs = {item["slug"]: item for item in ratings.json["items"]}
    assert rating_slugs["super-spreader"]["ratingDiffers"] is True
    assert rating_slugs["super-spreader"]["ascentCount"] >= 1
    assert "the-vessel" not in rating_slugs

    default = client.get("/api/rating-controversies", token=moderator_token)
    assert default.json["kind"] == "grade"


def test_missing_author_rating_is_not_a_controversy(client, moderator_token):
    vessel = Line.find_by_slug("the-vessel")
    vessel.author_rating = None
    vessel.user_rating = 4
    db.session.flush()
    _ascent(vessel)

    rv = client.get("/api/rating-controversies?kind=rating", token=moderator_token)
    assert rv.status_code == 200
    assert "the-vessel" not in {item["slug"] for item in rv.json["items"]}


def test_null_rating_counts_as_a_difference(client, moderator_token):
    vessel = Line.find_by_slug("the-vessel")
    vessel.user_rating = None
    db.session.flush()
    _ascent(vessel)

    rv = client.get("/api/rating-controversies?kind=rating&minAscents=1", token=moderator_token)
    assert rv.status_code == 200
    by_slug = {item["slug"]: item for item in rv.json["items"]}
    assert by_slug["the-vessel"]["ratingDiffers"] is True
    assert by_slug["the-vessel"]["userRating"] is None


def test_only_compares_fields_still_shown_as_author_values(client, moderator_token):
    vessel = Line.find_by_slug("the-vessel")
    vessel.user_grade_value = vessel.author_grade_value + 4
    vessel.user_rating = vessel.author_rating
    spreader = Line.find_by_slug("super-spreader")
    assert spreader.author_rating != spreader.user_rating
    db.session.flush()
    _ascent(vessel)

    _settings(display_user_grades=True, display_user_ratings=False)
    ratings_only = client.get("/api/rating-controversies?kind=rating&minAscents=1", token=moderator_token)
    assert ratings_only.status_code == 200
    assert ratings_only.json["compareGrades"] is False
    assert ratings_only.json["compareRatings"] is True
    slugs = {item["slug"] for item in ratings_only.json["items"]}
    assert "super-spreader" in slugs
    assert "the-vessel" not in slugs

    _settings(display_user_grades=False, display_user_ratings=True)
    grades_only = client.get("/api/rating-controversies?kind=grade&minAscents=1", token=moderator_token)
    assert grades_only.json["compareGrades"] is True
    assert grades_only.json["compareRatings"] is True
    slugs = {item["slug"] for item in grades_only.json["items"]}
    assert "the-vessel" in slugs
    assert "super-spreader" not in slugs
    stars = client.get("/api/rating-controversies?kind=rating&minAscents=1", token=moderator_token)
    assert "super-spreader" in {item["slug"] for item in stars.json["items"]}


def test_hidden_when_community_values_are_what_the_topo_shows(client, moderator_token):
    _settings(display_user_grades=True, display_user_ratings=True)
    rv = client.get("/api/rating-controversies", token=moderator_token)
    assert rv.status_code == 200
    assert rv.json["items"] == []
    assert rv.json["hasNext"] is False
    assert rv.json["compareGrades"] is False
    assert rv.json["compareRatings"] is False
    assert rv.json["compareFa"] is True
    assert rv.json["kind"] == "fa"


def test_min_ascents_filters_lines(client, moderator_token):
    included = client.get("/api/rating-controversies?kind=rating&minAscents=1", token=moderator_token)
    assert "super-spreader" in {item["slug"] for item in included.json["items"]}

    default = client.get("/api/rating-controversies?kind=rating", token=moderator_token)
    assert "super-spreader" not in {item["slug"] for item in default.json["items"]}

    excluded = client.get("/api/rating-controversies?kind=rating&minAscents=2", token=moderator_token)
    assert excluded.status_code == 200
    assert "super-spreader" not in {item["slug"] for item in excluded.json["items"]}

    invalid = client.get("/api/rating-controversies?minAscents=4", token=moderator_token)
    assert invalid.status_code == 400


def test_rejects_invalid_kind(client, moderator_token):
    rv = client.get("/api/rating-controversies?kind=both", token=moderator_token)
    assert rv.status_code == 400


def test_rejects_invalid_pagination(client, moderator_token):
    rv = client.get("/api/rating-controversies?page=0", token=moderator_token)
    assert rv.status_code == 400


def _slugs(response):
    return {item["slug"] for item in response.json["items"]}


def test_orders_by_gap_then_ascent_count(client, moderator_token):
    vessel = Line.find_by_slug("the-vessel")
    spreader = Line.find_by_slug("super-spreader")
    vessel.user_grade_value = vessel.author_grade_value + 4
    spreader.user_grade_value = spreader.author_grade_value + 4
    db.session.flush()
    _ascent(vessel)
    second = Ascent()
    second.grade_value = vessel.user_grade_value
    second.rating = vessel.user_rating
    second.date = "2024-04-17"
    second.ascent_date = "2024-04-17"
    second.created_by_id = User.find_by_email("member@localcrag.invalid.org").id
    second.line_id = vessel.id
    db.session.add(second)
    db.session.flush()

    def positions():
        rv = client.get("/api/rating-controversies?kind=grade&minAscents=1&per_page=50", token=moderator_token)
        assert rv.status_code == 200, rv.json
        slugs = [item["slug"] for item in rv.json["items"]]
        return slugs.index("the-vessel"), slugs.index("super-spreader")

    vessel_at, spreader_at = positions()
    assert vessel_at < spreader_at

    spreader.user_grade_value = spreader.author_grade_value + 8
    db.session.flush()
    vessel_at, spreader_at = positions()
    assert spreader_at < vessel_at


def test_dismissed_grade_stays_hidden_while_the_gap_is_unchanged(client, moderator_token, user_token):
    vessel = Line.find_by_slug("the-vessel")
    vessel.user_grade_value = vessel.author_grade_value + 6
    db.session.flush()
    _ascent(vessel)

    denied = client.post(
        f"/api/rating-controversies/{vessel.id}",
        token=user_token,
        json={"kind": "grade"},
    )
    assert denied.status_code == 401

    dismissed = client.post(
        f"/api/rating-controversies/{vessel.id}",
        token=moderator_token,
        json={"kind": "grade"},
    )
    assert dismissed.status_code == 200, dismissed.json
    assert dismissed.json["gap"] == 6
    hidden = client.get("/api/rating-controversies?kind=grade&minAscents=1", token=moderator_token)
    assert "the-vessel" not in _slugs(hidden)

    vessel.author_grade_value += 1
    vessel.user_grade_value += 1
    db.session.flush()
    still_hidden = client.get("/api/rating-controversies?kind=grade&minAscents=1", token=moderator_token)
    assert "the-vessel" not in _slugs(still_hidden)

    vessel.user_grade_value = vessel.author_grade_value + 4
    db.session.flush()
    shown = client.get("/api/rating-controversies?kind=grade&minAscents=1", token=moderator_token)
    assert "the-vessel" in _slugs(shown)


def test_dismissed_rating_returns_when_the_gap_changes(client, moderator_token):
    spreader = Line.find_by_slug("super-spreader")
    dismissed = client.post(
        f"/api/rating-controversies/{spreader.id}",
        token=moderator_token,
        json={"kind": "rating"},
    )
    assert dismissed.status_code == 200, dismissed.json
    assert dismissed.json["gap"] == spreader.user_rating - spreader.author_rating
    hidden = client.get("/api/rating-controversies?kind=rating&minAscents=1", token=moderator_token)
    assert "super-spreader" not in _slugs(hidden)

    spreader.author_rating -= 1
    spreader.user_rating -= 1
    db.session.flush()
    still_hidden = client.get("/api/rating-controversies?kind=rating&minAscents=1", token=moderator_token)
    assert "super-spreader" not in _slugs(still_hidden)

    spreader.user_rating -= 1
    db.session.flush()
    shown = client.get("/api/rating-controversies?kind=rating&minAscents=1", token=moderator_token)
    assert "super-spreader" in _slugs(shown)


def test_missing_community_rating_is_its_own_gap(client, moderator_token):
    vessel = Line.find_by_slug("the-vessel")
    vessel.user_rating = None
    db.session.flush()
    _ascent(vessel)

    dismissed = client.post(
        f"/api/rating-controversies/{vessel.id}",
        token=moderator_token,
        json={"kind": "rating"},
    )
    assert dismissed.status_code == 200, dismissed.json
    assert dismissed.json["gap"] is None
    hidden = client.get("/api/rating-controversies?kind=rating&minAscents=1", token=moderator_token)
    assert "the-vessel" not in _slugs(hidden)

    vessel.user_rating = 4
    db.session.flush()
    shown = client.get("/api/rating-controversies?kind=rating&minAscents=1", token=moderator_token)
    assert "the-vessel" in _slugs(shown)


def test_dismiss_rejects_a_line_that_does_not_differ(client, moderator_token):
    vessel = Line.find_by_slug("the-vessel")
    rv = client.post(
        f"/api/rating-controversies/{vessel.id}",
        token=moderator_token,
        json={"kind": "grade"},
    )
    assert rv.status_code == 400
    invalid = client.post(
        f"/api/rating-controversies/{vessel.id}",
        token=moderator_token,
        json={"kind": "both"},
    )
    assert invalid.status_code == 400


def test_reset_clears_dismissals_for_an_admin(client, moderator_token, admin_token):
    vessel = Line.find_by_slug("the-vessel")
    vessel.user_grade_value = vessel.author_grade_value + 6
    db.session.flush()
    _ascent(vessel)
    client.post(
        f"/api/rating-controversies/{vessel.id}",
        token=moderator_token,
        json={"kind": "grade"},
    )

    refused = client.post("/api/rating-controversies/reset", token=moderator_token, json={"confirmation": "RESTART"})
    assert refused.status_code == 401
    wrong = client.post("/api/rating-controversies/reset", token=admin_token, json={"confirmation": "no"})
    assert wrong.status_code == 400
    still_hidden = client.get("/api/rating-controversies?kind=grade&minAscents=1", token=moderator_token)
    assert "the-vessel" not in _slugs(still_hidden)

    reset = client.post("/api/rating-controversies/reset", token=admin_token, json={"confirmation": "RESTART"})
    assert reset.status_code == 200, reset.json
    assert reset.json["restarted"] is True
    shown = client.get("/api/rating-controversies?kind=grade&minAscents=1", token=moderator_token)
    assert "the-vessel" in _slugs(shown)


def _fa(line, email, ascent_date, year=None):
    ascent = Ascent()
    ascent.fa = True
    ascent.grade_value = line.author_grade_value
    ascent.rating = line.author_rating
    ascent.year = year
    ascent.date = None if year else ascent_date
    ascent.ascent_date = ascent_date
    ascent.created_by_id = User.find_by_email(email).id
    ascent.line_id = line.id
    db.session.add(ascent)
    db.session.flush()
    return ascent


def test_single_fa_log_is_not_a_controversy(client, moderator_token):
    rv = client.get("/api/rating-controversies?kind=fa", token=moderator_token)
    assert rv.status_code == 200, rv.json
    assert rv.json["kind"] == "fa"
    assert rv.json["compareFa"] is True
    assert "super-spreader" not in _slugs(rv)


def test_lists_multiple_fa_logs_oldest_first(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    _fa(line, "member@localcrag.invalid.org", "2020-01-01")
    _fa(line, "admin@localcrag.invalid.org", "2021-01-01", year=2021)

    rv = client.get("/api/rating-controversies?kind=fa", token=moderator_token)
    assert rv.status_code == 200, rv.json
    by_slug = {item["slug"]: item for item in rv.json["items"]}
    logs = by_slug["the-vessel"]["faLogs"]
    assert [log["slug"] for log in logs] == ["member-member", "admin-admin"]
    assert logs[0]["date"] == "2020-01-01"
    assert logs[0]["year"] is None
    assert logs[1]["year"] == 2021
    assert logs[1]["date"] is None
    assert logs[0]["firstname"] == "member"


def test_orders_lines_with_more_fa_logs_first(client, moderator_token):
    vessel = Line.find_by_slug("the-vessel")
    spreader = Line.find_by_slug("super-spreader")
    _fa(vessel, "member@localcrag.invalid.org", "2020-01-01")
    _fa(vessel, "admin@localcrag.invalid.org", "2021-01-01")
    _fa(spreader, "member@localcrag.invalid.org", "2020-02-01")
    _fa(spreader, "user@localcrag.invalid.org", "2020-03-01")

    rv = client.get("/api/rating-controversies?kind=fa&per_page=50", token=moderator_token)
    slugs = [item["slug"] for item in rv.json["items"]]
    assert slugs.index("super-spreader") < slugs.index("the-vessel")


def test_accepted_shared_fa_stays_hidden_until_the_climber_set_changes(client, moderator_token, user_token):
    line = Line.find_by_slug("super-spreader")
    member = _fa(line, "member@localcrag.invalid.org", "2020-02-01")

    denied = client.post(
        f"/api/rating-controversies/{line.id}",
        token=user_token,
        json={"kind": "fa"},
    )
    assert denied.status_code == 401

    accepted = client.post(
        f"/api/rating-controversies/{line.id}",
        token=moderator_token,
        json={"kind": "fa"},
    )
    assert accepted.status_code == 200, accepted.json
    assert accepted.json["dismissed"] is True
    assert accepted.json["kind"] == "fa"
    hidden = client.get("/api/rating-controversies?kind=fa", token=moderator_token)
    assert "super-spreader" not in _slugs(hidden)

    member.date = "2022-05-01"
    member.ascent_date = "2022-05-01"
    db.session.flush()
    still_hidden = client.get("/api/rating-controversies?kind=fa", token=moderator_token)
    assert "super-spreader" not in _slugs(still_hidden)

    _fa(line, "user@localcrag.invalid.org", "2023-01-01")
    shown = client.get("/api/rating-controversies?kind=fa", token=moderator_token)
    assert "super-spreader" in _slugs(shown)
    logs = {item["slug"]: item for item in shown.json["items"]}["super-spreader"]["faLogs"]
    assert len(logs) == 3


def test_accepted_shared_fa_hides_again_when_the_set_returns(client, moderator_token):
    """Dropping back to a previously accepted pair keeps that acceptance."""
    line = Line.find_by_slug("super-spreader")
    _fa(line, "member@localcrag.invalid.org", "2020-02-01")
    accepted = client.post(
        f"/api/rating-controversies/{line.id}",
        token=moderator_token,
        json={"kind": "fa"},
    )
    assert accepted.status_code == 200, accepted.json
    extra = _fa(line, "user@localcrag.invalid.org", "2020-03-01")
    shown = client.get("/api/rating-controversies?kind=fa", token=moderator_token)
    assert "super-spreader" in _slugs(shown)

    db.session.delete(extra)
    db.session.flush()
    hidden = client.get("/api/rating-controversies?kind=fa", token=moderator_token)
    assert "super-spreader" not in _slugs(hidden)


def test_accept_rejects_a_single_fa_log(client, moderator_token):
    line = Line.find_by_slug("super-spreader")
    rv = client.post(
        f"/api/rating-controversies/{line.id}",
        token=moderator_token,
        json={"kind": "fa"},
    )
    assert rv.status_code == 400


def test_fa_controversies_are_hidden_in_gym_mode(client, moderator_token):
    _settings(gym_mode=True)
    line = Line.find_by_slug("super-spreader")
    _fa(line, "member@localcrag.invalid.org", "2020-02-01")

    rv = client.get("/api/rating-controversies?kind=fa", token=moderator_token)
    assert rv.status_code == 200, rv.json
    assert rv.json["compareFa"] is False
    assert rv.json["kind"] is None
    assert rv.json["items"] == []

    refused = client.post(
        f"/api/rating-controversies/{line.id}",
        token=moderator_token,
        json={"kind": "fa"},
    )
    assert refused.status_code == 400


def test_same_year_log_is_not_earlier_than_the_topo_year(client, moderator_token):
    rv = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert rv.status_code == 200, rv.json
    assert rv.json["kind"] == "fa-date"
    assert rv.json["compareFa"] is True
    assert "super-spreader" not in _slugs(rv)
    assert rv.json["items"] == [] or all(item["faLogs"] == [] for item in rv.json["items"])


def test_lists_the_line_when_an_fa_log_predates_the_topo_date(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    line.fa_date = datetime.date(2020, 6, 1)
    line.fa_name = "Topo Author"
    db.session.flush()
    _fa(line, "member@localcrag.invalid.org", "2019-03-04")
    _fa(line, "admin@localcrag.invalid.org", "2018-01-01", year=2018)
    _fa(line, "user@localcrag.invalid.org", "2021-01-01")

    rv = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert rv.status_code == 200, rv.json
    items = [item for item in rv.json["items"] if item["slug"] == "the-vessel"]
    assert len(items) == 1
    row = items[0]
    assert row["faLogs"] == []
    assert row["authorFaDate"] == "2020-06-01"
    assert row["authorFaYear"] is None
    assert row["authorFaName"] == "Topo Author"
    assert row["earliestFaYear"] == 2018
    assert row["earliestFaDate"] is None

    shared = client.get("/api/rating-controversies?kind=fa", token=moderator_token)
    assert "the-vessel" in _slugs(shared)
    default = client.get("/api/rating-controversies", token=moderator_token)
    assert default.json["kind"] == "grade"


def test_exact_date_inside_the_topo_year_is_earlier(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    line.fa_date = datetime.date(2020, 6, 1)
    db.session.flush()
    _fa(line, "member@localcrag.invalid.org", "2020-05-31")

    rv = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    row = {item["slug"]: item for item in rv.json["items"]}["the-vessel"]
    assert row["earliestFaDate"] == "2020-05-31"
    assert row["earliestFaYear"] is None
    assert row["faLogs"] == []


def test_year_only_log_in_the_topo_date_year_is_not_earlier(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    line.fa_date = datetime.date(2020, 6, 1)
    db.session.flush()
    _fa(line, "member@localcrag.invalid.org", "2020-01-01", year=2020)

    rv = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert "the-vessel" not in _slugs(rv)


def test_log_in_the_same_year_as_a_year_only_topo_date_is_not_earlier(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    line.fa_year = 2020
    db.session.flush()
    _fa(line, "member@localcrag.invalid.org", "2020-01-02")

    rv = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert "the-vessel" not in _slugs(rv)


def test_log_before_a_year_only_topo_date_lists_the_line(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    line.fa_year = 2020
    line.fa_name = "Topo Author"
    db.session.flush()
    _fa(line, "member@localcrag.invalid.org", "2019-11-02")

    rv = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    row = {item["slug"]: item for item in rv.json["items"]}["the-vessel"]
    assert row["authorFaYear"] == 2020
    assert row["authorFaDate"] is None
    assert row["earliestFaDate"] == "2019-11-02"
    assert row["faLogs"] == []


def test_a_line_without_a_topo_date_is_not_listed(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    _fa(line, "member@localcrag.invalid.org", "1990-01-01")

    rv = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert "the-vessel" not in _slugs(rv)


def test_an_earlier_ascent_that_is_not_an_fa_is_not_listed(client, moderator_token):
    line = Line.find_by_slug("the-vessel")
    line.fa_date = datetime.date(2020, 6, 1)
    db.session.flush()
    ascent = _fa(line, "member@localcrag.invalid.org", "2010-01-01")
    ascent.fa = False
    db.session.flush()

    rv = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert "the-vessel" not in _slugs(rv)


def test_orders_lines_with_the_oldest_early_log_first(client, moderator_token):
    vessel = Line.find_by_slug("the-vessel")
    spreader = Line.find_by_slug("super-spreader")
    vessel.fa_date = datetime.date(2022, 1, 1)
    spreader.fa_date = datetime.date(2022, 1, 1)
    spreader.fa_year = None
    db.session.flush()
    _fa(vessel, "member@localcrag.invalid.org", "2021-06-01")
    _fa(spreader, "user@localcrag.invalid.org", "2015-01-01")

    rv = client.get("/api/rating-controversies?kind=fa-date&per_page=50", token=moderator_token)
    slugs = [item["slug"] for item in rv.json["items"]]
    assert slugs.index("super-spreader") < slugs.index("the-vessel")


def test_ignored_early_fa_stays_hidden_until_the_dates_change(client, moderator_token, user_token):
    line = Line.find_by_slug("the-vessel")
    line.fa_date = datetime.date(2020, 6, 1)
    db.session.flush()
    logged = _fa(line, "member@localcrag.invalid.org", "2019-03-04")

    denied = client.post(
        f"/api/rating-controversies/{line.id}",
        token=user_token,
        json={"kind": "fa-date"},
    )
    assert denied.status_code == 401

    ignored = client.post(
        f"/api/rating-controversies/{line.id}",
        token=moderator_token,
        json={"kind": "fa-date"},
    )
    assert ignored.status_code == 200, ignored.json
    assert ignored.json["kind"] == "fa-date"
    hidden = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert "the-vessel" not in _slugs(hidden)

    line.fa_name = "Renamed"
    db.session.flush()
    still_hidden = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert "the-vessel" not in _slugs(still_hidden)

    logged.date = "2019-04-01"
    logged.ascent_date = "2019-04-01"
    db.session.flush()
    shown = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert "the-vessel" in _slugs(shown)

    logged.date = "2019-03-04"
    logged.ascent_date = "2019-03-04"
    db.session.flush()
    hidden_again = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert "the-vessel" not in _slugs(hidden_again)

    line.fa_date = datetime.date(2020, 7, 1)
    db.session.flush()
    reopened = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert "the-vessel" in _slugs(reopened)


def test_ignore_rejects_a_line_that_is_not_earlier(client, moderator_token):
    line = Line.find_by_slug("super-spreader")
    rv = client.post(
        f"/api/rating-controversies/{line.id}",
        token=moderator_token,
        json={"kind": "fa-date"},
    )
    assert rv.status_code == 400


def test_early_fa_lines_are_hidden_in_gym_mode(client, moderator_token):
    _settings(gym_mode=True)
    line = Line.find_by_slug("the-vessel")
    line.fa_date = datetime.date(2020, 6, 1)
    db.session.flush()
    _fa(line, "member@localcrag.invalid.org", "2019-03-04")

    rv = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert rv.status_code == 200, rv.json
    assert rv.json["compareFa"] is False
    assert rv.json["kind"] is None
    assert rv.json["items"] == []

    refused = client.post(
        f"/api/rating-controversies/{line.id}",
        token=moderator_token,
        json={"kind": "fa-date"},
    )
    assert refused.status_code == 400


def test_reset_clears_ignored_early_fa_lines(client, moderator_token, admin_token):
    line = Line.find_by_slug("the-vessel")
    line.fa_date = datetime.date(2020, 6, 1)
    db.session.flush()
    _fa(line, "member@localcrag.invalid.org", "2019-03-04")
    client.post(
        f"/api/rating-controversies/{line.id}",
        token=moderator_token,
        json={"kind": "fa-date"},
    )
    hidden = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert "the-vessel" not in _slugs(hidden)

    reset = client.post("/api/rating-controversies/reset", token=admin_token, json={"confirmation": "RESTART"})
    assert reset.status_code == 200, reset.json
    shown = client.get("/api/rating-controversies?kind=fa-date", token=moderator_token)
    assert "the-vessel" in _slugs(shown)


def test_reset_clears_accepted_shared_fas(client, moderator_token, admin_token):
    line = Line.find_by_slug("super-spreader")
    _fa(line, "member@localcrag.invalid.org", "2020-02-01")
    client.post(
        f"/api/rating-controversies/{line.id}",
        token=moderator_token,
        json={"kind": "fa"},
    )
    hidden = client.get("/api/rating-controversies?kind=fa", token=moderator_token)
    assert "super-spreader" not in _slugs(hidden)

    reset = client.post("/api/rating-controversies/reset", token=admin_token, json={"confirmation": "RESTART"})
    assert reset.status_code == 200, reset.json
    shown = client.get("/api/rating-controversies?kind=fa", token=moderator_token)
    assert "super-spreader" in _slugs(shown)
