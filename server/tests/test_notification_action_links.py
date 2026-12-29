"""``actionLink`` and ``properties`` of every notification type in ``GET /api/account/notifications``."""

import json
import uuid

import pytest

from extensions import db
from models.admin_message import AdminMessage
from models.area import Area
from models.ascent import Ascent
from models.comment import Comment
from models.crag import Crag
from models.enums.notification_type_enum import NotificationTypeEnum
from models.enums.publication_status_enum import PublicationStatusEnum
from models.instance_settings import InstanceSettings
from models.line import Line
from models.moderator_task import ModeratorTask
from models.notification import Notification
from models.post import Post
from models.reaction import Reaction
from models.region import Region
from models.release_note_bundle import ReleaseNoteBundle
from models.sector import Sector
from models.topo_image import TopoImage
from models.user import User
from util.notifications import create_notification_for_user

TOPO = "/topo/brione/pampelmousse/shark-attack"
MODERATOR = "moderator@localcrag.invalid.org"
MEMBER = "member@localcrag.invalid.org"

MODERATOR_TASK_TYPES = [
    NotificationTypeEnum.MODERATOR_TASK_CREATED,
    NotificationTypeEnum.MODERATOR_TASK_CREATED_AND_ASSIGNED,
    NotificationTypeEnum.MODERATOR_TASK_ASSIGNED,
    NotificationTypeEnum.MODERATOR_TASK_COMPLETED,
]


@pytest.fixture(autouse=True)
def moderator_game_enabled():
    """Weekly topo point notifications are only listed while the moderator game is on."""
    settings = InstanceSettings.return_it()
    settings.moderator_game_enabled = True
    db.session.commit()


def _actor() -> User:
    return User.find_by_email("admin@localcrag.invalid.org")


def _notify(notification_type, entity_type=None, entity_id=None, message=None, recipient=MODERATOR) -> Notification:
    note = create_notification_for_user(
        User.find_by_email(recipient).id,
        notification_type,
        actor_id=_actor().id,
        entity_type=entity_type,
        entity_id=entity_id,
        message=message,
    )
    db.session.add(note)
    db.session.commit()
    return note


def _fetch(client, token, note, actor_name="admin admin") -> dict:
    single = client.get(f"/api/account/notifications/{note.id}", token=token)
    assert single.status_code == 200, single.text
    listed = client.get("/api/account/notifications?include_dismissed=1&per_page=100", token=token)
    assert listed.status_code == 200, listed.text
    item = next(item for item in listed.json["items"] if item["id"] == str(note.id))
    assert item == single.json
    assert item["type"] == note.type.value
    assert item["actorName"] == actor_name
    return item


def _comment_on(target) -> Comment:
    comment = Comment(message="<p>Hello</p>", created_by_id=_actor().id)
    comment.object = target
    db.session.add(comment)
    db.session.commit()
    return comment


def _spreader_ascent() -> Ascent:
    return Ascent.query.filter_by(line_id=Line.get_id_by_slug("super-spreader")).first()


def _task(target, title="Check grades") -> ModeratorTask:
    task = ModeratorTask(title=title)
    task.object = target
    db.session.add(task)
    db.session.commit()
    return task


# --- comments ------------------------------------------------------------------------------------


def _comment_cases():
    return [
        ("line", lambda: Line.find_by_slug("the-vessel"), f"{TOPO}/the-vessel/comments#{{id}}", "The Vessel", True),
        ("area", lambda: Area.find_by_slug("shark-attack"), f"{TOPO}/comments#{{id}}", "Shark Attack", False),
        (
            "sector",
            lambda: Sector.find_by_slug("pampelmousse"),
            "/topo/brione/pampelmousse/comments#{id}",
            "Pampelmousse",
            False,
        ),
        ("crag", lambda: Crag.find_by_slug("brione"), "/topo/brione/comments#{id}", "Brione", False),
        ("region", Region.return_it, "/topo/comments#{id}", "Ticino", False),
        (
            "post",
            lambda: Post.query.filter_by(title="My First Post").first(),
            "/news/my-first-post#{id}",
            "My First Post",
            False,
        ),
        (
            "ascent",
            _spreader_ascent,
            f"{TOPO}/super-spreader/ascents?ascent={{object_id}}#{{id}}",
            "Super-Spreader",
            False,
        ),
    ]


@pytest.mark.parametrize(
    "notification_type", [NotificationTypeEnum.COMMENT_REPLY, NotificationTypeEnum.COMMENT_CREATED]
)
@pytest.mark.parametrize(
    "target_factory, link_template, topic_name, has_line",
    [case[1:] for case in _comment_cases()],
    ids=[case[0] for case in _comment_cases()],
)
def test_comment_notifications_link_to_the_conversation(
    client, moderator_token, notification_type, target_factory, link_template, topic_name, has_line
):
    target = target_factory()
    comment = _comment_on(target)
    note = _notify(notification_type, "comment", comment.id)

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] == link_template.format(id=comment.id, object_id=target.id)
    assert item["entityId"] == str(comment.id)
    assert item["properties"]["subject"]["topicName"] == topic_name
    line = item["properties"]["subject"]["line"]
    assert (line["slug"] if line else None) == ("the-vessel" if has_line else None)


