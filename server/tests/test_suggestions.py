from flask import current_app, g

from extensions import db
from models.area import Area
from models.enums.history_item_type_enum import HistoryItemTypeEnum
from models.enums.notification_type_enum import NotificationTypeEnum
from models.enums.permission_effect_enum import PermissionEffectEnum
from models.enums.publication_status_enum import PublicationStatusEnum
from models.file import File
from models.history_item import HistoryItem
from models.instance_settings import InstanceSettings
from models.line import Line
from models.line_path import LinePath
from models.notification import Notification
from models.permission import SUGGESTION_CREATE, Permission
from models.searchable import Searchable
from models.tabu_area import TabuArea
from models.topo_image import TopoImage
from models.topo_point_event import TopoPointEvent
from models.user import User
from tests.test_line_resources import _boulder_line_payload
from util.rate_limit import reset_mail_rate_limits
from webargs_schemas.line_path_args import (
    MAX_TABU_AREAS_PER_IMAGE,
    MAX_TABU_POLYGON_VALUES,
)


def _create_draft_line(client, token, name="Suggested Boulder"):
    response = client.post("/api/areas/shark-attack/lines", token=token, json=_boulder_line_payload(name, 10))
    return response


def test_member_line_is_draft_and_hidden_from_other_users(client, member_token, user_token, moderator_token):
    created = _create_draft_line(client, member_token)
    assert created.status_code == 201, created.text
    assert created.json["publicationStatus"] == "draft"
    slug = created.json["slug"]

    anonymous = client.get("/api/lines?area_slug=shark-attack&per_page=50")
    assert slug not in {item["slug"] for item in anonymous.json["items"]}

    other = client.get("/api/lines?area_slug=shark-attack&per_page=50", token=user_token)
    assert slug not in {item["slug"] for item in other.json["items"]}

    owner = client.get("/api/lines?area_slug=shark-attack&per_page=50", token=member_token)
    assert slug in {item["slug"] for item in owner.json["items"]}

    moderator = client.get("/api/lines?area_slug=shark-attack&per_page=50", token=moderator_token)
    assert slug in {item["slug"] for item in moderator.json["items"]}
    editor = client.get("/api/lines/for-line-editor/shark-attack", token=moderator_token)
    assert slug not in {item["slug"] for item in editor.json}
    queue = client.get("/api/suggestions", token=moderator_token)
    queued_line = next(item for item in queue.json["lines"] if item["slug"] == slug)
    assert queued_line["createdBy"]["firstname"] == "member"
    assert queued_line["createdBy"]["lastname"] == "member"

    hidden = client.get(f"/api/lines/{slug}", token=user_token)
    assert hidden.status_code == 404
    visible_to_moderator = client.get(f"/api/lines/{slug}", token=moderator_token)
    assert visible_to_moderator.status_code == 200
    visible = client.get(f"/api/lines/{slug}", token=member_token)
    assert visible.status_code == 200

    line = Line.find_by_slug(slug)
    assert Searchable.query.filter_by(id=line.id).first() is None


def test_draft_line_cannot_be_ticked(client, member_token):
    created = _create_draft_line(client, member_token, "Untickable Draft")
    assert created.status_code == 201, created.text
    line = Line.find_by_slug(created.json["slug"])
    response = client.post(
        "/api/ascents",
        token=member_token,
        json={
            "line": str(line.id),
            "flash": False,
            "fa": False,
            "soft": False,
            "hard": False,
            "withKneepad": False,
            "gradeValue": 10,
            "rating": 1,
            "comment": None,
            "year": None,
            "date": None,
            "gradeScale": "FB",
        },
    )
    assert response.status_code == 400


def test_moderator_create_stays_published(client, moderator_token):
    response = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Moderator Public", 10),
    )
    assert response.status_code == 201, response.text
    assert response.json["publicationStatus"] == "published"


def test_publish_and_reject_notify_the_author(client, member_token, moderator_token, user_token):
    created = _create_draft_line(client, member_token, "Review Me")
    slug = created.json["slug"]
    author = User.find_by_email("member@localcrag.invalid.org")

    queue = client.get("/api/suggestions", token=moderator_token)
    assert queue.status_code == 200
    queued_line = next(item for item in queue.json["lines"] if item["slug"] == slug)
    assert queued_line["linePaths"] == []
    assert client.get("/api/suggestions", token=member_token).status_code == 401

    published = client.post(
        f"/api/lines/{slug}/publish",
        token=moderator_token,
        json={"message": "Looks good"},
    )
    assert published.status_code == 200, published.text
    assert published.json["publicationStatus"] == "published"
    note = Notification.query.filter_by(
        user_id=author.id,
        type=NotificationTypeEnum.SUGGESTION_PUBLISHED,
    ).first()
    assert note is not None
    assert note.message == "Looks good"
    public = client.get(f"/api/lines/{slug}")
    assert public.status_code == 200

    second = _create_draft_line(client, member_token, "Reject Me")
    rejected = client.post(
        f"/api/lines/{second.json['slug']}/reject",
        token=moderator_token,
        json={"message": "Duplicate"},
    )
    assert rejected.status_code == 204
    rejected_slug = second.json["slug"]
    for token in (None, user_token, member_token, moderator_token):
        gone = client.get(f"/api/lines/{rejected_slug}", token=token)
        assert gone.status_code == 404
        listed = client.get("/api/lines?area_slug=shark-attack&per_page=50", token=token)
        assert rejected_slug not in {item["slug"] for item in listed.json["items"]}
    rejection = Notification.query.filter_by(
        user_id=author.id,
        type=NotificationTypeEnum.SUGGESTION_REJECTED,
    ).first()
    assert rejection is not None
    assert rejection.message == "Duplicate"


