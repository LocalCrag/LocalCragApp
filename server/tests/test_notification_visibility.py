from unittest.mock import patch

from extensions import db
from models.enums.notification_type_enum import NotificationTypeEnum
from models.line import Line
from models.notification import Notification
from models.region import Region
from models.user import User
from util.notifications import create_notification_for_user
from util.propagating_boolean_attrs import update_line_propagating_boolean_attr


def _mention_button(user_id, label: str = "Someone") -> str:
    return f'<p>Hey <button type="button" data-mention-type="user" data-mention-id="{user_id}">{label}</button></p>'


def _make_vessel_secret() -> Line:
    line = Line.find_by_id(Line.get_id_by_slug("the-vessel"))
    update_line_propagating_boolean_attr(line, True, "secret")
    db.session.commit()
    return line


def _mentions(user_id, entity_type: str, entity_id) -> list[Notification]:
    return Notification.query.filter_by(
        user_id=user_id,
        type=NotificationTypeEnum.USER_MENTION,
        entity_type=entity_type,
        entity_id=entity_id,
    ).all()


def _comment_on_vessel(client, token, message: str) -> str:
    created = client.post(
        "/api/comments",
        token=token,
        json={
            "message": message,
            "objectType": "Line",
            "objectId": str(Line.get_id_by_slug("the-vessel")),
            "parentId": None,
        },
    )
    assert created.status_code == 201, created.text
    return created.json["id"]


def _mailed_notification_ids(send_notification_digests, flask_app, user_id) -> list:
    mailed = []

    def record(recipient, notifications):
        if recipient.id == user_id:
            mailed.extend(notification.id for notification in notifications)

    with patch("scheduler_jobs.notification_digests.send_notification_digest_email", side_effect=record):
        send_notification_digests(flask_app, respect_digest_schedule=False)
    return mailed


def test_mention_on_secret_line_skips_users_without_secret_access(client, member_token):
    _make_vessel_secret()
    user = User.find_by_email("user@localcrag.invalid.org")
    moderator = User.find_by_email("moderator@localcrag.invalid.org")
    assert not (user.member or user.moderator or user.admin)

    comment_id = _comment_on_vessel(
        client,
        member_token,
        _mention_button(user.id, "User") + _mention_button(moderator.id, "Moderator"),
    )

    assert _mentions(user.id, "comment", comment_id) == []
    assert len(_mentions(moderator.id, "comment", comment_id)) == 1


def test_mention_in_moderator_task_skips_non_moderators(client, moderator_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    admin = User.find_by_email("admin@localcrag.invalid.org")
    assert not member.moderator and not member.admin
    assert admin.moderator or admin.admin

    created = client.post(
        "/api/moderator-tasks",
        token=moderator_token,
        json={
            "title": "Check the rules",
            "description": _mention_button(member.id, "Member") + _mention_button(admin.id, "Admin"),
            "objectType": "Region",
            "objectId": str(Region.return_it().id),
        },
    )
    assert created.status_code == 201, created.text
    task_id = created.json["id"]

    assert _mentions(member.id, "moderator_task", task_id) == []
    assert len(_mentions(admin.id, "moderator_task", task_id)) == 1


def test_notification_list_hides_secret_entity_after_demotion(client, admin_token, member_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    comment_id = _comment_on_vessel(client, admin_token, _mention_button(member.id, "Member"))
    _make_vessel_secret()
    [note] = _mentions(member.id, "comment", comment_id)

    listed = client.get("/api/account/notifications?include_dismissed=1", token=member_token)
    item = next(item for item in listed.json["items"] if item["id"] == str(note.id))
    assert item["properties"]["subject"]["topicName"] == "The Vessel"
    assert item["actionLink"] is not None

    member.member = False
    db.session.commit()

    listed = client.get("/api/account/notifications?include_dismissed=1", token=member_token)
    assert listed.status_code == 200, listed.text
    item = next(item for item in listed.json["items"] if item["id"] == str(note.id))
    assert item["type"] == "user_mention"
    assert item["properties"] == {}
    assert item["actionLink"] is None
    assert item["entityId"] is None
    assert "the-vessel" not in listed.text
    assert "The Vessel" not in listed.text

    single = client.get(f"/api/account/notifications/{note.id}", token=member_token)
    assert single.status_code == 200, single.text
    assert single.json["properties"] == {}
    assert single.json["actionLink"] is None


def test_notification_list_hides_comment_line_on_secret_line(client, member_token, user_token):
    """Comment reply notifications carry a dumped line; a non-member must not get it for a secret line."""
    _make_vessel_secret()
    user = User.find_by_email("user@localcrag.invalid.org")
    comment_id = _comment_on_vessel(client, member_token, "<p>Nice line</p>")
    note = create_notification_for_user(
        user.id,
        NotificationTypeEnum.COMMENT_REPLY,
        actor_id=User.find_by_email("member@localcrag.invalid.org").id,
        entity_type="comment",
        entity_id=comment_id,
    )
    db.session.add(note)
    db.session.commit()

    listed = client.get("/api/account/notifications", token=user_token)
    assert listed.status_code == 200, listed.text
    item = next(item for item in listed.json["items"] if item["id"] == str(note.id))
    assert item["properties"] == {}
    assert item["actionLink"] is None
    assert "The Vessel" not in listed.text


def test_digest_leaves_out_entities_the_recipient_cannot_see(client, admin_token):
    from app import app as flask_app
    from scheduler_jobs.notification_digests import send_notification_digests

    member = User.find_by_email("member@localcrag.invalid.org")
    comment_id = _comment_on_vessel(client, admin_token, _mention_button(member.id, "Member"))
    _make_vessel_secret()
    member.member = False
    db.session.commit()
    member_id = member.id
    [note] = _mentions(member_id, "comment", comment_id)
    note_id = note.id

    mailed = _mailed_notification_ids(send_notification_digests, flask_app, member_id)
    assert note_id not in mailed
    assert db.session.get(Notification, note_id).delivered_at is not None


def test_digest_still_mails_visible_mentions(client, admin_token):
    from app import app as flask_app
    from scheduler_jobs.notification_digests import send_notification_digests

    member = User.find_by_email("member@localcrag.invalid.org")
    comment_id = _comment_on_vessel(client, admin_token, _mention_button(member.id, "Member"))
    _make_vessel_secret()
    member_id = member.id
    [note] = _mentions(member_id, "comment", comment_id)
    note_id = note.id

    mailed = _mailed_notification_ids(send_notification_digests, flask_app, member_id)
    assert note_id in mailed
