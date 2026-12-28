"""Size limits on user input: text lengths, page size and gallery posts."""

import uuid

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

IMAGE = "Love it or leave it.JPG"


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