def test_instance_setting_and_permission_block_new_suggestions(client, user_token, moderator_token):
    settings = InstanceSettings.return_it()
    settings.suggestions_enabled = False
    db.session.add(settings)
    db.session.commit()
    blocked = _create_draft_line(client, user_token, "Disabled")
    assert blocked.status_code == 401

    settings.suggestions_enabled = True
    db.session.add(settings)
    db.session.commit()
    user = User.find_by_email("user@localcrag.invalid.org")
    denied = client.put(
        f"/api/users/{user.id}/suggestion-permission",
        token=moderator_token,
        json={"suggestionsEnabled": False},
    )
    assert denied.status_code == 200, denied.text
    assert denied.json["suggestionsEnabled"] is False
    blocked_user = _create_draft_line(client, user_token, "Denied")
    assert blocked_user.status_code == 401
    assert Permission.global_deny(user.id, SUGGESTION_CREATE).effect == PermissionEffectEnum.DENY


def test_gym_mode_blocks_line_and_project_suggestions(client, member_token, moderator_token, gym_mode):
    blocked = _create_draft_line(client, member_token, "Gym Suggestion")
    assert blocked.status_code == 401, blocked.text

    project = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Gym Project", -1),
    )
    assert project.status_code == 201, project.text
    assert project.json["publicationStatus"] == "published"

    climbed = _boulder_line_payload("Gym First Ascent", 8)
    climbed["faSuggestionForProject"] = project.json["id"]
    refused = client.post("/api/areas/shark-attack/lines", token=member_token, json=climbed)
    assert refused.status_code == 401, refused.text


def test_member_path_sync_keeps_published_paths(client, member_token, moderator_token):
    created = _create_draft_line(client, member_token, "Drawn Draft")
    assert created.status_code == 201, created.text
    line = Line.find_by_slug(created.json["slug"])
    topo_image = TopoImage.query.filter_by(area_id=line.area_id).order_by(TopoImage.order_index.asc()).first()
    before = LinePath.query.filter_by(topo_image_id=topo_image.id).count()
    assert before > 0

    response = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=member_token,
        json={
            "linePaths": [
                {"line": str(line.id), "path": [10.0, 20.0, 30.0, 40.0, 50.0, 60.0]},
            ]
        },
    )
    assert response.status_code == 200, response.text
    after = LinePath.query.filter_by(topo_image_id=topo_image.id).all()
    assert len(after) == before + 1
    assert any(str(path.line_id) == str(line.id) for path in after)

    owner_image = client.get(f"/api/topo-images/{topo_image.id}", token=member_token).json
    assert str(line.id) in {path["line"]["id"] for path in owner_image["linePaths"]}
    moderator_image = client.get(f"/api/topo-images/{topo_image.id}", token=moderator_token).json
    assert str(line.id) in {path["line"]["id"] for path in moderator_image["linePaths"]}

    kept_paths = [
        {"id": str(path.id), "line": str(path.line_id), "path": path.path}
        for path in after
        if str(path.line_id) != str(line.id)
    ]
    moderator_sync = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=moderator_token,
        json={"linePaths": kept_paths},
    )
    assert moderator_sync.status_code == 200, moderator_sync.text
    assert LinePath.query.filter_by(topo_image_id=topo_image.id, line_id=line.id).count() == 1


def test_member_can_add_tabu_area_without_changing_existing_ones(client, member_token):
    created = _create_draft_line(client, member_token, "Tabu Draft")
    line = Line.find_by_slug(created.json["slug"])
    topo_image = TopoImage.query.filter_by(area_id=line.area_id).order_by(TopoImage.order_index.asc()).first()
    published_path = LinePath.query.filter_by(topo_image_id=topo_image.id).first()
    existing_area = {"id": "existing-tabu", "path": [1.0, 1.0, 20.0, 1.0, 20.0, 20.0]}
    db.session.add(
        TabuArea(
            id=existing_area["id"],
            topo_image_id=topo_image.id,
            path=existing_area["path"],
            order_index=0,
            created_by_id=published_path.line.created_by_id,
        )
    )
    published_path.tabu_area_ids = ["existing-tabu"]
    db.session.add(published_path)
    db.session.commit()

    new_area = {"id": "new-tabu", "path": [30.0, 30.0, 50.0, 30.0, 50.0, 50.0]}
    response = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=member_token,
        json={
            "tabuAreas": [new_area],
            "linePaths": [
                {
                    "line": str(line.id),
                    "path": [10.0, 20.0, 30.0, 40.0, 50.0, 60.0],
                    "tabuAreaIds": ["new-tabu", "existing-tabu"],
                },
            ],
        },
    )
    assert response.status_code == 200, response.text
    db.session.refresh(published_path)
    saved_ids = [
        area.id
        for area in TabuArea.query.filter_by(topo_image_id=topo_image.id).order_by(TabuArea.order_index.asc()).all()
    ]
    assert saved_ids == ["existing-tabu", "new-tabu"]
    own_path = LinePath.query.filter_by(topo_image_id=topo_image.id, line_id=line.id).one()
    assert own_path.tabu_area_ids == ["new-tabu", "existing-tabu"]
    assert published_path.tabu_area_ids == ["existing-tabu"]

    changed = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=member_token,
        json={
            "tabuAreas": [
                {"id": "existing-tabu", "path": [2.0, 2.0, 22.0, 2.0, 22.0, 22.0]},
                new_area,
            ],
            "linePaths": [
                {
                    "line": str(line.id),
                    "path": [10.0, 20.0, 30.0, 40.0, 50.0, 60.0],
                    "tabuAreaIds": ["new-tabu"],
                },
            ],
        },
    )
    assert changed.status_code == 400
    kept = TabuArea.query.filter_by(topo_image_id=topo_image.id, id="existing-tabu").one()
    assert kept.path == existing_area["path"]


def test_member_cannot_drop_unowned_tabu_area(client, member_token):
    created = _create_draft_line(client, member_token, "Unowned Tabu")
    line = Line.find_by_slug(created.json["slug"])
    topo_image = TopoImage.query.filter_by(area_id=line.area_id).order_by(TopoImage.order_index.asc()).first()
    published_path = LinePath.query.filter_by(topo_image_id=topo_image.id).first()
    stray_path = [4.0, 4.0, 12.0, 4.0, 12.0, 12.0]
    db.session.add(
        TabuArea(
            id="stray-tabu",
            topo_image_id=topo_image.id,
            path=stray_path,
            order_index=0,
            created_by_id=published_path.line.created_by_id,
        )
    )
    db.session.commit()

    response = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=member_token,
        json={
            "tabuAreas": [],
            "linePaths": [
                {"line": str(line.id), "path": [10.0, 20.0, 30.0, 40.0, 50.0, 60.0]},
            ],
        },
    )
    assert response.status_code == 200, response.text
    stray = TabuArea.query.filter_by(topo_image_id=topo_image.id, id="stray-tabu").one()
    assert stray.path == stray_path
    assert stray.created_by_id == published_path.line.created_by_id