def test_notification_for_a_deleted_comment_has_no_link(client, moderator_token):
    note = _notify(NotificationTypeEnum.COMMENT_REPLY, "comment", uuid.uuid4())

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] is None
    assert item["properties"] == {}


# --- reactions and ascents -----------------------------------------------------------------------


def test_reaction_on_an_ascent_links_to_the_ascent_list_with_its_emoji(client, moderator_token):
    ascent = _spreader_ascent()
    reaction = Reaction(target_type="ascent", target_id=ascent.id, emoji="🔥", created_by_id=_actor().id)
    db.session.add(reaction)
    note = _notify(NotificationTypeEnum.REACTION, "ascent", ascent.id)

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] == f"{TOPO}/super-spreader/ascents"
    assert item["properties"]["reaction"] == {"emoji": "🔥"}
    assert item["properties"]["subject"]["line"]["slug"] == "super-spreader"
    assert item["properties"]["subject"]["topicName"] is None


def test_reaction_from_someone_else_does_not_lend_its_emoji(client, moderator_token):
    ascent = _spreader_ascent()
    other = User.find_by_email(MEMBER)
    db.session.add(Reaction(target_type="ascent", target_id=ascent.id, emoji="👍", created_by_id=other.id))
    note = _notify(NotificationTypeEnum.REACTION, "ascent", ascent.id)

    item = _fetch(client, moderator_token, note)

    assert "reaction" not in item["properties"]
    assert item["actionLink"] == f"{TOPO}/super-spreader/ascents"


def test_reaction_on_a_comment_links_to_the_comment(client, moderator_token):
    comment = _comment_on(Line.find_by_slug("the-vessel"))
    db.session.add(Reaction(target_type="comment", target_id=comment.id, emoji="❤️", created_by_id=_actor().id))
    note = _notify(NotificationTypeEnum.REACTION, "comment", comment.id)

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] == f"{TOPO}/the-vessel/comments#{comment.id}"
    assert item["properties"]["reaction"] == {"emoji": "❤️"}


@pytest.mark.parametrize(
    "notification_type",
    [
        NotificationTypeEnum.REACTION,
        NotificationTypeEnum.FA_MODERATION_REMOVED,
        NotificationTypeEnum.ASCENT_VIDEO_REMOVED,
    ],
)
def test_notification_for_a_deleted_ascent_has_no_link(client, moderator_token, notification_type):
    note = _notify(notification_type, "ascent", uuid.uuid4())

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] is None
    assert item["properties"] == {}


@pytest.mark.parametrize(
    "notification_type, key",
    [
        (NotificationTypeEnum.FA_MODERATION_REMOVED, "faRemoval"),
        (NotificationTypeEnum.ASCENT_VIDEO_REMOVED, "ascentVideoRemoval"),
    ],
)
def test_ascent_moderation_carries_the_moderator_message(client, moderator_token, notification_type, key):
    ascent = _spreader_ascent()
    with_message = _notify(notification_type, "ascent", ascent.id, message="Not a first ascent")
    without_message = _notify(notification_type, "ascent", ascent.id)

    item = _fetch(client, moderator_token, with_message)
    assert item["properties"][key] == {"message": "Not a first ascent"}
    assert item["actionLink"] == f"{TOPO}/super-spreader/ascents"

    assert key not in _fetch(client, moderator_token, without_message)["properties"]


# --- release notes and admin messages ------------------------------------------------------------


def test_release_notes_link_to_their_bundle(client, moderator_token):
    bundle = ReleaseNoteBundle()
    db.session.add(bundle)
    db.session.flush()
    note = _notify(NotificationTypeEnum.RELEASE_NOTES, "release_note_bundle", bundle.id)

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] == f"/release-notes/{bundle.id}"
    assert item["properties"]["releaseNotes"] == {"releaseNoteItemKeys": []}


def test_release_notes_without_a_bundle_have_no_link(client, moderator_token):
    item = _fetch(client, moderator_token, _notify(NotificationTypeEnum.RELEASE_NOTES))

    assert item["actionLink"] is None
    assert item["properties"] == {}


def test_admin_message_opens_its_dialog(client, moderator_token):
    message = AdminMessage(title="Maintenance", text="<p>Down on Sunday</p>")
    db.session.add(message)
    db.session.flush()
    note = _notify(NotificationTypeEnum.ADMIN_MESSAGE, "admin_message", message.id)

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] == f"/notifications?adminMessage={message.id}"
    assert item["properties"]["adminMessage"] == {"title": "Maintenance", "text": "<p>Down on Sunday</p>"}


