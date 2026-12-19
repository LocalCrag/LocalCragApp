"""Public endpoints must not hand out ids or details of secret or unpublished topo items."""

from extensions import db
from models.area import Area
from models.ascent import Ascent
from models.crag import Crag
from models.enums.map_marker_type_enum import MapMarkerType
from models.line import Line
from models.map_marker import MapMarker
from models.topo_image import TopoImage
from models.user import User
from tests.test_line_resources import _boulder_line_payload
from tests.test_suggestions import _create_draft_line


def test_ticks_leave_out_secret_lines(client, member_token):
    admin = User.find_by_email("admin@localcrag.invalid.org")
    ascent = Ascent.query.filter_by(created_by_id=admin.id).first()
    line = db.session.get(Line, ascent.line_id)
    crag_id = line.area.sector.crag_id
    line.secret = True
    db.session.commit()

    url = f"/api/ticks?user_id={admin.id}&crag_id={crag_id}"
    assert str(line.id) not in client.get(url).json
    assert str(line.id) in client.get(url, token=member_token).json


def test_topo_image_markers_of_a_secret_area_are_hidden(client, member_token):
    topo_image = TopoImage.query.filter(TopoImage.area_id.isnot(None)).first()
    marker = MapMarker(type=MapMarkerType.TOPO_IMAGE, topo_image_id=topo_image.id, lat=47.1, lng=8.1, name="Image")
    db.session.add(marker)
    area = db.session.get(Area, topo_image.area_id)
    area.secret = True
    db.session.commit()

    url = f"/api/maps/markers?area-id={area.id}"
    hidden = {feature["properties"]["id"] for feature in client.get(url).json["features"]}
    assert str(marker.id) not in hidden
    shown = {feature["properties"]["id"] for feature in client.get(url, token=member_token).json["features"]}
    assert str(marker.id) in shown


def test_mentions_and_statistics_hide_drafts(client, member_token, user_token, moderator_token):
    created = _create_draft_line(client, member_token, "Hidden Draft")
    assert created.status_code == 201, created.text
    line_id, slug = created.json["id"], created.json["slug"]

    for url in (f"/api/mentions/line/{line_id}", f"/api/statistics/topo/line/{slug}"):
        assert client.get(url).status_code == 404, url
        assert client.get(url, token=user_token).status_code == 404, url
        assert client.get(url, token=member_token).status_code == 200, url
        assert client.get(url, token=moderator_token).status_code == 200, url


def test_mentions_and_statistics_still_show_published_items(client):
    line = Line.find_by_slug("the-vessel")
    assert client.get(f"/api/mentions/line/{line.id}").status_code == 200
    assert client.get(f"/api/statistics/topo/line/{line.slug}").status_code == 200
    crag = Crag.query.first()
    assert client.get(f"/api/mentions/crag/{crag.id}").status_code == 200


def test_first_ascent_suggestion_cannot_target_a_secret_project(client, user_token, moderator_token):
    project = client.post(
        "/api/areas/shark-attack/lines", token=moderator_token, json=_boulder_line_payload("Secret Project", -1)
    )
    assert project.status_code == 201, project.text
    project_line = db.session.get(Line, project.json["id"])
    project_line.secret = True
    db.session.commit()

    climbed = _boulder_line_payload("Climbed Secret", 10)
    climbed["faSuggestionForProject"] = project.json["id"]
    refused = client.post("/api/areas/shark-attack/lines", token=user_token, json=climbed)
    assert refused.status_code == 404, refused.text
    assert Line.query.filter_by(fa_suggestion_for_project_id=project_line.id).count() == 0
