"""Who may see the entity a notification points at (``util.notification_visibility``).

A matrix of recipients (anonymous, plain user, member, moderator, …) against secret,
draft and rejected topo entities and the ascents, map markers, comments and moderator
tasks that hang off them.
"""

import uuid

import pytest

from extensions import db
from models.area import Area
from models.ascent import Ascent
from models.comment import Comment
from models.crag import Crag
from models.enums.map_marker_type_enum import MapMarkerType
from models.enums.notification_type_enum import NotificationTypeEnum
from models.enums.publication_status_enum import PublicationStatusEnum
from models.line import Line
from models.map_marker import MapMarker
from models.moderator_task import ModeratorTask
from models.notification import Notification
from models.sector import Sector
from models.topo_image import TopoImage
from models.user import User
from util.notification_visibility import (
    user_can_see_entity,
    user_can_see_entity_ref,
    user_can_see_notification,
)
from util.notifications import create_notification_for_user

ROLE_EMAILS = {
    "user": "user@localcrag.invalid.org",
    "member": "member@localcrag.invalid.org",
    "moderator": "moderator@localcrag.invalid.org",
}


def _recipient(kind: str):
    """The recipient of a notification. ``other_member`` is a member who did not create any draft."""
    if kind == "anonymous":
        return None
    if kind == "other_member":
        return User(id=uuid.uuid4(), member=True, moderator=False, admin=False)
    if kind == "admin_only":
        return User(id=uuid.uuid4(), member=False, moderator=False, admin=True)
    return User.find_by_email(ROLE_EMAILS[kind])


def _member_id():
    return User.find_by_email(ROLE_EMAILS["member"]).id


def _vessel() -> Line:
    return Line.find_by_slug("the-vessel")


def _spreader() -> Line:
    return Line.find_by_slug("super-spreader")


def _spreader_ascent() -> Ascent:
    return Ascent.query.filter_by(line_id=_spreader().id).first()


def _image() -> TopoImage:
    return TopoImage.query.filter_by(order_index=0).first()


def _draft(entity, status=PublicationStatusEnum.DRAFT):
    entity.publication_status = status
    entity.created_by_id = _member_id()
    db.session.flush()
    return entity


def _marker(**target) -> MapMarker:
    marker = MapMarker(type=MapMarkerType.OTHER, lat=46.2, lng=8.8, name="Marker", **target)
    db.session.add(marker)
    db.session.flush()
    return marker


def _comment_on(target) -> Comment:
    comment = Comment(message="<p>Note</p>", created_by_id=_member_id())
    comment.object = target
    db.session.add(comment)
    db.session.flush()
    return comment


def _secret(entity):
    entity.secret = True
    db.session.flush()
    return entity


# --- scenarios: each returns the entity a notification would point at ---------------------------


def published_line():
    return _vessel()


def archived_line():
    return _draft(_vessel(), PublicationStatusEnum.ARCHIVED)


def secret_line():
    return _secret(_vessel())


def line_in_secret_area():
    _secret(Area.find_by_slug("shark-attack"))
    return _vessel()


def area_in_secret_sector():
    _secret(Sector.find_by_slug("pampelmousse"))
    return Area.find_by_slug("shark-attack")


def sector_in_secret_crag():
    _secret(Crag.find_by_slug("brione"))
    return Sector.find_by_slug("pampelmousse")


def secret_crag():
    return _secret(Crag.find_by_slug("brione"))


def topo_image_in_secret_area():
    _secret(Area.find_by_slug("shark-attack"))
    return _image()


def draft_line():
    return _draft(_vessel())


def rejected_line():
    return _draft(_vessel(), PublicationStatusEnum.REJECTED)


def ascent_on_published_line():
    return _spreader_ascent()


def ascent_on_secret_line():
    _secret(_spreader())
    return _spreader_ascent()


def ascent_on_line_in_secret_crag():
    _secret(Crag.find_by_slug("brione"))
    return _spreader_ascent()


def ascent_on_draft_line():
    _draft(_spreader())
    return _spreader_ascent()


def ascent_on_rejected_line():
    _draft(_spreader(), PublicationStatusEnum.REJECTED)
    return _spreader_ascent()


def marker_on_published_area():
    return _marker(area_id=Area.get_id_by_slug("shark-attack"))


def marker_on_secret_crag():
    return _marker(crag_id=_secret(Crag.find_by_slug("brione")).id)


