import pytest
from flask import current_app

from models.file import File
from models.line import Line
from models.topo_image import TopoImage
from tests.test_line_resources import _boulder_line_payload

_STORAGE_IMAGE = "https://lc-test-bucket.storage.example.com/0c9a3b4e-1f2a-4c5d-9e8f-123456789abc_xl.jpg"
_EXTERNAL_IMAGE = "https://tracker.example/p.gif"
_EXTERNAL_VIDEO = "https://tracker.example/v.mp4"
_API_IMAGE = "https://localcrag.example/api/users"


@pytest.fixture
def storage_endpoint(monkeypatch):
    monkeypatch.setitem(current_app.config, "S3_ACCESS_ENDPOINT", "https://storage.example.com")


def _create_line(client, token, name):
    payload = _boulder_line_payload(name, 10)
    payload["description"] = (
        f'<p><img src="{_STORAGE_IMAGE}"><img src="{_EXTERNAL_IMAGE}">'
        f'<video src="{_EXTERNAL_VIDEO}" controls></video><img src="{_API_IMAGE}"></p>'
    )
    response = client.post("/api/areas/shark-attack/lines", token=token, json=payload)
    assert response.status_code == 201, response.text
    return Line.find_by_slug(response.json["slug"])


def test_member_suggestion_keeps_only_media_from_storage(client, member_token, storage_endpoint):
    line = _create_line(client, member_token, "Member Media")
    assert line.description == '<p><img src="{{BUCKET_PLACEHOLDER}}/0c9a3b4e-1f2a-4c5d-9e8f-123456789abc_xl.jpg"></p>'


def test_moderator_keeps_external_media_but_not_api_sources(client, moderator_token, storage_endpoint):
    line = _create_line(client, moderator_token, "Moderator Media")
    assert line.description == (
        '<p><img src="{{BUCKET_PLACEHOLDER}}/0c9a3b4e-1f2a-4c5d-9e8f-123456789abc_xl.jpg">'
        f'<img src="{_EXTERNAL_IMAGE}"><video src="{_EXTERNAL_VIDEO}" controls></video></p>'
    )


def test_member_topo_image_suggestion_drops_external_media(client, member_token, storage_endpoint):
    file = File.query.first()
    response = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json={
            "image": str(file.id),
            "title": "Draft wall",
            "description": f'<p>Wall<img src="{_EXTERNAL_IMAGE}"></p>',
            "mapMarkers": [],
        },
    )
    assert response.status_code == 201, response.text
    assert TopoImage.find_by_id(response.json["id"]).description == "<p>Wall</p>"