def test_moderator_keeps_tabu_area_used_by_hidden_draft(client, member_token, moderator_token):
    created = _create_draft_line(client, member_token, "Hidden Tabu Draft")
    line = Line.find_by_slug(created.json["slug"])
    topo_image = TopoImage.query.filter_by(area_id=line.area_id).order_by(TopoImage.order_index.asc()).first()
    hidden = {"id": "hidden-tabu", "path": [5.0, 5.0, 15.0, 5.0, 15.0, 15.0]}
    drawn = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=member_token,
        json={
            "tabuAreas": [hidden],
            "linePaths": [
                {
                    "line": str(line.id),
                    "path": [10.0, 20.0, 30.0, 40.0, 50.0, 60.0],
                    "tabuAreaIds": ["hidden-tabu"],
                }
            ],
        },
    )
    assert drawn.status_code == 200, drawn.text

    published_paths = [
        {
            "id": str(path.id),
            "line": str(path.line_id),
            "path": path.path,
            "tabuAreaIds": path.tabu_area_ids or [],
        }
        for path in LinePath.query.filter_by(topo_image_id=topo_image.id).all()
        if path.line is not None and path.line.publication_status == PublicationStatusEnum.PUBLISHED
    ]
    kept_areas = [
        {"id": area.id, "path": area.path}
        for area in TabuArea.query.filter_by(topo_image_id=topo_image.id).all()
        if area.id != "hidden-tabu"
    ]
    moderator_sync = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=moderator_token,
        json={"linePaths": published_paths, "tabuAreas": kept_areas},
    )
    assert moderator_sync.status_code == 200, moderator_sync.text
    hidden_row = TabuArea.query.filter_by(topo_image_id=topo_image.id, id="hidden-tabu").one()
    assert hidden_row.path == hidden["path"]
    draft = LinePath.query.filter_by(topo_image_id=topo_image.id, line_id=line.id).one()
    assert draft.tabu_area_ids == ["hidden-tabu"]

    reshaped = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=moderator_token,
        json={
            "linePaths": published_paths,
            "tabuAreas": kept_areas + [{"id": "hidden-tabu", "path": [1.0, 1.0, 2.0, 1.0, 2.0, 2.0]}],
        },
    )
    assert reshaped.status_code == 400
    hidden_row = TabuArea.query.filter_by(topo_image_id=topo_image.id, id="hidden-tabu").one()
    assert hidden_row.path == hidden["path"]


def test_moderator_sync_keeps_omitted_archived_and_rejected_paths(client, moderator_token):
    archived_response = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Kept Archived", 10),
    )
    assert archived_response.status_code == 201, archived_response.text
    rejected_response = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Kept Rejected", 11),
    )
    assert rejected_response.status_code == 201, rejected_response.text
    draft_response = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Dropped Own Draft", 12),
    )
    assert draft_response.status_code == 201, draft_response.text

    archived = Line.find_by_slug(archived_response.json["slug"])
    rejected = Line.find_by_slug(rejected_response.json["slug"])
    own_draft = Line.find_by_slug(draft_response.json["slug"])
    topo_image = TopoImage.query.filter_by(area_id=archived.area_id).order_by(TopoImage.order_index.asc()).first()
    archived_path = [8.0, 8.0, 18.0, 8.0, 18.0, 18.0]
    rejected_path = [9.0, 9.0, 19.0, 9.0, 19.0, 19.0]
    hidden = {"id": "archived-only-tabu", "path": [6.0, 6.0, 16.0, 6.0, 16.0, 16.0]}
    drawn = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=moderator_token,
        json={
            "tabuAreas": [hidden],
            "linePaths": [
                {"line": str(archived.id), "path": archived_path, "tabuAreaIds": ["archived-only-tabu"]},
                {"line": str(rejected.id), "path": rejected_path},
                {"line": str(own_draft.id), "path": [7.0, 7.0, 17.0, 7.0, 17.0, 17.0]},
            ],
        },
    )
    assert drawn.status_code == 200, drawn.text

    archived.publication_status = PublicationStatusEnum.ARCHIVED
    rejected.publication_status = PublicationStatusEnum.REJECTED
    own_draft.publication_status = PublicationStatusEnum.DRAFT
    db.session.commit()

    omitted = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=moderator_token,
        json={"tabuAreas": [], "linePaths": []},
    )
    assert omitted.status_code == 200, omitted.text
    kept_archived = LinePath.query.filter_by(topo_image_id=topo_image.id, line_id=archived.id).one()
    assert kept_archived.path == archived_path
    kept_rejected = LinePath.query.filter_by(topo_image_id=topo_image.id, line_id=rejected.id).one()
    assert kept_rejected.path == rejected_path
    assert LinePath.query.filter_by(topo_image_id=topo_image.id, line_id=own_draft.id).count() == 0
    area = TabuArea.query.filter_by(topo_image_id=topo_image.id, id="archived-only-tabu").one()
    assert area.path == hidden["path"]


def test_moderator_can_edit_tabu_area_owned_by_someone_else(client, moderator_token):
    stairs = Line.find_by_slug("the-vessel")
    topo_image = TopoImage.query.filter_by(area_id=stairs.area_id).order_by(TopoImage.order_index.desc()).first()
    owner_id = stairs.created_by_id
    updated = [11.0, 11.0, 21.0, 11.0, 21.0, 21.0]
    db.session.add(
        TabuArea(
            id="owned-by-someone-else",
            topo_image_id=topo_image.id,
            path=[10.0, 10.0, 20.0, 10.0, 20.0, 20.0],
            order_index=0,
            created_by_id=owner_id,
        )
    )
    db.session.commit()

    response = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=moderator_token,
        json={
            "tabuAreas": [{"id": "owned-by-someone-else", "path": updated}],
            "linePaths": [
                {
                    "line": str(stairs.id),
                    "path": [1, 2, 3, 4],
                    "tabuAreaIds": ["owned-by-someone-else"],
                }
            ],
        },
    )
    assert response.status_code == 200, response.text
    row = TabuArea.query.filter_by(topo_image_id=topo_image.id, id="owned-by-someone-else").one()
    assert row.path == updated
    assert row.created_by_id == owner_id


