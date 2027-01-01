from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

from apscheduler.triggers.cron import CronTrigger


def test_scheduler_schedules_notification_digests_daily(client):
    """The digest job runs at a fixed time of day, so worker restarts cannot move or drop a run."""
    import schedulers as sched
    from app import app as flask_app
    from schedulers import init_schedulers

    if getattr(sched, "_scheduler", None) and sched._scheduler.running:
        sched._scheduler.shutdown(wait=False)
        sched._scheduler = None

    init_schedulers(flask_app)

    assert sched._scheduler is not None and sched._scheduler.running

    job = sched._scheduler.get_job("send_notification_digests_daily")
    assert job is not None, "Notification digest job should be registered"
    assert isinstance(job.trigger, CronTrigger)
    assert str(job.trigger.timezone) == "UTC"
    fields = {field.name: str(field) for field in job.trigger.fields}
    assert fields["hour"] == "6"
    assert fields["minute"] == "0"
    assert fields["day_of_week"] == "*"
    # Whenever the worker starts, the next runs are at 06:00 UTC on consecutive days.
    started = datetime(2027, 1, 3, 17, 42, tzinfo=timezone.utc)
    first = job.trigger.get_next_fire_time(None, started)
    second = job.trigger.get_next_fire_time(first, first)
    assert first == datetime(2027, 1, 4, 6, 0, tzinfo=timezone.utc)
    assert second == datetime(2027, 1, 5, 6, 0, tzinfo=timezone.utc)

    sched._scheduler.shutdown(wait=False)
    sched._scheduler = None


def _lock_connection(got_lock):
    """Stand-in for the dedicated connection the job lock is taken on."""
    connection = MagicMock()
    connection.execution_options.return_value = connection
    connection.execute.return_value.scalar.return_value = got_lock
    return connection


def test_digest_job_skips_when_advisory_lock_held(client):
    """Second worker must not send digests while another instance holds the lock."""
    from app import app as flask_app
    from scheduler_jobs import notification_digests

    with patch("scheduler_jobs.notification_digests.send_notification_digests") as mock_send:
        with patch("schedulers.db.engine.connect", return_value=_lock_connection(got_lock=False)):
            notification_digests._run_with_lock(flask_app)

    mock_send.assert_not_called()


def test_digest_job_sends_when_advisory_lock_acquired(client):
    """Owning worker sends digests after acquiring the advisory lock."""
    from app import app as flask_app
    from scheduler_jobs import notification_digests

    with patch(
        "scheduler_jobs.notification_digests.send_notification_digests",
        return_value={"usersMailed": 0, "notificationsMailed": 0},
    ) as mock_send:
        with patch("schedulers.db.engine.connect", return_value=_lock_connection(got_lock=True)):
            notification_digests._run_with_lock(flask_app)

    mock_send.assert_called_once_with(flask_app)


def _pending_notification(user, notification_type, *, actor_id=None, entity_type=None, entity_id=None):
    from extensions import db
    from util.notifications import create_notification_for_user

    notification = create_notification_for_user(
        user.id, notification_type, actor_id=actor_id, entity_type=entity_type, entity_id=entity_id
    )
    db.session.add(notification)
    db.session.commit()
    return notification


def test_deleting_the_actor_keeps_the_notification_without_actor(client):
    """The foreign key is ON DELETE SET NULL, so a pending notification can lose its actor."""
    from sqlalchemy import text

    from extensions import db
    from models.enums.notification_type_enum import NotificationTypeEnum
    from models.notification import Notification
    from models.user import User

    member = User.find_by_email("member@localcrag.invalid.org")
    actor = User()
    actor.email = "leaving-moderator@localcrag.invalid.org"
    actor.firstname = "Leaving"
    actor.lastname = "Moderator"
    actor.slug = "leaving-moderator"
    actor.password = "unused"
    db.session.add(actor)
    db.session.commit()
    note_id = _pending_notification(member, NotificationTypeEnum.SUGGESTION_PUBLISHED, actor_id=actor.id).id

    db.session.execute(text("DELETE FROM users WHERE id = :id"), {"id": actor.id})
    db.session.commit()
    db.session.expire_all()

    note = db.session.get(Notification, note_id)
    assert note is not None
    assert note.actor_id is None
    assert note.actor is None