def marker_on_secret_sector():
    return _marker(sector_id=_secret(Sector.find_by_slug("pampelmousse")).id)


def marker_on_area_in_secret_sector():
    _secret(Sector.find_by_slug("pampelmousse"))
    return _marker(area_id=Area.get_id_by_slug("shark-attack"))


def marker_on_secret_area():
    return _marker(area_id=_secret(Area.find_by_slug("shark-attack")).id)


def marker_on_topo_image_in_secret_area():
    _secret(Area.find_by_slug("shark-attack"))
    return _marker(topo_image_id=_image().id)


def marker_on_draft_topo_image():
    return _marker(topo_image_id=_draft(_image()).id)


def marker_on_rejected_topo_image():
    return _marker(topo_image_id=_draft(_image(), PublicationStatusEnum.REJECTED).id)


def comment_on_secret_line():
    return _comment_on(secret_line())


def comment_on_draft_line():
    return _comment_on(draft_line())


def comment_on_ascent_on_secret_line():
    return _comment_on(ascent_on_secret_line())


def moderator_task():
    task = ModeratorTask(title="Check grades")
    task.object = _vessel()
    db.session.add(task)
    db.session.flush()
    return task


# Expected visibility per recipient. ``other_member`` defaults to the member column and
# ``admin_only`` (moderator task only) to the moderator column unless OVERRIDES says otherwise.
T, F = True, False
MATRIX = {
    # scenario: (anonymous, user, member, moderator)
    published_line: (F, T, T, T),
    archived_line: (F, T, T, T),
    secret_line: (F, F, T, T),
    line_in_secret_area: (F, F, T, T),
    area_in_secret_sector: (F, F, T, T),
    sector_in_secret_crag: (F, F, T, T),
    secret_crag: (F, F, T, T),
    topo_image_in_secret_area: (F, F, T, T),
    draft_line: (F, F, T, T),
    rejected_line: (F, F, F, F),
    ascent_on_published_line: (F, T, T, T),
    ascent_on_secret_line: (F, F, T, T),
    ascent_on_line_in_secret_crag: (F, F, T, T),
    ascent_on_draft_line: (F, F, T, T),
    ascent_on_rejected_line: (F, F, F, F),
    marker_on_published_area: (F, T, T, T),
    marker_on_secret_crag: (F, F, T, T),
    marker_on_secret_sector: (F, F, T, T),
    marker_on_area_in_secret_sector: (F, F, T, T),
    marker_on_secret_area: (F, F, T, T),
    marker_on_topo_image_in_secret_area: (F, F, T, T),
    marker_on_draft_topo_image: (F, F, T, T),
    marker_on_rejected_topo_image: (F, F, F, F),
    comment_on_secret_line: (F, F, T, T),
    comment_on_draft_line: (F, F, T, T),
    comment_on_ascent_on_secret_line: (F, F, T, T),
    moderator_task: (F, F, F, T),
}
OVERRIDES = {
    # Drafts are visible to their creator (the member), not to every member.
    (draft_line, "other_member"): F,
    (ascent_on_draft_line, "other_member"): F,
    (marker_on_draft_topo_image, "other_member"): F,
    (comment_on_draft_line, "other_member"): F,
}
RECIPIENTS = ("anonymous", "user", "member", "moderator")


def _cases():
    for scenario, row in MATRIX.items():
        expected = dict(zip(RECIPIENTS, row))
        expected["other_member"] = expected["member"]
        if scenario is moderator_task:
            expected["admin_only"] = True
        for recipient, visible in expected.items():
            visible = OVERRIDES.get((scenario, recipient), visible)
            yield pytest.param(scenario, recipient, visible, id=f"{scenario.__name__}-{recipient}")


@pytest.mark.parametrize("scenario, recipient, visible", list(_cases()))
def test_visibility_matrix(scenario, recipient, visible):
    entity = scenario()
    assert user_can_see_entity(_recipient(recipient), entity) is visible


def test_nothing_to_hide_when_there_is_no_entity():
    assert user_can_see_entity(None, None) is True
    assert user_can_see_entity(_recipient("user"), None) is True


# --- objects that are not flushed yet: parents are looked up by foreign key ----------------------


def _unflushed_ascent(line: Line) -> Ascent:
    ascent = Ascent(line_id=line.id, grade_value=20, rating=3)
    assert ascent.line is None
    return ascent