def test_member_line_editor_lists_only_own_drafts(client, member_token, user_token, moderator_token):
    anonymous = client.get("/api/lines/for-line-editor/shark-attack")
    assert anonymous.status_code == 401
    published = client.get("/api/lines/for-line-editor/shark-attack", token=moderator_token)
    assert published.status_code == 200
    assert len(published.json) >= 1

    before_draft = client.get("/api/lines/for-line-editor/shark-attack", token=member_token)
    assert before_draft.status_code == 200
    assert before_draft.json == []

    created = _create_draft_line(client, member_token, "Own Draft")
    other = _create_draft_line(client, user_token, "Other Draft")
    own = client.get("/api/lines/for-line-editor/shark-attack", token=member_token)
    assert own.status_code == 200
    assert [item["slug"] for item in own.json] == [created.json["slug"]]

    line = Line.find_by_slug(created.json["slug"])
    topo_image = TopoImage.query.filter_by(area_id=line.area_id).order_by(TopoImage.order_index.asc()).first()
    published_path_count = LinePath.query.filter_by(topo_image_id=topo_image.id).count()
    blocked = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=member_token,
        json={
            "linePaths": [
                {"line": published.json[0]["id"], "path": [10.0, 20.0, 30.0, 40.0, 50.0, 60.0]},
            ]
        },
    )
    assert blocked.status_code == 400
    other_line = Line.find_by_slug(other.json["slug"])
    blocked_other = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=member_token,
        json={
            "linePaths": [
                {"line": str(other_line.id), "path": [10.0, 20.0, 30.0, 40.0, 50.0, 60.0]},
            ]
        },
    )
    assert blocked_other.status_code == 400
    assert LinePath.query.filter_by(topo_image_id=topo_image.id).count() == published_path_count


def test_member_can_add_draft_topo_image(client, member_token, user_token, moderator_token):
    file = File.query.first()
    response = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json={"image": str(file.id), "title": "Draft wall", "description": None, "mapMarkers": []},
    )
    assert response.status_code == 201, response.text
    assert response.json["publicationStatus"] == "draft"
    image_id = response.json["id"]

    hidden = client.get(f"/api/topo-images/{image_id}", token=user_token)
    assert hidden.status_code == 404
    visible = client.get(f"/api/topo-images/{image_id}", token=member_token)
    assert visible.status_code == 200

    images = client.get("/api/areas/shark-attack/topo-images", token=user_token).json
    assert image_id not in {image["id"] for image in images}
    moderator_images = client.get("/api/areas/shark-attack/topo-images", token=moderator_token).json
    assert image_id in {image["id"] for image in moderator_images}
    visible_to_moderator = client.get(f"/api/topo-images/{image_id}", token=moderator_token)
    assert visible_to_moderator.status_code == 200
    own_images = client.get("/api/areas/shark-attack/topo-images", token=member_token).json
    assert image_id in {image["id"] for image in own_images}

    queue = client.get("/api/suggestions", token=moderator_token)
    assert queue.status_code == 200
    queued_image = next(item for item in queue.json["topoImages"] if item["id"] == image_id)
    assert queued_image["image"]["id"] == str(file.id)
    assert queued_image["createdBy"]["firstname"] == "member"
    assert queued_image["createdBy"]["lastname"] == "member"


def test_rejecting_draft_topo_image_deletes_line_paths(client, member_token, moderator_token):
    created = _create_draft_line(client, member_token, "Path On Draft Image")
    assert created.status_code == 201, created.text
    line = Line.find_by_slug(created.json["slug"])
    published_image = (
        TopoImage.query.filter_by(area_id=line.area_id, publication_status=PublicationStatusEnum.PUBLISHED)
        .order_by(TopoImage.order_index.asc())
        .first()
    )
    file = File.query.first()
    image_response = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json={"image": str(file.id), "title": "Reject me", "description": None, "mapMarkers": []},
    )
    assert image_response.status_code == 201, image_response.text
    image_id = image_response.json["id"]

    on_draft = client.put(
        f"/api/topo-images/{image_id}/line-paths",
        token=member_token,
        json={"linePaths": [{"line": str(line.id), "path": [10.0, 20.0, 30.0, 40.0, 50.0, 60.0]}]},
    )
    assert on_draft.status_code == 200, on_draft.text
    on_published = client.put(
        f"/api/topo-images/{published_image.id}/line-paths",
        token=member_token,
        json={"linePaths": [{"line": str(line.id), "path": [12.0, 22.0, 32.0, 42.0, 52.0, 62.0]}]},
    )
    assert on_published.status_code == 200, on_published.text

    rejected = client.post(f"/api/topo-images/{image_id}/reject", token=moderator_token, json={})
    assert rejected.status_code == 204, rejected.text
    kept = TopoImage.query.filter_by(id=image_id).first()
    assert kept is not None
    assert kept.publication_status == PublicationStatusEnum.REJECTED
    assert LinePath.query.filter_by(topo_image_id=image_id).count() == 0
    assert LinePath.query.filter_by(line_id=line.id, topo_image_id=published_image.id).count() == 1

    queue = client.get("/api/suggestions", token=moderator_token)
    assert queue.status_code == 200
    queued_line = next(item for item in queue.json["lines"] if item["slug"] == created.json["slug"])
    assert all(path["topoImage"]["id"] != image_id for path in queued_line["linePaths"])
    assert image_id not in {item["id"] for item in queue.json["topoImages"]}