def test_digest_items_render_without_actor(client, admin_token):
    """Every digest text that names the actor has a variant for a deleted actor account."""
    from models.ascent import Ascent
    from models.comment import Comment
    from models.enums.notification_type_enum import NotificationTypeEnum
    from models.line import Line
    from models.user import User
    from util.notification_digest_builder import build_digest_items

    member = User.find_by_email("member@localcrag.invalid.org")
    ascent = Ascent.query.first()
    created = client.post(
        "/api/comments",
        token=admin_token,
        json={
            "message": "<p>Nice line</p>",
            "objectType": "Line",
            "objectId": str(Line.get_id_by_slug("the-vessel")),
            "parentId": None,
        },
    )
    assert created.status_code == 201, created.text
    comment = Comment.find_by_id(created.json["id"])
    notes = [
        _pending_notification(
            member, NotificationTypeEnum.FA_MODERATION_REMOVED, entity_type="ascent", entity_id=ascent.id
        ),
        _pending_notification(
            member, NotificationTypeEnum.ASCENT_VIDEO_REMOVED, entity_type="ascent", entity_id=ascent.id
        ),
        _pending_notification(member, NotificationTypeEnum.SUGGESTION_PUBLISHED),
        _pending_notification(member, NotificationTypeEnum.SUGGESTION_REJECTED),
        _pending_notification(
            member, NotificationTypeEnum.COMMENT_CREATED, entity_type="comment", entity_id=comment.id
        ),
    ]
    assert all(note.actor is None for note in notes)

    html_items = [item["html"] for item in build_digest_items(notes, None)]

    assert len(html_items) == 5
    assert html_items[0].startswith("The FA label was removed from your ascent of <a ")
    assert html_items[1].startswith("The video was removed from your ascent of <a ")
    assert html_items[2].startswith("Your suggestion was published. <a ")
    assert html_items[3].startswith("Your suggestion was declined. <a ")
    assert html_items[4].startswith("New comment on <a ")
    for html_item in html_items:
        assert "contact us via email" not in html_item


def test_digest_items_still_name_an_existing_actor(client):
    from models.ascent import Ascent
    from models.enums.notification_type_enum import NotificationTypeEnum
    from models.user import User
    from util.notification_digest_builder import build_digest_items

    member = User.find_by_email("member@localcrag.invalid.org")
    moderator = User.find_by_email("moderator@localcrag.invalid.org")
    note = _pending_notification(
        member,
        NotificationTypeEnum.FA_MODERATION_REMOVED,
        actor_id=moderator.id,
        entity_type="ascent",
        entity_id=Ascent.query.first().id,
    )

    [item] = build_digest_items([note], None)

    assert item["html"].startswith(f"{moderator.firstname} {moderator.lastname} removed the FA label")
    assert "contact us via email moderator@localcrag.invalid.org." in item["html"]


def test_digest_job_mails_a_notification_without_actor(client):
    """A deleted actor account must not make the digest job fail."""
    from app import app as flask_app
    from extensions import db
    from models.ascent import Ascent
    from models.enums.notification_type_enum import NotificationTypeEnum
    from models.notification import Notification
    from models.user import User
    from scheduler_jobs.notification_digests import send_notification_digests

    member = User.find_by_email("member@localcrag.invalid.org")
    note_id = _pending_notification(
        member, NotificationTypeEnum.FA_MODERATION_REMOVED, entity_type="ascent", entity_id=Ascent.query.first().id
    ).id

    with patch("util.email.send_generic_mail") as mock_send:
        counts = send_notification_digests(flask_app, respect_digest_schedule=False)

    assert counts == {"usersMailed": 1, "notificationsMailed": 1}
    mock_send.assert_called_once()
    assert db.session.get(Notification, note_id).delivered_at is not None


def test_digest_job_isolates_a_failing_user(client):
    """One user's failure neither stops the other users nor leaves mailed users undelivered."""
    from app import app as flask_app
    from extensions import db
    from models.enums.notification_type_enum import NotificationTypeEnum
    from models.notification import Notification
    from models.user import User
    from scheduler_jobs.notification_digests import send_notification_digests

    recipients = [
        User.find_by_email(email)
        for email in ("member@localcrag.invalid.org", "user@localcrag.invalid.org", "moderator@localcrag.invalid.org")
    ]
    recipient_ids = [recipient.id for recipient in recipients]
    note_ids = [
        _pending_notification(recipient, NotificationTypeEnum.SUGGESTION_PUBLISHED).id for recipient in recipients
    ]
    failing_ids = {recipient_ids[1]}
    mailed_user_ids = []

    def send(recipient, notifications):
        if recipient.id in failing_ids:
            raise RuntimeError("mail for this user cannot be built")
        mailed_user_ids.append(recipient.id)

    with patch("scheduler_jobs.notification_digests.send_notification_digest_email", side_effect=send):
        counts = send_notification_digests(flask_app, respect_digest_schedule=False)

    assert counts == {"usersMailed": 2, "notificationsMailed": 2}
    assert mailed_user_ids == [recipient_ids[0], recipient_ids[2]]
    db.session.expire_all()
    assert db.session.get(Notification, note_ids[0]).delivered_at is not None
    assert db.session.get(Notification, note_ids[1]).delivered_at is None
    assert db.session.get(Notification, note_ids[2]).delivered_at is not None

    # The next run mails only the user who failed before: nobody is mailed twice.
    mailed_user_ids.clear()
    failing_ids.clear()
    with patch("scheduler_jobs.notification_digests.send_notification_digest_email", side_effect=send):
        counts = send_notification_digests(flask_app, respect_digest_schedule=False)

    assert counts == {"usersMailed": 1, "notificationsMailed": 1}
    assert mailed_user_ids == [recipient_ids[1]]
    db.session.expire_all()
    assert db.session.get(Notification, note_ids[1]).delivered_at is not None