@pytest.mark.parametrize(
    "build, expected",
    [
        pytest.param(lambda: _unflushed_ascent(_secret(_spreader())), (F, T, T), id="ascent-secret-line"),
        pytest.param(lambda: _unflushed_ascent(_draft(_spreader())), (F, T, T), id="ascent-draft-line"),
        pytest.param(lambda: _unflushed_ascent(_spreader()), (T, T, T), id="ascent-published-line"),
        pytest.param(
            lambda: MapMarker(type=MapMarkerType.OTHER, topo_image_id=_draft(_image()).id),
            (F, T, T),
            id="marker-draft-topo-image",
        ),
        pytest.param(
            lambda: MapMarker(type=MapMarkerType.OTHER, area_id=_secret(Area.find_by_slug("shark-attack")).id),
            (F, T, T),
            id="marker-secret-area",
        ),
        pytest.param(
            lambda: MapMarker(type=MapMarkerType.OTHER, sector_id=_secret(Sector.find_by_slug("pampelmousse")).id),
            (F, T, T),
            id="marker-secret-sector",
        ),
        pytest.param(
            lambda: Line(name="New", area_id=_secret(Area.find_by_slug("shark-attack")).id),
            (F, T, T),
            id="new-line-in-secret-area",
        ),
        pytest.param(
            lambda: Sector(name="New", crag_id=_secret(Crag.find_by_slug("brione")).id),
            (F, T, T),
            id="new-sector-in-secret-crag",
        ),
        pytest.param(
            lambda: Area(name="New", sector_id=Sector.get_id_by_slug("pampelmousse")),
            (T, T, T),
            id="new-area-in-published-sector",
        ),
    ],
)
def test_unflushed_entities_resolve_parents_by_foreign_key(build, expected):
    entity = build()
    assert entity.id is None or db.session.get(type(entity), entity.id) is None

    actual = tuple(user_can_see_entity(_recipient(kind), entity) for kind in ("user", "member", "moderator"))

    assert actual == expected


def test_unflushed_line_without_publication_status_counts_as_published():
    line = Line(name="New", area_id=Area.get_id_by_slug("shark-attack"))
    assert line.publication_status is None
    assert user_can_see_entity(_recipient("user"), line) is True


# --- stored (entity_type, entity_id) references ---------------------------------------------------


@pytest.mark.parametrize(
    "entity_type, entity_id",
    [
        pytest.param(None, uuid.uuid4(), id="no-type"),
        pytest.param("line", None, id="no-id"),
        pytest.param("release_note_bundle", uuid.uuid4(), id="type-without-rules"),
        pytest.param("admin_message", uuid.uuid4(), id="admin-message"),
    ]
    + [
        pytest.param(entity_type, uuid.uuid4(), id=f"deleted-{entity_type}")
        for entity_type in (
            "comment",
            "ascent",
            "line",
            "area",
            "sector",
            "crag",
            "topo_image",
            "map_marker",
            "moderator_task",
        )
    ],
)
def test_reference_without_a_live_entity_counts_as_visible(entity_type, entity_id):
    assert user_can_see_entity_ref(_recipient("user"), entity_type, entity_id) is True


@pytest.mark.parametrize(
    "entity_type, scenario",
    [
        ("comment", comment_on_secret_line),
        ("ascent", ascent_on_secret_line),
        ("line", secret_line),
        ("area", area_in_secret_sector),
        ("sector", sector_in_secret_crag),
        ("crag", secret_crag),
        ("topo_image", topo_image_in_secret_area),
        ("map_marker", marker_on_secret_area),
        ("moderator_task", moderator_task),
    ],
)
def test_reference_to_a_hidden_entity_is_checked(entity_type, scenario):
    entity = scenario()
    db.session.commit()

    assert user_can_see_entity_ref(_recipient("user"), entity_type, entity.id) is False
    assert user_can_see_entity_ref(_recipient("moderator"), entity_type, entity.id) is True


# --- the notification list applies the same rules -------------------------------------------------


def _notify(recipient_email: str, notification_type, entity_type: str, entity_id) -> Notification:
    note = create_notification_for_user(
        User.find_by_email(recipient_email).id,
        notification_type,
        actor_id=User.find_by_email("admin@localcrag.invalid.org").id,
        entity_type=entity_type,
        entity_id=entity_id,
    )
    db.session.add(note)
    db.session.commit()
    return note