def test_moderator_cannot_delete_another_users_draft(client, member_token, moderator_token):
    created = _create_draft_line(client, member_token, "Not Their Draft")
    assert created.status_code == 201, created.text
    slug = created.json["slug"]

    denied = client.delete(f"/api/lines/{slug}", token=moderator_token)
    assert denied.status_code == 401
    denied_edit = client.put(
        f"/api/lines/{slug}",
        token=moderator_token,
        json=_boulder_line_payload("Not Their Edit", 10),
    )
    assert denied_edit.status_code == 401
    assert Line.find_by_slug(slug).publication_status == PublicationStatusEnum.DRAFT

    file = File.query.first()
    image = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json={"image": str(file.id), "title": "Not Their Image", "description": None, "mapMarkers": []},
    )
    assert image.status_code == 201, image.text
    image_id = image.json["id"]
    denied_image = client.delete(f"/api/topo-images/{image_id}", token=moderator_token)
    assert denied_image.status_code == 401
    denied_image_edit = client.put(
        f"/api/topo-images/{image_id}",
        token=moderator_token,
        json={"image": str(file.id), "title": "Changed", "description": None, "mapMarkers": []},
    )
    assert denied_image_edit.status_code == 401
    assert TopoImage.query.filter_by(id=image_id).first().publication_status == PublicationStatusEnum.DRAFT

    deleted = client.delete(f"/api/lines/{slug}", token=member_token)
    assert deleted.status_code == 204
    assert Line.query.filter_by(slug=slug).first() is None


def test_suggestion_does_not_change_secret_or_closure_schedules(client, member_token):
    area = Area.find_by_slug("shark-attack")
    area.secret = True
    db.session.commit()

    payload = _boulder_line_payload("Secret Suggestion", 10)
    payload["secret"] = False
    payload["closureSchedules"] = [
        {
            "scheduleType": "ANNUAL",
            "reason": "Nesting",
            "startMonth": 1,
            "startDay": 1,
            "endMonth": 3,
            "endDay": 1,
        }
    ]
    created = client.post("/api/areas/shark-attack/lines", token=member_token, json=payload)
    assert created.status_code == 201, created.text
    line = Line.find_by_slug(created.json["slug"])
    assert line.secret is True
    assert line.closure_schedules == []
    assert Area.find_by_slug("shark-attack").secret is True

    payload["name"] = "Secret Suggestion Edit"
    payload["secret"] = False
    updated = client.put(f"/api/lines/{line.slug}", token=member_token, json=payload)
    assert updated.status_code == 200, updated.text
    db.session.refresh(line)
    assert line.secret is True
    assert line.closure_schedules == []
    assert Area.find_by_slug("shark-attack").secret is True


def test_moderator_can_reorder_while_a_rejected_image_exists(client, member_token, moderator_token):
    file = File.query.first()
    created = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json={"image": str(file.id), "title": "Reorder around me", "description": None, "mapMarkers": []},
    )
    assert created.status_code == 201, created.text
    image_id = created.json["id"]
    rejected = client.post(f"/api/topo-images/{image_id}/reject", token=moderator_token, json={})
    assert rejected.status_code == 204, rejected.text
    kept = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json={"image": str(file.id), "title": "Still a draft", "description": None, "mapMarkers": []},
    )
    assert kept.status_code == 201, kept.text

    images = client.get("/api/areas/shark-attack/topo-images", token=moderator_token).json
    assert image_id not in {image["id"] for image in images}
    assert kept.json["id"] in {image["id"] for image in images}
    order = {image["id"]: index for index, image in enumerate(images)}
    response = client.put(
        "/api/areas/shark-attack/topo-images/update-order",
        token=moderator_token,
        json=order,
    )
    assert response.status_code == 200, response.text


def test_only_draft_owner_can_draw_or_reorder_a_draft_topo_image(client, member_token, moderator_token):
    file = File.query.first()
    created = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json={"image": str(file.id), "title": "Owner draws", "description": None, "mapMarkers": []},
    )
    assert created.status_code == 201, created.text
    image_id = created.json["id"]
    line = _create_draft_line(client, member_token, "Line On Draft Image")
    assert line.status_code == 201, line.text
    line_id = Line.find_by_slug(line.json["slug"]).id

    drawn = client.put(
        f"/api/topo-images/{image_id}/line-paths",
        token=member_token,
        json={"linePaths": [{"line": str(line_id), "path": [10.0, 20.0, 30.0, 40.0, 50.0, 60.0]}]},
    )
    assert drawn.status_code == 200, drawn.text
    path = LinePath.query.filter_by(topo_image_id=image_id, line_id=line_id).one()

    blocked_draw = client.put(
        f"/api/topo-images/{image_id}/line-paths",
        token=moderator_token,
        json={
            "linePaths": [
                {"id": str(path.id), "line": str(line_id), "path": [11.0, 21.0, 31.0, 41.0, 51.0, 61.0]},
            ]
        },
    )
    assert blocked_draw.status_code == 401
    db.session.refresh(path)
    assert path.path == [10.0, 20.0, 30.0, 40.0, 50.0, 60.0]

    blocked_order = client.put(
        f"/api/topo-images/{image_id}/line-paths/update-order",
        token=moderator_token,
        json={str(path.id): 0},
    )
    assert blocked_order.status_code == 401
    owner_order = client.put(
        f"/api/topo-images/{image_id}/line-paths/update-order",
        token=member_token,
        json={str(path.id): 0},
    )
    assert owner_order.status_code == 200, owner_order.text

    blocked_delete = client.delete(f"/api/line-paths/{path.id}", token=moderator_token)
    assert blocked_delete.status_code == 401
    assert LinePath.query.filter_by(id=path.id).count() == 1

    published = TopoImage.query.filter_by(publication_status=PublicationStatusEnum.PUBLISHED).first()
    blocked_published_order = client.put(
        f"/api/topo-images/{published.id}/line-paths/update-order",
        token=member_token,
        json={},
    )
    assert blocked_published_order.status_code == 401


def _points(user) -> int:
    db.session.expire_all()
    total = (
        db.session.query(db.func.coalesce(db.func.sum(TopoPointEvent.points), 0))
        .filter(TopoPointEvent.user_id == user.id)
        .scalar()
    )
    return int(total or 0)


