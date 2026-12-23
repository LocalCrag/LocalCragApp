from models.line import Line


def test_get_mention_returns_the_search_item(client):
    line = Line.find_by_slug("the-vessel")
    rv = client.get(f"/api/mentions/line/{line.id}")
    assert rv.status_code == 200, rv.text
    assert rv.json["type"] == "LINE"
    assert rv.json["item"]["id"] == str(line.id)
    assert rv.json["item"]["slug"] == "the-vessel"
    assert rv.json["item"]["area"]["slug"] == line.area.slug
    assert rv.json["item"]["area"]["sector"]["crag"]["slug"]
    assert "path" not in rv.json


def test_get_mention_is_not_found_when_missing(client):
    rv = client.get("/api/mentions/line/00000000-0000-0000-0000-000000000000")
    assert rv.status_code == 404, rv.text


def test_get_mention_hides_secret_line(client, member_token):
    from extensions import db

    line = Line.find_by_slug("the-vessel")
    line.secret = True
    db.session.commit()

    url = f"/api/mentions/line/{line.id}"
    anonymous = client.get(url)
    assert anonymous.status_code == 404, anonymous.text

    member = client.get(url, token=member_token)
    assert member.status_code == 200, member.text
    assert member.json["item"]["slug"] == "the-vessel"


def test_get_mention_rejects_an_unknown_type(client):
    rv = client.get("/api/mentions/nope/00000000-0000-0000-0000-000000000000")
    assert rv.status_code == 404, rv.text


def _create_feature(owner_email, status):
    from extensions import db
    from models.enums.rock_explorer_feature_status_enum import (
        RockExplorerFeatureStatusEnum,
    )
    from models.rock_explorer_feature import RockExplorerFeature
    from models.user import User

    feature = RockExplorerFeature()
    feature.title = "Mentioned feature"
    feature.geometry = {"type": "Point", "coordinates": [8.1, 50.2]}
    feature.status = RockExplorerFeatureStatusEnum(status)
    feature.created_by_id = User.find_by_email(owner_email).id
    db.session.add(feature)
    db.session.commit()
    return feature


def test_get_mention_hides_another_members_draft_feature(client, member_token, moderator_token):
    feature = _create_feature("moderator@localcrag.invalid.org", "draft")
    url = f"/api/mentions/rock_explorer_feature/{feature.id}"

    other_member = client.get(url, token=member_token)
    assert other_member.status_code == 404, other_member.text

    owner = client.get(url, token=moderator_token)
    assert owner.status_code == 200, owner.text
    assert owner.json["type"] == "ROCK_EXPLORER_FEATURE"
    assert owner.json["item"]["id"] == str(feature.id)


def test_get_mention_returns_own_draft_feature(client, member_token):
    feature = _create_feature("member@localcrag.invalid.org", "draft")
    rv = client.get(f"/api/mentions/rock_explorer_feature/{feature.id}", token=member_token)
    assert rv.status_code == 200, rv.text
    assert rv.json["item"]["id"] == str(feature.id)


def test_get_mention_returns_published_feature_to_members_only(client, member_token, user_token):
    feature = _create_feature("moderator@localcrag.invalid.org", "published")
    url = f"/api/mentions/rock_explorer_feature/{feature.id}"

    member = client.get(url, token=member_token)
    assert member.status_code == 200, member.text
    assert member.json["item"]["id"] == str(feature.id)

    non_member = client.get(url, token=user_token)
    assert non_member.status_code == 404, non_member.text

    anonymous = client.get(url)
    assert anonymous.status_code == 404, anonymous.text
