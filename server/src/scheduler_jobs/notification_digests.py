"""Scheduled notification digest mailer."""

from __future__ import annotations

import datetime

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy import func, text

from extensions import db
from models.enums.notification_digest_frequency_enum import (
    NotificationDigestFrequencyEnum,
)
from models.notification import Notification
from models.user import User
from util.email import send_notification_digest_email
from util.moderator_task_notifications import should_show_notification_to_user
from util.notification_visibility import user_can_see_notification
from util.notifications import should_send_notification_mail

JOB_ID = "send_notification_digests_daily"
_LOCK_NAME = "send_notification_digests_job_lock"
DIGEST_HOUR_UTC = 6


def register(app, scheduler: BackgroundScheduler) -> str:
    scheduler.add_job(
        func=lambda: _run_with_lock(app),
        # A fixed time of day, not an interval: an interval restarts with every worker restart, so the run
        # drifts across days and can miss the Monday of the weekly digests. UTC, like ``_is_monday_utc``.
        trigger=CronTrigger(hour=DIGEST_HOUR_UTC, minute=0, timezone="UTC"),
        id=JOB_ID,
        max_instances=1,
        coalesce=True,
        replace_existing=True,
    )
    return JOB_ID


def send_notification_digests(app, *, respect_digest_schedule: bool = True) -> dict[str, int]:
    """Send pending notification digest emails and mark them as delivered.

    When ``respect_digest_schedule`` is True (scheduler), weekly-digest users are skipped
    on non-Mondays. When False (dev trigger), all pending mail is sent immediately.

    Returns counts of users and notifications included in digest mails.
    """
    with app.app_context():
        user_ids = [
            row[0]
            for row in db.session.query(Notification.user_id)
            .filter(Notification.delivered_at.is_(None), Notification.dismissed_at.is_(None))
            .group_by(Notification.user_id)
            .order_by(func.min(Notification.time_created).asc())
            .all()
        ]

        users_mailed = 0
        notifications_mailed = 0
        users_failed = 0
        for user_id in user_ids:
            # One savepoint and one commit per user: a failure for one user must not stop the others,
            # and a user who was mailed must be marked as delivered even if a later user fails.
            try:
                with db.session.begin_nested():
                    mailed = _send_digest_for_user(user_id, respect_digest_schedule=respect_digest_schedule)
                db.session.commit()
            except Exception:
                users_failed += 1
                app.logger.exception("send_notification_digests failed for user %s", user_id)
                continue
            if mailed:
                users_mailed += 1
                notifications_mailed += mailed
        if users_failed:
            app.logger.error("send_notification_digests failed for %s of %s users", users_failed, len(user_ids))
        return {"usersMailed": users_mailed, "notificationsMailed": notifications_mailed}


def _send_digest_for_user(user_id, *, respect_digest_schedule: bool) -> int:
    """Mail one user's pending notifications and mark them as delivered. Does not commit.

    Notifications that the user's mail settings leave out are marked as delivered without a mail.

    Returns the number of notifications in the mail (0 when no mail was sent).
    """
    user = User.find_by_id(user_id)
    settings = user.account_settings
    if (
        respect_digest_schedule
        and settings.notification_digest_frequency == NotificationDigestFrequencyEnum.WEEKLY
        and not _is_monday_utc()
    ):
        return 0

    user_notifications = (
        Notification.query.filter(
            Notification.user_id == user_id,
            Notification.delivered_at.is_(None),
            Notification.dismissed_at.is_(None),
        )
        .order_by(Notification.time_created.asc())
        .all()
    )
    visible_notifications = [
        notification for notification in user_notifications if should_show_notification_to_user(user, notification.type)
    ]
    mail_notifications = [
        notification
        for notification in visible_notifications
        if should_send_notification_mail(settings, notification.type)
    ]
    # Left out because of the user's mail settings. They are marked as delivered too: otherwise they stay
    # pending forever, are reloaded on every run and are all mailed once the user switches the type back on.
    skipped_notifications = [
        notification for notification in visible_notifications if notification not in mail_notifications
    ]
    # Never mail names or links of entities the recipient may not see (any more).
    hidden_notifications = [
        notification for notification in mail_notifications if not user_can_see_notification(user, notification)
    ]
    mail_notifications = [
        notification for notification in mail_notifications if notification not in hidden_notifications
    ]
    if mail_notifications:
        send_notification_digest_email(user, mail_notifications)
    now_ts = text("CURRENT_TIMESTAMP")
    for notification in skipped_notifications + hidden_notifications + mail_notifications:
        db.session.query(Notification).filter(Notification.id == notification.id).update(
            {"delivered_at": now_ts}, synchronize_session=False
        )
    return len(mail_notifications)


def _run_with_lock(app) -> None:
    from schedulers import run_with_advisory_lock

    def work() -> None:
        counts = send_notification_digests(app)
        app.logger.info(
            "send_notification_digests mailed usersMailed=%s notificationsMailed=%s",
            counts["usersMailed"],
            counts["notificationsMailed"],
        )

    run_with_advisory_lock(
        app,
        _LOCK_NAME,
        work,
        skip_message="send_notification_digests skipped: another instance is running.",
        start_message="Starting send_notification_digests job.",
        complete_message="Completed send_notification_digests job.",
    )


def _is_monday_utc() -> bool:
    return datetime.datetime.now(datetime.timezone.utc).weekday() == 0
