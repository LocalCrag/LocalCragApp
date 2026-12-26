"""A user barred from suggesting can no longer change the drafts they already have."""

from extensions import db
from models.file import File
from models.line import Line
from models.line_path import LinePath
from models.topo_image import TopoImage
from models.user import User
from tests.test_line_resources import _boulder_line_payload

MEMBER_EMAIL = "member@localcrag.invalid.org"
VIDEO = {"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Beta"}


def _set_suggestion_permission(client, moderator_token, enabled):
    user = User.find_by_email(MEMBER_EMAIL)
    response = client.put(
        f"/api/users/{user.id}/suggestion-permission",
        token=moderator_token,
        json={"suggestionsEnabled": enabled},
    )
    assert response.status_code == 200, response.text


def _draft_line(client, member_token, name):
    created = client.post("/api/areas/shark-attack/lines", token=member_token, json=_boulder_line_payload(name, 10))
    assert created.status_code == 201, created.text
    assert created.json["publicationStatus"] == "draft"
    return Line.find_by_slug(created.json["slug"])


def _draft_image(client, member_token, title):
    file = File.query.first()
    created = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json={"image": str(file.id), "title": title, "description": None, "mapMarkers": []},
    )
    assert created.status_code == 201, created.text
    return created.json["id"]


def test_banned_user_cannot_edit_own_draft_line_or_its_videos(client, member_token, moderator_token):
    line = _draft_line(client, member_token, "Draft Before Ban")
    slug = line.slug
    added = client.post(f"/api/lines/{slug}/videos", token=member_token, json=VIDEO)
    assert added.status_code == 201, added.text
    video_id = added.json["videos"][-1]["id"]

    _set_suggestion_permission(client, moderator_token, False)

    edited = client.put(f"/api/lines/{slug}", token=member_token, json=_boulder_line_payload("Renamed After Ban", 10))
    assert edited.status_code == 401, edited.text
    add_video = client.post(f"/api/lines/{slug}/videos", token=member_token, json=VIDEO)
    assert add_video.status_code == 401, add_video.text
    change_video = client.put(
        f"/api/lines/{slug}/videos/{video_id}", token=member_token, json={**VIDEO, "title": "Changed"}
    )
    assert change_video.status_code == 401, change_video.text
    remove_video = client.delete(f"/api/lines/{slug}/videos/{video_id}", token=member_token)
    assert remove_video.status_code == 401, remove_video.text

    db.session.expire_all()
    line = Line.find_by_slug(slug)
    assert line.name == "Draft Before Ban"
    assert sorted(video.title for video in line.videos) == ["Beta", "Video"]

    # The owner can still read the draft.
    assert client.get(f"/api/lines/{slug}", token=member_token).status_code == 200

    # Lifting the ban gives the draft back.
    _set_suggestion_permission(client, moderator_token, True)
    edited = client.put(f"/api/lines/{slug}", token=member_token, json=_boulder_line_payload("Renamed After Ban", 10))
    assert edited.status_code == 200, edited.text


def test_banned_user_cannot_draw_on_published_image(client, member_token, moderator_token):
    line = _draft_line(client, member_token, "Drawn Before Ban")
    line_id = line.id
    topo_image = TopoImage.query.filter_by(area_id=line.area_id).order_by(TopoImage.order_index.asc()).first()
    image_id = topo_image.id
    drawn = client.put(
        f"/api/topo-images/{image_id}/line-paths",
        token=member_token,
        json={"linePaths": [{"line": str(line_id), "path": [10.0, 20.0, 30.0, 40.0]}]},
    )
    assert drawn.status_code == 200, drawn.text
    path_id = LinePath.query.filter_by(topo_image_id=image_id, line_id=line_id).one().id
    other = _draft_line(client, member_token, "Undrawn Before Ban")
    other_id = other.id
    total = LinePath.query.filter_by(topo_image_id=image_id).count()

    _set_suggestion_permission(client, moderator_token, False)

    redrawn = client.put(
        f"/api/topo-images/{image_id}/line-paths",
        token=member_token,
        json={"linePaths": [{"id": str(path_id), "line": str(line_id), "path": [11.0, 21.0, 31.0, 41.0]}]},
    )
    assert redrawn.status_code == 401, redrawn.text
    new_path = client.put(
        f"/api/topo-images/{image_id}/line-paths",
        token=member_token,
        json={
            "linePaths": [
                {"id": str(path_id), "line": str(line_id), "path": [10.0, 20.0, 30.0, 40.0]},
                {"line": str(other_id), "path": [50.0, 60.0, 70.0, 80.0]},
            ]
        },
    )
    assert new_path.status_code == 401, new_path.text
    removed = client.put(f"/api/topo-images/{image_id}/line-paths", token=member_token, json={"linePaths": []})
    assert removed.status_code == 401, removed.text

    db.session.expire_all()
    assert LinePath.query.filter_by(topo_image_id=image_id).count() == total
    assert LinePath.find_by_id(path_id).path == [10.0, 20.0, 30.0, 40.0]


def test_banned_user_cannot_change_own_draft_image(client, member_token, moderator_token):
    image_id = _draft_image(client, member_token, "Image Before Ban")
    line = _draft_line(client, member_token, "Line On Image Before Ban")
    line_id = line.id
    drawn = client.put(
        f"/api/topo-images/{image_id}/line-paths",
        token=member_token,
        json={"linePaths": [{"line": str(line_id), "path": [10.0, 20.0, 30.0, 40.0]}]},
    )
    assert drawn.status_code == 200, drawn.text
    path_id = LinePath.query.filter_by(topo_image_id=image_id, line_id=line_id).one().id

    _set_suggestion_permission(client, moderator_token, False)

    edited = client.put(
        f"/api/topo-images/{image_id}",
        token=member_token,
        json={
            "image": str(File.query.first().id),
            "title": "Retitled After Ban",
            "description": None,
            "mapMarkers": [],
        },
    )
    assert edited.status_code == 401, edited.text
    redrawn = client.put(
        f"/api/topo-images/{image_id}/line-paths",
        token=member_token,
        json={"linePaths": [{"id": str(path_id), "line": str(line_id), "path": [11.0, 21.0, 31.0, 41.0]}]},
    )
    assert redrawn.status_code == 401, redrawn.text
    reordered = client.put(
        f"/api/topo-images/{image_id}/line-paths/update-order", token=member_token, json={str(path_id): 0}
    )
    assert reordered.status_code == 401, reordered.text

    db.session.expire_all()
    assert TopoImage.find_by_id(image_id).title == "Image Before Ban"
    assert LinePath.find_by_id(path_id).path == [10.0, 20.0, 30.0, 40.0]


def test_banned_user_can_still_withdraw_own_drafts(client, member_token, moderator_token):
    image_id = _draft_image(client, member_token, "Withdrawn Image")
    slug = _draft_line(client, member_token, "Withdrawn Line").slug

    _set_suggestion_permission(client, moderator_token, False)

    assert client.delete(f"/api/lines/{slug}", token=member_token).status_code == 204
    assert client.delete(f"/api/topo-images/{image_id}", token=member_token).status_code == 204
    assert Line.query.filter_by(slug=slug).count() == 0
    assert TopoImage.query.filter_by(id=image_id).count() == 0