def _listed(client, token, note) -> dict:
    listed = client.get("/api/account/notifications?include_dismissed=1", token=token)
    assert listed.status_code == 200, listed.text
    return next(item for item in listed.json["items"] if item["id"] == str(note.id))


def _assert_stripped(item):
    assert item["entityId"] is None
    assert item["actionLink"] is None
    assert item["properties"] == {}


def test_list_strips_reaction_on_ascent_of_secret_line_for_plain_users(client, user_token, member_token):
    ascent = ascent_on_secret_line()
    hidden = _notify(ROLE_EMAILS["user"], NotificationTypeEnum.REACTION, "ascent", ascent.id)
    shown = _notify(ROLE_EMAILS["member"], NotificationTypeEnum.REACTION, "ascent", ascent.id)

    item = _listed(client, user_token, hidden)
    _assert_stripped(item)
    assert item["entityType"] == "ascent"
    assert "super-spreader" not in client.get("/api/account/notifications", token=user_token).text

    item = _listed(client, member_token, shown)
    assert item["entityId"] == str(ascent.id)
    assert item["actionLink"] == "/topo/brione/pampelmousse/shark-attack/super-spreader/ascents"
    assert item["properties"]["subject"]["line"]["slug"] == "super-spreader"


def test_list_strips_reaction_on_ascent_of_draft_line_for_other_users(client, user_token, member_token):
    ascent = ascent_on_draft_line()
    hidden = _notify(ROLE_EMAILS["user"], NotificationTypeEnum.REACTION, "ascent", ascent.id)
    shown = _notify(ROLE_EMAILS["member"], NotificationTypeEnum.REACTION, "ascent", ascent.id)

    _assert_stripped(_listed(client, user_token, hidden))
    assert _listed(client, member_token, shown)["actionLink"].endswith("/super-spreader/ascents")


def test_list_strips_mention_in_moderator_task_for_non_moderators(client, member_token, moderator_token):
    task = moderator_task()
    member_note = _notify(ROLE_EMAILS["member"], NotificationTypeEnum.USER_MENTION, "moderator_task", task.id)
    moderator_note = _notify(ROLE_EMAILS["moderator"], NotificationTypeEnum.USER_MENTION, "moderator_task", task.id)

    _assert_stripped(_listed(client, member_token, member_note))

    item = _listed(client, moderator_token, moderator_note)
    assert item["properties"]["subject"]["topicName"] == "Check grades"
    assert item["actionLink"] == "/topo/brione/pampelmousse/shark-attack/the-vessel/moderator-tasks"


@pytest.mark.parametrize("scenario", [marker_on_secret_crag, marker_on_draft_topo_image])
def test_list_strips_mention_in_hidden_map_marker(client, user_token, moderator_token, scenario):
    marker = scenario()
    hidden = _notify(ROLE_EMAILS["user"], NotificationTypeEnum.USER_MENTION, "map_marker", marker.id)
    shown = _notify(ROLE_EMAILS["moderator"], NotificationTypeEnum.USER_MENTION, "map_marker", marker.id)

    _assert_stripped(_listed(client, user_token, hidden))
    item = _listed(client, moderator_token, shown)
    assert item["entityId"] == str(marker.id)
    assert item["properties"]["subject"]["topicName"] == "Marker"
    assert item["actionLink"] is not None


@pytest.mark.parametrize("entity_type", ["line", "topo_image"])
@pytest.mark.parametrize(
    "notification_type", [NotificationTypeEnum.SUGGESTION_PUBLISHED, NotificationTypeEnum.SUGGESTION_REJECTED]
)
def test_suggestion_review_shows_the_rejected_suggestion_to_its_author_only(entity_type, notification_type):
    entity = _draft(_spreader() if entity_type == "line" else _image(), PublicationStatusEnum.REJECTED)
    note = Notification(type=notification_type, entity_type=entity_type, entity_id=entity.id)

    assert user_can_see_notification(_recipient("member"), note) is True
    assert user_can_see_notification(_recipient("other_member"), note) is False
    assert user_can_see_notification(_recipient("moderator"), note) is False
    # Other notification types keep the publication rules, also for the author.
    mention = Notification(type=NotificationTypeEnum.USER_MENTION, entity_type=entity_type, entity_id=entity.id)
    assert user_can_see_notification(_recipient("member"), mention) is False
