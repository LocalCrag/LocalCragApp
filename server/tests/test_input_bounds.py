"""Size limits on user input: text lengths, list lengths, geometry, page size and gallery posts."""

import uuid

import pytest
from flask import current_app
from flask_sqlalchemy.query import Query

from extensions import db
from models.crag import Crag
from models.file import File
from models.gallery_image import GalleryImage
from models.line import Line
from models.rules_read_status import RulesReadStatus
from models.user import User
from resources import gallery_resources
from tests.gallery_files import MEMBER, USER, own_file
from util.pagination import MAX_PER_PAGE
from util.rate_limit import reset_mail_rate_limits
from webargs_schemas.ascent_args import ASCENT_COMMENT_MAX_LENGTH
from webargs_schemas.gallery_image_args import GALLERY_DESCRIPTION_MAX_LENGTH
from webargs_schemas.rock_explorer_args import (
    FEATURE_DESCRIPTION_MAX_LENGTH,
    ITEM_DESCRIPTION_MAX_LENGTH,
    MAX_PARKING_SITES,
    MAX_PATH_POSITIONS,
    MAX_PATHS,
    MAX_POLYGON_POSITIONS,
    MAX_POLYGON_RINGS,
    MAX_TOPO_LINKS,
    MAX_TOTAL_PATH_POSITIONS,
)

IMAGE = "Love it or leave it.JPG"
FEATURES = "/api/rock-explorer/features"


def _ascent(comment):
    return {
        "flash": True,
        "fa": False,
        "soft": False,
        "hard": False,
        "withKneepad": False,
        "rating": 2,
        "comment": comment,
        "year": None,
        "gradeValue": 11,
        "line": str(Line.get_id_by_slug("the-vessel")),
        "date": "2024-04-13",
    }


def test_ascent_comment_length_is_limited(client, member_token):
    rv = client.post("/api/ascents", token=member_token, json=_ascent("a" * (ASCENT_COMMENT_MAX_LENGTH + 1)))
    assert rv.status_code == 400
    rv = client.post("/api/ascents", token=member_token, json=_ascent("a" * ASCENT_COMMENT_MAX_LENGTH))
    assert rv.status_code == 201


def test_gallery_description_length_is_limited(client, user_token):
    user = User.find_by_email(USER)
    tags = [{"objectType": "User", "objectId": str(user.id)}]
    too_long = "a" * (GALLERY_DESCRIPTION_MAX_LENGTH + 1)
    data = {"fileId": str(own_file(IMAGE, USER)), "tags": tags, "description": too_long}
    assert client.post("/api/gallery", token=user_token, json=data).status_code == 400

    data["description"] = "a" * GALLERY_DESCRIPTION_MAX_LENGTH
    created = client.post("/api/gallery", token=user_token, json=data)
    assert created.status_code == 201

    put = {"tags": tags, "description": too_long, "lat": None, "lng": None}
    assert client.put(f"/api/gallery/{created.json['id']}", token=user_token, json=put).status_code == 400


def test_gallery_file_must_be_the_callers_upload(client, user_token, member_token, moderator_token):
    user = User.find_by_email(USER)
    tags = [{"objectType": "User", "objectId": str(user.id)}]
    file_id = str(own_file(IMAGE, MEMBER))

    before = GalleryImage.query.filter_by(file_id=file_id).count()

    rv = client.post("/api/gallery", token=user_token, json={"fileId": file_id, "tags": tags})
    assert rv.status_code == 403
    assert GalleryImage.query.filter_by(file_id=file_id).count() == before

    assert client.post("/api/gallery", token=member_token, json={"fileId": file_id, "tags": tags}).status_code == 201
    # Moderators may use any image.
    assert client.post("/api/gallery", token=moderator_token, json={"fileId": file_id, "tags": tags}).status_code == 201


def test_gallery_file_must_exist_and_be_an_image(client, user_token):
    user = User.find_by_email(USER)
    tags = [{"objectType": "User", "objectId": str(user.id)}]

    rv = client.post("/api/gallery", token=user_token, json={"fileId": str(uuid.uuid4()), "tags": tags})
    assert rv.status_code == 404

    video = File()
    video.original_filename = "clip.mp4"
    video.filename = "clip.mp4"
    video.created_by_id = user.id
    db.session.add(video)
    db.session.commit()
    rv = client.post("/api/gallery", token=user_token, json={"fileId": str(video.id), "tags": tags})
    assert rv.status_code == 400