def test_deleted_admin_message_keeps_the_dialog_link_without_content(client, moderator_token):
    missing_id = uuid.uuid4()
    note = _notify(NotificationTypeEnum.ADMIN_MESSAGE, "admin_message", missing_id)

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] == f"/notifications?adminMessage={missing_id}"
    assert "adminMessage" not in item["properties"]


# --- moderator tasks -----------------------------------------------------------------------------


@pytest.mark.parametrize("notification_type", MODERATOR_TASK_TYPES)
@pytest.mark.parametrize(
    "target_factory, expected_link, expected_label",
    [
        pytest.param(Region.return_it, "/topo/moderator-tasks", "Ticino", id="region"),
        pytest.param(lambda: Crag.find_by_slug("brione"), "/topo/brione/moderator-tasks", "Ticino › Brione", id="crag"),
        pytest.param(
            lambda: Line.find_by_slug("the-vessel"),
            f"{TOPO}/the-vessel/moderator-tasks",
            "Ticino › Brione › Pampelmousse › Shark Attack › The Vessel",
            id="line",
        ),
    ],
)
def test_moderator_task_notifications_link_to_the_task_list(
    client, moderator_token, notification_type, target_factory, expected_link, expected_label
):
    task = _task(target_factory())
    note = _notify(notification_type, "moderator_task", task.id)

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] == expected_link
    assert item["properties"]["moderatorTask"] == {"title": "Check grades", "targetLabel": expected_label}


@pytest.mark.parametrize("notification_type", MODERATOR_TASK_TYPES)
def test_notification_for_a_deleted_moderator_task_has_no_link(client, moderator_token, notification_type):
    note = _notify(notification_type, "moderator_task", uuid.uuid4())

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] is None
    assert item["properties"] == {}


# --- suggestions ---------------------------------------------------------------------------------


def _member_draft_line() -> Line:
    line = Line.find_by_slug("super-spreader")
    line.publication_status = PublicationStatusEnum.DRAFT
    line.created_by_id = User.find_by_email(MEMBER).id
    db.session.commit()
    return line


def test_suggestion_submitted_links_to_the_review_queue(client, moderator_token):
    line = _member_draft_line()
    note = _notify(NotificationTypeEnum.SUGGESTION_SUBMITTED, "line", line.id)

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] == "/suggestions"
    assert item["properties"] == {}


def test_suggestion_published_links_to_the_review_dialog(client, member_token):
    line = Line.find_by_slug("super-spreader")
    note = _notify(NotificationTypeEnum.SUGGESTION_PUBLISHED, "line", line.id, message="Thanks!", recipient=MEMBER)

    item = _fetch(client, member_token, note)

    assert item["actionLink"] == f"/notifications?suggestionReview={note.id}"
    review = item["properties"]["suggestionReview"]
    assert review["message"] == "Thanks!"
    assert review["targetLink"] == f"{TOPO}/super-spreader"
    assert review["subject"]["kind"] == "line"
    assert review["subject"]["name"] == "Super-Spreader"


@pytest.mark.parametrize(
    "notification_type", [NotificationTypeEnum.SUGGESTION_PUBLISHED, NotificationTypeEnum.SUGGESTION_REJECTED]
)
def test_suggestion_review_of_a_deleted_line_still_shows_the_message(client, member_token, notification_type):
    note = _notify(notification_type, "line", uuid.uuid4(), message="Duplicate", recipient=MEMBER)

    item = _fetch(client, member_token, note)

    assert item["actionLink"] == f"/notifications?suggestionReview={note.id}"
    assert item["properties"]["suggestionReview"] == {"message": "Duplicate", "targetLink": None, "subject": None}


@pytest.mark.xfail(
    strict=True,
    reason="A rejected line is hidden from everyone, so the author's rejection notification loses its message",
)
def test_rejected_line_author_still_sees_the_rejection_message(client, member_token, moderator_token):
    from tests.test_suggestions import _create_draft_line

    created = _create_draft_line(client, member_token, "Reject Me")
    assert created.status_code == 201, created.text
    rejected = client.post(
        f"/api/lines/{created.json['slug']}/reject", token=moderator_token, json={"message": "Duplicate"}
    )
    assert rejected.status_code == 204, rejected.text
    note = Notification.query.filter_by(
        user_id=User.find_by_email(MEMBER).id, type=NotificationTypeEnum.SUGGESTION_REJECTED
    ).one()

    item = _fetch(client, member_token, note, actor_name="moderator moderator")

    assert item["actionLink"] == f"/notifications?suggestionReview={note.id}"
    assert item["properties"]["suggestionReview"]["message"] == "Duplicate"
    assert item["properties"]["suggestionReview"]["targetLink"] is None


