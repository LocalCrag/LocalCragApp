from flask import current_app
from sqlalchemy import text

from extensions import db
from models.area import Area
from models.crag import Crag
from models.enums.line_type_enum import LineTypeEnum
from models.enums.starting_position_enum import StartingPositionEnum
from models.line import Line
from models.recent_search import RecentSearch
from models.secret_topo_entity import SecretTopoEntity
from models.user import User


def _enable_fuzzystrmatch():
    db.session.execute(text('create extension if not exists "fuzzystrmatch";'))


def test_successful_search(client):
    # All other placements for this statement do not seem to work well
    db.session.execute(text('create extension if not exists "fuzzystrmatch";'))

    rv = client.get("/api/search/superspread")
    assert rv.status_code == 200
    res = rv.json
    assert len(res) == 10
    assert res[0]["type"] == "LINE"
    assert res[0]["item"]["name"] == "Super-Spreader"
    assert isinstance(res[0]["item"]["id"], str)


def test_search_object_type_filter_line(client):
    # All other placements for this statement do not seem to work well
    db.session.execute(text('create extension if not exists "fuzzystrmatch";'))

    rv = client.get("/api/search/superspread?objectType=Line")
    assert rv.status_code == 200
    res = rv.json
    assert len(res) > 0
    assert all(item["type"] == "LINE" for item in res)


def test_search_object_type_invalid_value(client):
    # All other placements for this statement do not seem to work well
    db.session.execute(text('create extension if not exists "fuzzystrmatch";'))

    rv = client.get("/api/search/superspread?objectType=NotAType")
    assert rv.status_code == 400


