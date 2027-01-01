from unittest.mock import patch

from flask import current_app

from extensions import db
from models.enums.notification_type_enum import NotificationTypeEnum
from models.line import Line
from models.notification import Notification
from models.user import User
from scheduler_jobs.notification_digests import send_notification_digests
from util.notifications import should_send_notification_mail


def test_get_account_settings(client, member_token):
    rv = client.get("/api/account/settings", token=member_token)
    assert rv.status_code == 200, rv.text
    assert rv.json["commentReplyMailsEnabled"] is True
    assert rv.json["mentionMailsEnabled"] is True
    assert rv.json["reactionNotificationsEnabled"] is False
    assert rv.json["systemNotificationsEnabled"] is True
    assert rv.json["moderatorTaskNotificationsEnabled"] is True
    assert rv.json["adminMessageNotificationsEnabled"] is True
    assert rv.json["notificationDigestFrequency"] == "daily"
    assert rv.json["language"] in ("de", "en", "fr", "it", "nl")
    assert rv.json["colorScheme"] == "system"
    assert rv.json["excludeFromRankings"] is False
    assert rv.json["todoListPrivate"] is False


def test_update_account_settings(client, member_token):
    rv = client.put(
        "/api/account/settings",
        token=member_token,
        json={
            "commentReplyMailsEnabled": False,
            "mentionMailsEnabled": True,
            "reactionNotificationsEnabled": False,
            "systemNotificationsEnabled": False,
            "moderatorTaskNotificationsEnabled": False,
            "adminMessageNotificationsEnabled": False,
            "notificationDigestFrequency": "daily",
            "language": "it",
            "colorScheme": "dark",
            "excludeFromRankings": False,
            "todoListPrivate": False,
        },
    )
    assert rv.status_code == 200, rv.text
    assert rv.json["commentReplyMailsEnabled"] is False
    assert rv.json["reactionNotificationsEnabled"] is False
    assert rv.json["systemNotificationsEnabled"] is False
    assert rv.json["moderatorTaskNotificationsEnabled"] is False
    assert rv.json["adminMessageNotificationsEnabled"] is False
    assert rv.json["notificationDigestFrequency"] == "daily"
    assert rv.json["language"] == "it"
    assert rv.json["colorScheme"] == "dark"
    assert rv.json["excludeFromRankings"] is False
    assert rv.json["todoListPrivate"] is False


def test_update_account_settings_weekly_digest(client, member_token):
    rv = client.put(
        "/api/account/settings",
        token=member_token,
        json={
            "commentReplyMailsEnabled": True,
            "mentionMailsEnabled": True,
            "reactionNotificationsEnabled": True,
            "systemNotificationsEnabled": True,
            "moderatorTaskNotificationsEnabled": True,
            "adminMessageNotificationsEnabled": True,
            "notificationDigestFrequency": "weekly",
            "language": "en",
            "colorScheme": "system",
            "excludeFromRankings": False,
            "todoListPrivate": False,
        },
    )
    assert rv.status_code == 200, rv.text
    assert rv.json["notificationDigestFrequency"] == "weekly"
    # Read again
    rv = client.get("/api/account/settings", token=member_token)
    assert rv.json["commentReplyMailsEnabled"] is True
    assert rv.json["reactionNotificationsEnabled"] is True
    assert rv.json["systemNotificationsEnabled"] is True
    assert rv.json["moderatorTaskNotificationsEnabled"] is True
    assert rv.json["adminMessageNotificationsEnabled"] is True
    assert rv.json["notificationDigestFrequency"] == "weekly"
    assert rv.json["language"] == "en"


def test_comment_reply_email_sent_when_enabled(client, admin_token, member_token, smtp_mock):
    line_id = Line.get_id_by_slug("the-vessel")
    # Member creates root comment
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"objectType": "Line", "objectId": line_id, "message": "Root comment"},
    )
    assert rv.status_code == 201, rv.text
    root_id = rv.json["id"]
    # Admin replies
    rv = client.post(
        "/api/comments",
        token=admin_token,
        json={
            "objectType": "Line",
            "objectId": line_id,
            "message": "Reply comment",
            "parentId": root_id,
        },
    )
    assert rv.status_code == 201, rv.text
    # No mails inside the request: the reply and the admins' new-comment notices go to the digest.
    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 0
    assert Notification.query.filter(Notification.type == NotificationTypeEnum.COMMENT_REPLY).count() == 1