def test_gallery_posts_are_rate_limited_per_account(client, user_token, member_token, moderator_token, monkeypatch):
    monkeypatch.setitem(current_app.config, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(gallery_resources, "GALLERY_POSTS_PER_HOUR", 2)
    user = User.find_by_email(USER)
    tags = [{"objectType": "User", "objectId": str(user.id)}]
    try:
        data = {"fileId": str(own_file(IMAGE, USER)), "tags": tags}
        assert client.post("/api/gallery", token=user_token, json=data).status_code == 201
        assert client.post("/api/gallery", token=user_token, json=data).status_code == 201
        assert client.post("/api/gallery", token=user_token, json=data).status_code == 429
        # Other accounts keep their own count, and moderators are not limited.
        own_file(IMAGE, MEMBER)
        assert client.post("/api/gallery", token=member_token, json=data).status_code == 201
        for _ in range(3):
            assert client.post("/api/gallery", token=moderator_token, json=data).status_code == 201
    finally:
        reset_mail_rate_limits()


def test_notifications_page_size_is_capped(client, member_token, monkeypatch):
    requested = {}
    paginate = Query.paginate

    def record(self, **kwargs):
        requested.update(kwargs)
        return paginate(self, **kwargs)

    monkeypatch.setattr(Query, "paginate", record)
    rv = client.get("/api/account/notifications?page=1&per_page=100000", token=member_token)
    assert rv.status_code == 200
    assert requested["per_page"] == MAX_PER_PAGE

    assert client.get("/api/account/notifications?per_page=0", token=member_token).status_code == 400
    assert client.get("/api/account/notifications?page=0", token=member_token).status_code == 400


def test_rules_read_status_needs_an_existing_entity(client, member_token):
    member = User.find_by_email(MEMBER)
    data = {"entityType": "Crag", "entityId": str(uuid.uuid4()), "acknowledgedRulesUpdatedAt": None}
    assert client.post("/api/account/rules-read-status", token=member_token, json=data).status_code == 404

    data["entityId"] = "not-a-uuid"
    assert client.post("/api/account/rules-read-status", token=member_token, json=data).status_code == 400

    # A crag id is not a sector id.
    data = {"entityType": "Sector", "entityId": str(Crag.find_by_slug("brione").id), "acknowledgedRulesUpdatedAt": None}
    assert client.post("/api/account/rules-read-status", token=member_token, json=data).status_code == 404
    assert RulesReadStatus.query.filter_by(user_id=member.id).count() == 0


def _feature(**overrides):
    data = {
        "title": "Prospect",
        "potential": "HIGH",
        "geometry": {"type": "Point", "coordinates": [8.1, 50.2]},
    }
    data.update(overrides)
    return data


def _path(path_id, coordinates, **extra):
    return {"id": path_id, "geometry": {"type": "LineString", "coordinates": coordinates}, **extra}


def _line(count):
    return [[8.0 + index * 0.00001, 50.0] for index in range(count)]


def _ring(count):
    ring = [[8.0 + index * 0.00001, 50.0 + (index % 2) * 0.001] for index in range(count - 1)]
    return ring + [ring[0]]


@pytest.mark.parametrize(
    "geometry",
    [
        {"type": "Point", "coordinates": [8.1]},
        {"type": "Point", "coordinates": [8.1, 50.2, 400, 1]},
        {"type": "Point", "coordinates": ["8.1", "50.2"]},
        {"type": "Point", "coordinates": [8.1, 91]},
        {"type": "Point", "coordinates": [[8.1, 50.2]]},
        {"type": "Point", "coordinates": {"lng": 8.1, "lat": 50.2}},
        {"type": "Point", "coordinates": [True, False]},
        {"type": "Polygon", "coordinates": []},
        {"type": "Polygon", "coordinates": [8.1, 50.2]},
        {"type": "Polygon", "coordinates": [[[8.0, 50.0], [8.1, 50.0], [8.0, 50.0]]]},
        {"type": "Polygon", "coordinates": [[[8.0, 50.0], [8.1, 50.0], [8.1, 50.1], [8.0, 50.1]]]},
        {"type": "Polygon", "coordinates": [[[8.0, 50.0], [8.1, 50.0], [8.1, 50.1], "x", [8.0, 50.0]]]},
        {"type": "Polygon", "coordinates": [_ring(4)] * (MAX_POLYGON_RINGS + 1)},
        {"type": "Polygon", "coordinates": [_ring(MAX_POLYGON_POSITIONS + 1)]},
    ],
)
def test_feature_geometry_must_be_valid_geojson(client, member_token, geometry):
    rv = client.post(FEATURES, token=member_token, json=_feature(geometry=geometry))
    assert rv.status_code == 400, rv.text


def test_feature_geometry_accepts_altitude_and_holes(client, member_token):
    point = {"type": "Point", "coordinates": [8.1, 50.2, 431.5]}
    assert client.post(FEATURES, token=member_token, json=_feature(geometry=point)).status_code == 201

    polygon = {"type": "Polygon", "coordinates": [_ring(MAX_POLYGON_POSITIONS - 4), _ring(4)]}
    assert client.post(FEATURES, token=member_token, json=_feature(geometry=polygon)).status_code == 201


@pytest.mark.parametrize(
    "overrides",
    [
        {"description": "a" * (FEATURE_DESCRIPTION_MAX_LENGTH + 1)},
        {"accessIssues": ["NSG"] * 5},
        {"topoLinks": [{"objectType": "Crag", "objectId": str(uuid.uuid4())}] * (MAX_TOPO_LINKS + 1)},
        {"parkingSites": [{"id": str(index), "lat": 50.0, "lng": 8.0} for index in range(MAX_PARKING_SITES + 1)]},
        {
            "parkingSites": [
                {"id": "p", "lat": 50.0, "lng": 8.0, "description": "a" * (ITEM_DESCRIPTION_MAX_LENGTH + 1)}
            ]
        },
        {"paths": [_path("p", _line(2), description="a" * (ITEM_DESCRIPTION_MAX_LENGTH + 1))]},
        {"paths": [_path(str(index), _line(2)) for index in range(MAX_PATHS + 1)]},
        {"paths": [_path("p", _line(MAX_PATH_POSITIONS + 1))]},
        {"paths": [_path(str(index), _line(MAX_PATH_POSITIONS)) for index in range(3)]},
        {"paths": [_path("p", [[8.0, 50.0, 1, 2, 3, 4, 5], [8.1, 50.0]])]},
        {"paths": [_path("p", [[8.0, 50.0, "x" * 100], [8.1, 50.0]])]},
        {"paths": [_path("p", [["8.0", "50.0"], [8.1, 50.0]])]},
        {"paths": [{"id": "p", "geometry": {"type": "LineString", "coordinates": _line(2), "extra": "x"}}]},
    ],
)
def test_feature_inputs_are_bounded(client, member_token, overrides):
    rv = client.post(FEATURES, token=member_token, json=_feature(**overrides))
    assert rv.status_code == 400, rv.text


def test_feature_accepts_inputs_at_the_limits(client, member_token):
    assert MAX_TOTAL_PATH_POSITIONS >= 2 * MAX_PATH_POSITIONS
    payload = _feature(
        description="a" * FEATURE_DESCRIPTION_MAX_LENGTH,
        parkingSites=[
            {"id": str(index), "lat": 50.0, "lng": 8.0, "description": "a" * ITEM_DESCRIPTION_MAX_LENGTH}
            for index in range(MAX_PARKING_SITES)
        ],
        paths=[_path("a", _line(MAX_PATH_POSITIONS)), _path("b", _line(MAX_PATH_POSITIONS))]
        + [_path(str(index), [[8.0, 50.0, None, 1710000000000, 5.0], [8.1, 50.0]]) for index in range(MAX_PATHS - 2)],
    )
    rv = client.post(FEATURES, token=member_token, json=payload)
    assert rv.status_code == 201, rv.text[:500]
    assert len(rv.json["paths"]) == MAX_PATHS