@pytest.mark.xfail(
    strict=True,
    reason="db.session.get(TopoImage, id) fails on TopoImage's composite primary key, so the list returns 500",
)
def test_suggestion_published_for_a_topo_image_links_to_the_image(client, member_token):
    image = TopoImage.query.filter_by(order_index=0).first()
    note = _notify(NotificationTypeEnum.SUGGESTION_PUBLISHED, "topo_image", image.id, recipient=MEMBER)

    item = _fetch(client, member_token, note)

    review = item["properties"]["suggestionReview"]
    assert review["targetLink"] == f"{TOPO}/topo-images#{image.id}"
    assert review["subject"]["kind"] == "topoImage"


# --- weekly topo points --------------------------------------------------------------------------


def test_weekly_topo_points_link_to_the_trends_page(client, moderator_token):
    week = {"points": 12, "rank": 2}
    note = _notify(NotificationTypeEnum.TOPO_POINTS_WEEKLY, message=json.dumps(week))

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] == "/topo-quality/trends"
    assert item["properties"]["topoPointsWeek"] == week


def test_weekly_topo_points_with_invalid_json_have_no_week(client, moderator_token):
    note = _notify(NotificationTypeEnum.TOPO_POINTS_WEEKLY, message="{not json")

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] == "/topo-quality/trends"
    assert item["properties"] == {"topoPointsWeek": None}


def test_weekly_topo_points_without_a_message_have_no_week(client, moderator_token):
    item = _fetch(client, moderator_token, _notify(NotificationTypeEnum.TOPO_POINTS_WEEKLY))

    assert item["properties"] == {}


# --- user mentions -------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "entity_type, entity_factory, expected_link, expected_label",
    [
        pytest.param(
            "post",
            lambda: Post.query.filter_by(title="My First Post").first(),
            "/news/my-first-post",
            "My First Post",
            id="post",
        ),
        pytest.param("line", lambda: Line.find_by_slug("the-vessel"), f"{TOPO}/the-vessel", "The Vessel", id="line"),
        pytest.param(
            "moderator_task",
            lambda: _task(Crag.find_by_slug("brione"), title="Rules"),
            "/topo/brione/moderator-tasks",
            "Rules",
            id="moderator-task",
        ),
    ],
)
def test_user_mention_links_to_the_mentioning_text(
    client, moderator_token, entity_type, entity_factory, expected_link, expected_label
):
    entity = entity_factory()
    note = _notify(NotificationTypeEnum.USER_MENTION, entity_type, entity.id)

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] == expected_link
    assert item["properties"]["subject"] == {"topicName": expected_label}


def test_user_mention_in_a_comment_uses_the_comment_link_and_topic(client, moderator_token):
    comment = _comment_on(Line.find_by_slug("the-vessel"))
    note = _notify(NotificationTypeEnum.USER_MENTION, "comment", comment.id)

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] == f"{TOPO}/the-vessel/comments#{comment.id}"
    # The mention label replaces the comment subject, including its line payload.
    assert item["properties"]["subject"] == {"topicName": "The Vessel"}


@pytest.mark.parametrize("entity_type", ["post", "line", "moderator_task", "menu_page"])
def test_user_mention_in_a_deleted_text_has_no_link(client, moderator_token, entity_type):
    note = _notify(NotificationTypeEnum.USER_MENTION, entity_type, uuid.uuid4())

    item = _fetch(client, moderator_token, note)

    assert item["actionLink"] is None
    assert item["properties"] == {}


# --- every type survives a missing entity --------------------------------------------------------


EXPECTED_LINK_WITHOUT_ENTITY = {
    NotificationTypeEnum.SUGGESTION_SUBMITTED: "/suggestions",
    NotificationTypeEnum.TOPO_POINTS_WEEKLY: "/topo-quality/trends",
    NotificationTypeEnum.SUGGESTION_PUBLISHED: "/notifications?suggestionReview={id}",
    NotificationTypeEnum.SUGGESTION_REJECTED: "/notifications?suggestionReview={id}",
}


@pytest.mark.parametrize("notification_type", list(NotificationTypeEnum), ids=lambda t: t.value)
def test_every_type_serializes_without_an_entity(client, moderator_token, notification_type):
    note = _notify(notification_type)

    item = _fetch(client, moderator_token, note)

    expected = EXPECTED_LINK_WITHOUT_ENTITY.get(notification_type)
    assert item["actionLink"] == (expected.format(id=note.id) if expected else None)
    assert item["entityId"] is None
    if notification_type in (NotificationTypeEnum.SUGGESTION_PUBLISHED, NotificationTypeEnum.SUGGESTION_REJECTED):
        assert item["properties"] == {"suggestionReview": {"message": None, "targetLink": None, "subject": None}}
    else:
        assert item["properties"] == {}