def test_project_climbed_suggestion_updates_the_project_on_publish(client, member_token, moderator_token):
    author = User.find_by_email("member@localcrag.invalid.org")
    publisher = User.find_by_email("moderator@localcrag.invalid.org")
    author_before = _points(author)

    project = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Open Project", -1),
    )
    assert project.status_code == 201, project.text
    project_id = project.json["id"]

    climbed = _boulder_line_payload("Climbed Project", 10)
    climbed["faName"] = "Aidan Roberts"
    climbed["faYear"] = 2024
    climbed["faSuggestionForProject"] = project_id
    created = client.post("/api/areas/shark-attack/lines", token=member_token, json=climbed)
    assert created.status_code == 201, created.text
    assert created.json["publicationStatus"] == "draft"
    draft_id = created.json["id"]
    draft_slug = created.json["slug"]

    unchanged = Line.find_by_id(project_id)
    assert unchanged.author_grade_value == -1
    assert unchanged.name == "Open Project"

    queue = client.get("/api/suggestions", token=moderator_token)
    queued = next(item for item in queue.json["lines"] if item["id"] == draft_id)
    assert queued["faSuggestionForProject"]["name"] == "Open Project"
    assert queued["faSuggestionForProject"]["slug"] == project.json["slug"]

    db.session.refresh(author)
    assert _points(author) == author_before
    publisher_before = _points(publisher)
    if hasattr(g, "topo_points_delta"):
        del g.topo_points_delta

    published = client.post(
        f"/api/lines/{draft_slug}/publish",
        token=moderator_token,
        json={"message": "Nice"},
    )
    assert published.status_code == 200, published.text
    assert published.headers.get("X-Topo-Points-Delta", "0") == "0"
    assert published.json["id"] == project_id
    assert published.json["name"] == "Climbed Project"
    assert published.json["authorGradeValue"] == 10
    assert published.json["faName"] == "Aidan Roberts"
    assert published.json["publicationStatus"] == "published"
    assert published.json["slug"] == draft_slug
    assert Line.query.filter_by(id=draft_id).first() is None

    assert _points(author) == author_before
    assert _points(publisher) == publisher_before

    history = HistoryItem.query.filter_by(object_id=project_id, property_name="grade_value").one()
    assert history.type == HistoryItemTypeEnum.UPDATED
    assert history.old_value == "-1"
    assert history.new_value == "10"
    assert str(history.created_by_id) == str(author.id)

    note = Notification.query.filter_by(
        user_id=author.id,
        type=NotificationTypeEnum.SUGGESTION_PUBLISHED,
        entity_id=project_id,
    ).one()
    assert note.message == "Nice"


def test_rejecting_a_project_climbed_suggestion_leaves_the_project(client, member_token, moderator_token):
    project = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Still Open", -1),
    )
    assert project.status_code == 201, project.text
    climbed = _boulder_line_payload("Not Applied", 8)
    climbed["faSuggestionForProject"] = project.json["id"]
    created = client.post("/api/areas/shark-attack/lines", token=member_token, json=climbed)
    assert created.status_code == 201, created.text

    rejected = client.post(
        f"/api/lines/{created.json['slug']}/reject",
        token=moderator_token,
        json={"message": "Not this grade"},
    )
    assert rejected.status_code == 204, rejected.text
    target = Line.find_by_id(project.json["id"])
    assert target.author_grade_value == -1
    assert target.name == "Still Open"
    draft = Line.find_by_id(created.json["id"])
    assert draft.publication_status == PublicationStatusEnum.REJECTED


def test_project_climbed_suggestion_rejects_invalid_targets(client, member_token, moderator_token):
    project = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Target Project", -1),
    )
    assert project.status_code == 201, project.text
    still_a_project = _boulder_line_payload("Still A Project", -1)
    still_a_project["faSuggestionForProject"] = project.json["id"]
    refused = client.post("/api/areas/shark-attack/lines", token=member_token, json=still_a_project)
    assert refused.status_code == 400, refused.text

    graded = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Already Graded", 6),
    )
    assert graded.status_code == 201, graded.text
    onto_graded = _boulder_line_payload("Onto Graded", 7)
    onto_graded["faSuggestionForProject"] = graded.json["id"]
    refused_graded = client.post("/api/areas/shark-attack/lines", token=member_token, json=onto_graded)
    assert refused_graded.status_code == 400, refused_graded.text

    moderator_update = _boulder_line_payload("Moderator Update", 9)
    moderator_update["faSuggestionForProject"] = project.json["id"]
    refused_moderator = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=moderator_update)
    assert refused_moderator.status_code == 400, refused_moderator.text

    settings = InstanceSettings.return_it()
    settings.suggestions_enabled = False
    db.session.commit()
    try:
        ordinary = client.post(
            "/api/areas/shark-attack/lines",
            token=member_token,
            json=_boulder_line_payload("Ordinary While Off", 4),
        )
        assert ordinary.status_code == 401, ordinary.text
        allowed = _boulder_line_payload("Climbed While Off", 11)
        allowed["faSuggestionForProject"] = project.json["id"]
        climbed = client.post("/api/areas/shark-attack/lines", token=member_token, json=allowed)
        assert climbed.status_code == 201, climbed.text
        assert climbed.json["publicationStatus"] == "draft"
    finally:
        settings.suggestions_enabled = True
        db.session.commit()


def test_suggestion_ban_also_blocks_project_climbed_suggestions(client, user_token, moderator_token):
    project = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Banned Target Project", -1),
    )
    assert project.status_code == 201, project.text
    user = User.find_by_email("user@localcrag.invalid.org")
    denied = client.put(
        f"/api/users/{user.id}/suggestion-permission",
        token=moderator_token,
        json={"suggestionsEnabled": False},
    )
    assert denied.status_code == 200, denied.text

    climbed = _boulder_line_payload("Banned First Ascent", 8)
    climbed["faSuggestionForProject"] = project.json["id"]
    refused = client.post("/api/areas/shark-attack/lines", token=user_token, json=climbed)
    assert refused.status_code == 401, refused.text

    # The ban applies while the instance setting is off too.
    settings = InstanceSettings.return_it()
    settings.suggestions_enabled = False
    db.session.commit()
    try:
        refused_while_off = client.post("/api/areas/shark-attack/lines", token=user_token, json=climbed)
        assert refused_while_off.status_code == 401, refused_while_off.text
    finally:
        settings.suggestions_enabled = True
        db.session.commit()
    assert Line.query.filter_by(name="Banned First Ascent").count() == 0


