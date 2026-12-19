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