def _digest_member():
    """Loaded per use: a digest run ends the session that an earlier instance belongs to."""
    from models.user import User

    return User.find_by_email("member@localcrag.invalid.org")


def _run_digests(**kwargs):
    """Run the digest job with the mail patched out. Returns the counts and the mailed notification ids."""
    from app import app as flask_app
    from scheduler_jobs.notification_digests import send_notification_digests

    mailed_ids = []

    def send(_recipient, notifications):
        mailed_ids.extend(notification.id for notification in notifications)

    with patch("scheduler_jobs.notification_digests.send_notification_digest_email", side_effect=send):
        counts = send_notification_digests(flask_app, **kwargs)
    return counts, mailed_ids


def _set_mail_settings(**values):
    from extensions import db

    user = _digest_member()
    for name, value in values.items():
        setattr(user.account_settings, name, value)
    db.session.add(user.account_settings)
    db.session.commit()


def test_digest_job_marks_notifications_skipped_by_mail_settings_as_delivered(client):
    """A type that is switched off is not mailed, and its notifications do not stay pending."""
    from extensions import db
    from models.enums.notification_type_enum import NotificationTypeEnum
    from models.notification import Notification

    _set_mail_settings(mention_mails_enabled=False, reaction_notifications_enabled=False)
    skipped_ids = [
        _pending_notification(_digest_member(), notification_type).id
        for notification_type in (
            NotificationTypeEnum.USER_MENTION,
            NotificationTypeEnum.REACTION,
            # Release notes are in-app only for everyone.
            NotificationTypeEnum.RELEASE_NOTES,
        )
    ]
    mailed_id = _pending_notification(_digest_member(), NotificationTypeEnum.SUGGESTION_PUBLISHED).id

    counts, mailed_ids = _run_digests(respect_digest_schedule=False)

    assert counts == {"usersMailed": 1, "notificationsMailed": 1}
    assert mailed_ids == [mailed_id]
    for note_id in skipped_ids + [mailed_id]:
        note = db.session.get(Notification, note_id)
        assert note.delivered_at is not None
        # Only the mail is left out: the notification stays in the in-app list.
        assert note.dismissed_at is None


def test_digest_job_does_not_mail_the_backlog_after_a_type_is_switched_back_on(client):
    from extensions import db
    from models.enums.notification_type_enum import NotificationTypeEnum
    from models.notification import Notification

    _set_mail_settings(mention_mails_enabled=False)
    old_ids = [_pending_notification(_digest_member(), NotificationTypeEnum.USER_MENTION).id for _ in range(3)]

    assert _run_digests(respect_digest_schedule=False) == ({"usersMailed": 0, "notificationsMailed": 0}, [])

    _set_mail_settings(mention_mails_enabled=True)
    new_id = _pending_notification(_digest_member(), NotificationTypeEnum.USER_MENTION).id

    # Only the notification created after switching the type back on is mailed.
    assert _run_digests(respect_digest_schedule=False) == ({"usersMailed": 1, "notificationsMailed": 1}, [new_id])
    assert all(db.session.get(Notification, note_id).delivered_at is not None for note_id in old_ids + [new_id])

    # Nothing is pending any more, so a further run mails nobody.
    assert _run_digests(respect_digest_schedule=False) == ({"usersMailed": 0, "notificationsMailed": 0}, [])


def test_digest_job_keeps_notifications_of_a_weekly_user_pending_until_monday(client):
    """Outside the weekly digest day nothing is evaluated, so nothing is marked as delivered early."""
    from extensions import db
    from models.enums.notification_digest_frequency_enum import (
        NotificationDigestFrequencyEnum,
    )
    from models.enums.notification_type_enum import NotificationTypeEnum
    from models.notification import Notification

    _set_mail_settings(
        notification_digest_frequency=NotificationDigestFrequencyEnum.WEEKLY, mention_mails_enabled=False
    )
    note_id = _pending_notification(_digest_member(), NotificationTypeEnum.USER_MENTION).id

    with patch("scheduler_jobs.notification_digests._is_monday_utc", return_value=False):
        _run_digests()
    assert db.session.get(Notification, note_id).delivered_at is None

    with patch("scheduler_jobs.notification_digests._is_monday_utc", return_value=True):
        _run_digests()
    assert db.session.get(Notification, note_id).delivered_at is not None