def test_suggestion_creation_is_rate_limited_per_author(client, member_token, user_token, moderator_token, monkeypatch):
    monkeypatch.setattr("util.suggestions.SUGGESTION_CREATE_MAX", 3)
    file = File.query.first()
    image_body = {"image": str(file.id), "title": "Rate limited wall", "description": None, "mapMarkers": []}
    current_app.config["MAIL_RATE_LIMIT_ENABLED"] = True
    try:
        # Draft lines and draft topo images share one cap.
        assert _create_draft_line(client, member_token, "Limited 1").status_code == 201
        assert _create_draft_line(client, member_token, "Limited 2").status_code == 201
        image = client.post("/api/areas/shark-attack/topo-images", token=member_token, json=image_body)
        assert image.status_code == 201, image.text
        refused_line = _create_draft_line(client, member_token, "Limited 3")
        assert refused_line.status_code == 429, refused_line.text
        assert refused_line.json["message"] == "TOO_MANY_REQUESTS"
        refused_image = client.post("/api/areas/shark-attack/topo-images", token=member_token, json=image_body)
        assert refused_image.status_code == 429, refused_image.text
        assert Line.query.filter_by(name="Limited 3").count() == 0

        # The cap is per author, and moderators are not limited.
        assert _create_draft_line(client, user_token, "Other Author").status_code == 201
        for index in range(4):
            published = _create_draft_line(client, moderator_token, f"Moderator Line {index}")
            assert published.status_code == 201, published.text
    finally:
        current_app.config["MAIL_RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_a_user_cannot_suggest_the_same_project_twice(client, member_token, user_token, moderator_token):
    project = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Twice Project", -1),
    )
    assert project.status_code == 201, project.text
    project_slug = project.json["slug"]

    first = _boulder_line_payload("First Report", 8)
    first["faSuggestionForProject"] = project.json["id"]
    created = client.post("/api/areas/shark-attack/lines", token=member_token, json=first)
    assert created.status_code == 201, created.text

    detail = client.get(f"/api/lines/{project_slug}", token=member_token)
    assert detail.status_code == 200, detail.text
    assert detail.json["pendingProjectClimbedSuggestion"]["slug"] == created.json["slug"]
    assert detail.json["pendingProjectClimbedSuggestion"]["own"] is True
    anonymous = client.get(f"/api/lines/{project_slug}")
    assert anonymous.json["pendingProjectClimbedSuggestion"]["slug"] is None
    assert anonymous.json["pendingProjectClimbedSuggestion"]["own"] is False
    assert client.get(f"/api/lines/{created.json['slug']}").status_code == 404

    duplicate = _boulder_line_payload("Second Report", 9)
    duplicate["faSuggestionForProject"] = project.json["id"]
    refused = client.post("/api/areas/shark-attack/lines", token=member_token, json=duplicate)
    assert refused.status_code == 400, refused.text
    assert refused.json["message"] == "PROJECT_CLIMBED_ALREADY_SUGGESTED"

    other = _boulder_line_payload("Someone Else", 7)
    other["faSuggestionForProject"] = project.json["id"]
    taken = client.post("/api/areas/shark-attack/lines", token=user_token, json=other)
    assert taken.status_code == 400, taken.text
    assert taken.json["message"] == "PROJECT_CLIMBED_ALREADY_SUGGESTED"
    stranger = client.get(f"/api/lines/{project_slug}", token=user_token)
    assert stranger.json["pendingProjectClimbedSuggestion"]["slug"] is None
    assert stranger.json["pendingProjectClimbedSuggestion"]["own"] is False
    assert client.get(f"/api/lines/{created.json['slug']}", token=user_token).status_code == 404
    moderator_view = client.get(f"/api/lines/{project_slug}", token=moderator_token)
    assert moderator_view.json["pendingProjectClimbedSuggestion"]["slug"] == created.json["slug"]
    assert moderator_view.json["pendingProjectClimbedSuggestion"]["own"] is False

    rejected = client.post(
        f"/api/lines/{created.json['slug']}/reject",
        token=moderator_token,
        json={"message": "Try again"},
    )
    assert rejected.status_code == 204, rejected.text
    again = _boulder_line_payload("After Rejection", 10)
    again["faSuggestionForProject"] = project.json["id"]
    resubmitted = client.post("/api/areas/shark-attack/lines", token=member_token, json=again)
    assert resubmitted.status_code == 201, resubmitted.text


