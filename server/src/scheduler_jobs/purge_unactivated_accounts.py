"""Daily deletion of accounts that were never activated."""

from __future__ import annotations

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

DAILY_JOB_ID = "purge_unactivated_accounts_daily"
_LOCK_NAME = "purge_unactivated_accounts_job_lock"


def register(app, scheduler: BackgroundScheduler) -> str:
    scheduler.add_job(
        func=lambda: _run_with_lock(app),
        # The cutoff is a week, so the hour does not matter and UTC needs no rescheduling.
        trigger=CronTrigger(hour=4, minute=15, timezone="UTC"),
        id=DAILY_JOB_ID,
        max_instances=1,
        coalesce=True,
        replace_existing=True,
    )
    return DAILY_JOB_ID


def _run(app) -> None:
    from helpers.user_helpers import purge_unactivated_accounts

    deleted = purge_unactivated_accounts()
    app.logger.info("Deleted %d unactivated accounts.", deleted)


def _run_with_lock(app) -> None:
    from schedulers import run_with_advisory_lock

    run_with_advisory_lock(
        app,
        _LOCK_NAME,
        lambda: _run(app),
        skip_message="purge_unactivated_accounts skipped: another instance is running.",
        start_message="Starting purge_unactivated_accounts job.",
        complete_message="Completed purge_unactivated_accounts job.",
    )