def test_comment_reply_email_not_sent_when_disabled(client, admin_token, member_token, smtp_mock):
    # Disable setting for member
    rv = client.put(
        "/api/account/settings",
        token=member_token,
        json={
            "commentReplyMailsEnabled": False,
            "mentionMailsEnabled": True,
            "reactionNotificationsEnabled": True,
            "systemNotificationsEnabled": True,
            "moderatorTaskNotificationsEnabled": True,
            "adminMessageNotificationsEnabled": True,
            "notificationDigestFrequency": "daily",
            "language": "de",
            "colorScheme": "system",
            "excludeFromRankings": False,
            "todoListPrivate": False,
        },
    )
    assert rv.status_code == 200, rv.text
    line_id = Line.get_id_by_slug("the-vessel")
    # Member creates root comment
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"objectType": "Line", "objectId": line_id, "message": "Root comment"},
    )
    assert rv.status_code == 201, rv.text
    root_id = rv.json["id"]
    # Admin replies
    rv = client.post(
        "/api/comments",
        token=admin_token,
        json={
            "objectType": "Line",
            "objectId": line_id,
            "message": "Reply comment",
            "parentId": root_id,
        },
    )
    assert rv.status_code == 201, rv.text
    # No mails inside the request: the reply and the admins' new-comment notices go to the digest.
    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 0
    assert Notification.query.filter(Notification.type == NotificationTypeEnum.COMMENT_REPLY).count() == 1


def test_update_account_settings_invalid_language(client, member_token):
    rv = client.put(
        "/api/account/settings",
        token=member_token,
        json={
            "commentReplyMailsEnabled": True,
            "mentionMailsEnabled": True,
            "reactionNotificationsEnabled": True,
            "systemNotificationsEnabled": True,
            "moderatorTaskNotificationsEnabled": True,
            "adminMessageNotificationsEnabled": True,
            "notificationDigestFrequency": "daily",
            "language": "es",
            "colorScheme": "system",
            "excludeFromRankings": False,
            "todoListPrivate": False,
        },
    )
    assert rv.status_code == 400, rv.text


def _account_settings_payload(**overrides):
    payload = {
        "commentReplyMailsEnabled": True,
        "mentionMailsEnabled": True,
        "reactionNotificationsEnabled": True,
        "systemNotificationsEnabled": True,
        "moderatorTaskNotificationsEnabled": True,
        "adminMessageNotificationsEnabled": True,
        "notificationDigestFrequency": "daily",
        "language": "en",
        "colorScheme": "system",
        "excludeFromRankings": False,
        "todoListPrivate": False,
    }
    payload.update(overrides)
    return payload


def test_exclude_from_rankings_hides_user_until_turned_off(client, admin_token):
    rv = client.put(
        "/api/account/settings",
        token=admin_token,
        json=_account_settings_payload(excludeFromRankings=True),
    )
    assert rv.status_code == 200, rv.text
    assert rv.json["excludeFromRankings"] is True

    rv = client.get("/api/ranking?line_type=BOULDER&scale=FB")
    assert rv.status_code == 200
    assert rv.json == []

    rv = client.get("/api/users/admin-admin/statistics")
    assert rv.json["globalRankByLineType"]["BOULDER"] is None

    rv = client.put(
        "/api/account/settings",
        token=admin_token,
        json=_account_settings_payload(excludeFromRankings=False),
    )
    assert rv.status_code == 200, rv.text
    rv = client.get("/api/ranking?line_type=BOULDER&scale=FB")
    assert len(rv.json) == 1
    assert rv.json[0]["user"]["slug"] == "admin-admin"
    assert rv.json[0]["rankTop10"] == 1


def test_mention_mails_can_be_turned_off(client, admin_token, member_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    assert should_send_notification_mail(member.account_settings, NotificationTypeEnum.USER_MENTION) is True

    rv = client.put(
        "/api/account/settings", token=member_token, json=_account_settings_payload(mentionMailsEnabled=False)
    )
    assert rv.status_code == 200, rv.text
    assert rv.json["mentionMailsEnabled"] is False
    assert client.get("/api/account/settings", token=member_token).json["mentionMailsEnabled"] is False
    assert should_send_notification_mail(member.account_settings, NotificationTypeEnum.USER_MENTION) is False

    created = client.post(
        "/api/comments",
        token=admin_token,
        json={
            "message": f'<p><button data-mention-type="user" data-mention-id="{member.id}">M</button></p>',
            "objectType": "Line",
            "objectId": str(Line.get_id_by_slug("the-vessel")),
        },
    )
    assert created.status_code == 201, created.text
    # The in-app notification is still created, only the mail is left out.
    note_id = Notification.query.filter_by(user_id=member.id, type=NotificationTypeEnum.USER_MENTION).one().id

    send_notification_digests(current_app._get_current_object(), respect_digest_schedule=False)
    db.session.expire_all()
    # Left out of the mail for good: it is marked as delivered, so it is not mailed later.
    assert Notification.query.filter_by(id=note_id).one().delivered_at is not None

    # Turned on again, the old notification is not mailed with the next digest.
    rv = client.put("/api/account/settings", token=member_token, json=_account_settings_payload())
    assert rv.status_code == 200, rv.text
    with patch("scheduler_jobs.notification_digests.send_notification_digest_email") as mock_send:
        counts = send_notification_digests(current_app._get_current_object(), respect_digest_schedule=False)
    assert counts == {"usersMailed": 0, "notificationsMailed": 0}
    mock_send.assert_not_called()


def test_account_settings_require_the_mention_mail_setting(client, member_token):
    payload = _account_settings_payload()
    del payload["mentionMailsEnabled"]
    rv = client.put("/api/account/settings", token=member_token, json=payload)
    assert rv.status_code == 400, rv.text