def test_open_fa_suggestion_replaces_the_project_on_the_topo(client, member_token, user_token, moderator_token):
    project = client.post(
        "/api/areas/shark-attack/lines",
        token=moderator_token,
        json=_boulder_line_payload("Hidden Project", -1),
    )
    assert project.status_code == 201, project.text
    project_line = Line.find_by_id(project.json["id"])
    topo_image = TopoImage.query.filter_by(
        area_id=project_line.area_id, publication_status=PublicationStatusEnum.PUBLISHED
    ).first()
    drawn = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=moderator_token,
        json={
            "linePaths": [
                {"id": str(path.id), "line": str(path.line_id), "path": path.path}
                for path in LinePath.query.filter_by(topo_image_id=topo_image.id).all()
            ]
            + [{"line": project.json["id"], "path": [1.0, 2.0, 3.0, 4.0, 5.0, 6.0]}],
        },
    )
    assert drawn.status_code == 200, drawn.text

    climbed = _boulder_line_payload("Visible Suggestion", 12)
    climbed["faSuggestionForProject"] = project.json["id"]
    created = client.post("/api/areas/shark-attack/lines", token=member_token, json=climbed)
    assert created.status_code == 201, created.text

    anonymous_image = client.get(f"/api/topo-images/{topo_image.id}").json
    assert any(path["line"]["id"] == project.json["id"] for path in anonymous_image["linePaths"])
    assert all(path["line"]["name"] != "Visible Suggestion" for path in anonymous_image["linePaths"])

    anonymous_listed = client.get("/api/lines?area_slug=shark-attack&per_page=100").json
    anonymous_names = {item["name"] for item in anonymous_listed["items"]}
    assert "Visible Suggestion" not in anonymous_names
    assert "Hidden Project" in anonymous_names

    owner_image = client.get(f"/api/topo-images/{topo_image.id}", token=member_token).json
    shown = next(path["line"] for path in owner_image["linePaths"] if path["line"]["name"] == "Visible Suggestion")
    assert shown["id"] == created.json["id"]
    assert shown["publicationStatus"] == "draft"
    assert shown["authorGradeValue"] == 12
    assert all(path["line"]["id"] != project.json["id"] for path in owner_image["linePaths"])

    owner_listed = client.get("/api/lines?area_slug=shark-attack&per_page=100", token=member_token).json
    owner_names = {item["name"] for item in owner_listed["items"]}
    assert "Visible Suggestion" in owner_names
    assert "Hidden Project" not in owner_names

    stranger_image = client.get(f"/api/topo-images/{topo_image.id}", token=user_token).json
    assert any(path["line"]["id"] == project.json["id"] for path in stranger_image["linePaths"])
    assert all(path["line"]["name"] != "Visible Suggestion" for path in stranger_image["linePaths"])

    hidden = client.get(f"/api/lines/{created.json['slug']}", token=user_token)
    assert hidden.status_code == 404

    suggestion = client.get(f"/api/lines/{created.json['slug']}", token=member_token)
    assert suggestion.status_code == 200, suggestion.text
    assert suggestion.json["name"] == "Visible Suggestion"
    assert len(suggestion.json["linePaths"]) >= 1

    moderator_image = client.get(f"/api/topo-images/{topo_image.id}", token=moderator_token).json
    assert any(path["line"]["id"] == created.json["id"] for path in moderator_image["linePaths"])

    rejected = client.post(
        f"/api/lines/{created.json['slug']}/reject",
        token=moderator_token,
        json={"message": "Not the grade"},
    )
    assert rejected.status_code == 204, rejected.text

    restored = client.get(f"/api/topo-images/{topo_image.id}").json
    assert any(path["line"]["id"] == project.json["id"] for path in restored["linePaths"])
    assert all(path["line"]["name"] != "Visible Suggestion" for path in restored["linePaths"])
    hidden = client.get(f"/api/lines/{created.json['slug']}")
    assert hidden.status_code == 404
    listed_again = client.get("/api/lines?area_slug=shark-attack&per_page=100").json
    assert "Hidden Project" in {item["name"] for item in listed_again["items"]}


def _member_draft_on_image(client, member_token):
    created = _create_draft_line(client, member_token, "Tabu Draft")
    assert created.status_code == 201, created.text
    line = Line.find_by_slug(created.json["slug"])
    topo_image = TopoImage.query.filter_by(area_id=line.area_id).order_by(TopoImage.order_index.asc()).first()
    return line, topo_image


def test_member_tabu_area_no_draft_uses_is_not_stored(client, member_token):
    line, topo_image = _member_draft_on_image(client, member_token)
    before = TabuArea.query.filter_by(topo_image_id=topo_image.id).count()

    dropped = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=member_token,
        json={
            "tabuAreas": [{"id": "stray-new", "path": [30.0, 30.0, 50.0, 30.0, 50.0, 50.0]}],
            "linePaths": [{"line": str(line.id), "path": [10.0, 20.0, 30.0, 40.0], "tabuAreaIds": []}],
        },
    )
    assert dropped.status_code == 200, dropped.text
    assert TabuArea.query.filter_by(topo_image_id=topo_image.id).count() == before

    used = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=member_token,
        json={
            "tabuAreas": [{"id": "used-new", "path": [30.0, 30.0, 50.0, 30.0, 50.0, 50.0]}],
            "linePaths": [{"line": str(line.id), "path": [10.0, 20.0, 30.0, 40.0], "tabuAreaIds": ["used-new"]}],
        },
    )
    assert used.status_code == 200, used.text
    assert TabuArea.query.filter_by(topo_image_id=topo_image.id, id="used-new").count() == 1


def test_tabu_areas_are_capped(client, member_token, moderator_token):
    line, topo_image = _member_draft_on_image(client, member_token)
    many = [
        {"id": f"tabu-{index}", "path": [1.0, 1.0, 2.0, 1.0, 2.0, 2.0]} for index in range(MAX_TABU_AREAS_PER_IMAGE + 1)
    ]
    member = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=member_token,
        json={
            "tabuAreas": many,
            "linePaths": [
                {"line": str(line.id), "path": [10.0, 20.0, 30.0, 40.0], "tabuAreaIds": [a["id"] for a in many]}
            ],
        },
    )
    assert member.status_code == 400, member.text
    assert member.json["message"] == "TOO_MANY_TABU_AREAS"
    moderator = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths", token=moderator_token, json={"tabuAreas": many, "linePaths": []}
    )
    assert moderator.status_code == 400, moderator.text
    assert moderator.json["message"] == "TOO_MANY_TABU_AREAS"

    long_id = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=moderator_token,
        json={"tabuAreas": [{"id": "x" * 65, "path": [1.0, 1.0, 2.0, 1.0, 2.0, 2.0]}], "linePaths": []},
    )
    assert long_id.status_code == 400, long_id.text
    huge_polygon = client.put(
        f"/api/topo-images/{topo_image.id}/line-paths",
        token=moderator_token,
        json={"tabuAreas": [{"id": "huge", "path": [1.0] * (MAX_TABU_POLYGON_VALUES + 2)}], "linePaths": []},
    )
    assert huge_polygon.status_code == 400, huge_polygon.text
    assert huge_polygon.json["message"] == "TABU_AREA_TOO_LARGE"