def test_get_recent_searches(client, member_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    crag_id = str(Crag.get_id_by_slug("brione"))
    rv = client.post(
        "/api/account/recent-searches",
        token=member_token,
        json={"objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 204, rv.text

    rv = client.post(
        "/api/account/recent-searches",
        token=member_token,
        json={"objectType": "Crag", "objectId": crag_id},
    )
    assert rv.status_code == 204, rv.text

    # Ensure deterministic entries exist for this test.
    rv = client.get("/api/account/recent-searches", token=member_token)
    assert rv.status_code == 200, rv.text
    assert len(rv.json) >= 2
    assert {rv.json[0]["type"], rv.json[1]["type"]} == {"LINE", "CRAG"}


def test_create_recent_search(client, member_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    rv = client.post(
        "/api/account/recent-searches",
        token=member_token,
        json={"objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 204, rv.text

    # Read again
    rv = client.get("/api/account/recent-searches", token=member_token)
    assert rv.status_code == 200, rv.text
    assert len(rv.json) >= 1
    assert rv.json[0]["type"] == "LINE"
    assert rv.json[0]["item"]["id"] == line_id


def test_create_recent_search_rejects_invalid_payload(client, member_token):
    rv = client.post(
        "/api/account/recent-searches",
        token=member_token,
        json={"objectType": "Line"},
    )
    assert rv.status_code == 400, rv.text


def test_secret_line_excluded_from_search_for_anonymous(client, member_token):
    _enable_fuzzystrmatch()
    line = Line.find_by_slug("the-vessel")
    line.secret = True
    db.session.commit()
    assert db.session.get(SecretTopoEntity, line.id) is not None

    rv = client.get("/api/search/vessel?objectType=Line")
    assert rv.status_code == 200
    line_names = [item["item"]["name"] for item in rv.json]
    assert "The Vessel" not in line_names

    rv = client.get("/api/search/vessel?objectType=Line", token=member_token)
    assert rv.status_code == 200
    line_names = [item["item"]["name"] for item in rv.json]
    assert "The Vessel" in line_names


def test_secret_area_excluded_from_search_for_anonymous(client, member_token):
    _enable_fuzzystrmatch()
    area = Area.find_by_slug("shark-attack")
    area.secret = True
    db.session.commit()
    assert db.session.get(SecretTopoEntity, area.id) is not None

    rv = client.get("/api/search/shark?objectType=Area")
    assert rv.status_code == 200
    area_names = [item["item"]["name"] for item in rv.json]
    assert "Shark Attack" not in area_names

    rv = client.get("/api/search/shark?objectType=Area", token=member_token)
    assert rv.status_code == 200
    area_names = [item["item"]["name"] for item in rv.json]
    assert "Shark Attack" in area_names


def test_create_recent_search_rejects_secret_line_for_non_member(client, user_token):
    line = Line.find_by_slug("the-vessel")
    line.secret = True
    db.session.commit()

    rv = client.post(
        "/api/account/recent-searches",
        token=user_token,
        json={"objectType": "Line", "objectId": str(line.id)},
    )
    assert rv.status_code == 400, rv.text


def test_get_recent_searches_hides_secret_entities_for_non_member(client, user_token):
    line = Line.find_by_slug("the-vessel")
    line.secret = True
    db.session.commit()

    user = User.find_by_email("user@localcrag.invalid.org")
    recent_search = RecentSearch()
    recent_search.user_id = user.id
    recent_search.object_type = "Line"
    recent_search.object_id = line.id
    db.session.add(recent_search)
    db.session.commit()

    rv = client.get("/api/account/recent-searches", token=user_token)
    assert rv.status_code == 200, rv.text
    line_ids = [item["item"]["id"] for item in rv.json if item["type"] == "LINE"]
    assert str(line.id) not in line_ids


def test_get_recent_searches_includes_secret_line_for_member(client, member_token):
    line = Line.find_by_slug("the-vessel")
    line.secret = True
    db.session.commit()

    rv = client.post(
        "/api/account/recent-searches",
        token=member_token,
        json={"objectType": "Line", "objectId": str(line.id)},
    )
    assert rv.status_code == 204, rv.text

    rv = client.get("/api/account/recent-searches", token=member_token)
    assert rv.status_code == 200, rv.text
    line_ids = [item["item"]["id"] for item in rv.json if item["type"] == "LINE"]
    assert str(line.id) in line_ids


def test_rock_explorer_feature_searchable_for_member(client, member_token, user_token):
    _enable_fuzzystrmatch()
    rv = client.post(
        "/api/rock-explorer/features",
        token=member_token,
        json={
            "title": "Searchable Prospect Ridge",
            "description": None,
            "potential": "HIGH",
            "geometry": {"type": "Point", "coordinates": [8.1, 50.2]},
            "topoLinks": [],
        },
    )
    assert rv.status_code == 201, rv.text
    feature_id = rv.json["id"]

    rv = client.get("/api/search/Prospect%20Ridge?objectType=RockExplorerFeature", token=member_token)
    assert rv.status_code == 200, rv.text
    assert any(
        item["type"] == "ROCK_EXPLORER_FEATURE"
        and item["item"]["id"] == feature_id
        and item["item"]["title"] == "Searchable Prospect Ridge"
        for item in rv.json
    )

    rv = client.get("/api/search/Prospect%20Ridge?objectType=RockExplorerFeature", token=user_token)
    assert rv.status_code == 200, rv.text
    assert all(item["type"] != "ROCK_EXPLORER_FEATURE" for item in rv.json)

    rv = client.get("/api/search/Prospect%20Ridge?objectType=RockExplorerFeature")
    assert rv.status_code == 200, rv.text
    assert all(item["type"] != "ROCK_EXPLORER_FEATURE" for item in rv.json)


def test_rock_explorer_draft_and_untitled_not_searchable(client, member_token):
    _enable_fuzzystrmatch()
    draft = client.post(
        "/api/rock-explorer/features",
        token=member_token,
        json={
            "title": "Hidden Draft Ridge",
            "status": "draft",
            "recordingDeviceId": "device-search-test",
            "geometry": {"type": "Point", "coordinates": [8.2, 50.3]},
            "topoLinks": [],
        },
    )
    assert draft.status_code == 201, draft.text

    untitled = client.post(
        "/api/rock-explorer/features",
        token=member_token,
        json={
            "title": None,
            "potential": "LOW",
            "geometry": {"type": "Point", "coordinates": [8.3, 50.4]},
            "topoLinks": [],
        },
    )
    assert untitled.status_code == 201, untitled.text

    rv = client.get("/api/search/Hidden%20Draft%20Ridge?objectType=RockExplorerFeature", token=member_token)
    assert rv.status_code == 200, rv.text
    assert all(item["item"]["id"] != draft.json["id"] for item in rv.json)


def test_create_recent_search_rock_explorer_feature(client, member_token, user_token):
    rv = client.post(
        "/api/rock-explorer/features",
        token=member_token,
        json={
            "title": "Recent Search Feature",
            "potential": "MEDIUM",
            "geometry": {"type": "Point", "coordinates": [8.4, 50.5]},
            "topoLinks": [],
        },
    )
    assert rv.status_code == 201, rv.text
    feature_id = rv.json["id"]

    rv = client.post(
        "/api/account/recent-searches",
        token=member_token,
        json={"objectType": "RockExplorerFeature", "objectId": feature_id},
    )
    assert rv.status_code == 204, rv.text

    rv = client.get("/api/account/recent-searches", token=member_token)
    assert rv.status_code == 200, rv.text
    assert rv.json[0]["type"] == "ROCK_EXPLORER_FEATURE"
    assert rv.json[0]["item"]["id"] == feature_id

    rv = client.post(
        "/api/account/recent-searches",
        token=user_token,
        json={"objectType": "RockExplorerFeature", "objectId": feature_id},
    )
    assert rv.status_code == 400, rv.text


def test_search_accepts_queries_longer_than_levenshtein_allows(client):
    _enable_fuzzystrmatch()
    rv = client.get("/api/search/" + "a" * 300)
    assert rv.status_code == 200, rv.text


def test_search_caps_query_length(client):
    from sqlalchemy import event

    from resources.search_resources import MAX_SEARCH_QUERY_LENGTH

    _enable_fuzzystrmatch()
    sent_strings = []

    def capture(conn, cursor, statement, parameters, context, executemany):
        values = parameters.values() if isinstance(parameters, dict) else parameters or []
        sent_strings.extend(value for value in values if isinstance(value, str))

    engine = db.session.get_bind()
    event.listen(engine, "before_cursor_execute", capture)
    try:
        rv = client.get("/api/search/" + "superspread" + "x" * 200)
    finally:
        event.remove(engine, "before_cursor_execute", capture)
    assert rv.status_code == 200, rv.text
    assert any(value.startswith("superspread") for value in sent_strings)
    assert all(len(value) <= MAX_SEARCH_QUERY_LENGTH for value in sent_strings if value.startswith("superspread"))


def _search_with_statements(client, url):
    from sqlalchemy import event

    statements = []

    def capture(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    engine = db.session.get_bind()
    event.listen(engine, "before_cursor_execute", capture)
    try:
        rv = client.get(url)
    finally:
        event.remove(engine, "before_cursor_execute", capture)
    assert rv.status_code == 200, rv.text
    return rv.json, statements


def test_search_loads_results_in_a_bounded_number_of_statements(client):
    _enable_fuzzystrmatch()
    area_id = Area.get_id_by_slug("shark-attack")
    for index in range(8):
        line = Line()
        line.name = f"Superspread {index}"
        line.area_id = area_id
        line.type = LineTypeEnum.BOULDER
        line.grade_scale = "FB"
        line.author_grade_value = 10
        line.user_grade_value = 10
        line.starting_position = StartingPositionEnum.STAND
        db.session.add(line)
    db.session.commit()

    mixed, mixed_statements = _search_with_statements(client, "/api/search/superspread")
    assert len(mixed) == 10
    assert len({result["type"] for result in mixed}) >= 1
    lines, line_statements = _search_with_statements(client, "/api/search/superspread?objectType=Line")
    assert len(lines) == 10
    assert all(result["type"] == "LINE" for result in lines)
    assert all(result["item"]["area"]["sector"]["crag"]["slug"] for result in lines)
    few, few_statements = _search_with_statements(client, "/api/search/superspread?objectType=Crag")
    assert 0 < len(few) < len(lines)

    # One statement for the settings, one for the matches, then one per result type plus its
    # eager loads. The count must not grow with the number of results.
    assert len(line_statements) <= 6, line_statements
    assert len(line_statements) <= len(few_statements) + 3, (line_statements, few_statements)
    assert len(mixed_statements) <= 14, mixed_statements


def test_search_rejects_control_characters(client):
    _enable_fuzzystrmatch()
    for query in ["super%00spread", "super%0Aspread", "super%1Bspread", "super%7Fspread", "super%C2%85spread"]:
        rv = client.get("/api/search/" + query)
        assert rv.status_code == 400, query


def test_search_allows_non_ascii_names(client):
    _enable_fuzzystrmatch()
    rv = client.get("/api/search/Gr%C3%BCne%20W%C3%A4nd")
    assert rv.status_code == 200, rv.text


def test_search_allows_slashes_in_query(client):
    _enable_fuzzystrmatch()
    # A slash arrives percent-encoded and is decoded before routing.
    for query in ("6a%2F6b", "Hin%2FHer", "trailing%2F"):
        rv = client.get(f"/api/search/{query}")
        assert rv.status_code == 200, query
        assert isinstance(rv.json, list)


def test_search_is_rate_limited_per_client_address(client):
    from messages.messages import ResponseMessage
    from resources.search_resources import SEARCH_RATE_LIMIT_MAX
    from util.rate_limit import reset_mail_rate_limits

    _enable_fuzzystrmatch()
    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        for _ in range(SEARCH_RATE_LIMIT_MAX):
            rv = client.get("/api/search/superspread", environ_base={"REMOTE_ADDR": "203.0.113.5"})
            assert rv.status_code == 200, rv.text
        limited = client.get("/api/search/superspread", environ_base={"REMOTE_ADDR": "203.0.113.5"})
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
        # Other clients have their own budget.
        other = client.get("/api/search/superspread", environ_base={"REMOTE_ADDR": "203.0.113.9"})
        assert other.status_code == 200, other.text
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def _make_draft_line(owner_email, slug="the-vessel"):
    from models.enums.publication_status_enum import PublicationStatusEnum

    line = Line.find_by_slug(slug)
    line.publication_status = PublicationStatusEnum.DRAFT
    line.created_by_id = User.find_by_email(owner_email).id
    db.session.commit()
    return line


def _store_recent_search(user_email, object_type, object_id):
    recent_search = RecentSearch()
    recent_search.user_id = User.find_by_email(user_email).id
    recent_search.object_type = object_type
    recent_search.object_id = object_id
    db.session.add(recent_search)
    db.session.commit()


def test_create_recent_search_rejects_another_users_draft(client, member_token):
    line = _make_draft_line("user@localcrag.invalid.org", slug="super-spreader")

    rv = client.post(
        "/api/account/recent-searches",
        token=member_token,
        json={"objectType": "Line", "objectId": str(line.id)},
    )
    assert rv.status_code == 400, rv.text
    member = User.find_by_email("member@localcrag.invalid.org")
    assert RecentSearch.query.filter_by(user_id=member.id, object_id=line.id).count() == 0


def test_get_recent_searches_hides_another_users_draft(client, member_token):
    # The member's fixture entry for this line was stored while the line was still visible to them.
    line = _make_draft_line("user@localcrag.invalid.org")
    member = User.find_by_email("member@localcrag.invalid.org")
    assert RecentSearch.query.filter_by(user_id=member.id, object_id=line.id).count() == 1

    rv = client.get("/api/account/recent-searches", token=member_token)
    assert rv.status_code == 200, rv.text
    assert str(line.id) not in [item["item"]["id"] for item in rv.json]


def test_recent_searches_hide_rejected_line(client, moderator_token):
    from models.enums.publication_status_enum import PublicationStatusEnum

    line = Line.find_by_slug("the-vessel")
    line.publication_status = PublicationStatusEnum.REJECTED
    db.session.commit()

    rv = client.post(
        "/api/account/recent-searches",
        token=moderator_token,
        json={"objectType": "Line", "objectId": str(line.id)},
    )
    assert rv.status_code == 400, rv.text


def test_recent_searches_show_draft_to_creator_and_moderator(client, user_token, moderator_token):
    line = _make_draft_line("user@localcrag.invalid.org")

    for token in (user_token, moderator_token):
        rv = client.post(
            "/api/account/recent-searches",
            token=token,
            json={"objectType": "Line", "objectId": str(line.id)},
        )
        assert rv.status_code == 204, rv.text
        rv = client.get("/api/account/recent-searches", token=token)
        assert rv.status_code == 200, rv.text
        assert rv.json[0]["item"]["id"] == str(line.id)


def test_recent_searches_hide_another_members_draft_feature(client, member_token):
    from models.enums.rock_explorer_feature_status_enum import (
        RockExplorerFeatureStatusEnum,
    )
    from models.rock_explorer_feature import RockExplorerFeature

    feature = RockExplorerFeature()
    feature.title = "Someone else's draft feature"
    feature.geometry = {"type": "Point", "coordinates": [8.1, 50.2]}
    feature.status = RockExplorerFeatureStatusEnum.DRAFT
    feature.created_by_id = User.find_by_email("moderator@localcrag.invalid.org").id
    db.session.add(feature)
    db.session.commit()

    rv = client.post(
        "/api/account/recent-searches",
        token=member_token,
        json={"objectType": "RockExplorerFeature", "objectId": str(feature.id)},
    )
    assert rv.status_code == 400, rv.text

    _store_recent_search("member@localcrag.invalid.org", "RockExplorerFeature", feature.id)
    rv = client.get("/api/account/recent-searches", token=member_token)
    assert rv.status_code == 200, rv.text
    assert str(feature.id) not in [item["item"]["id"] for item in rv.json]
