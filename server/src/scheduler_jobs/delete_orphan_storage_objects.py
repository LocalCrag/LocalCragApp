"""Daily deletion of storage objects that no file row references."""

from __future__ import annotations

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

DAILY_JOB_ID = "delete_orphan_storage_objects_daily"
_LOCK_NAME = "delete_orphan_storage_objects_job_lock"


def register(app, scheduler: BackgroundScheduler) -> str:
    scheduler.add_job(
        func=lambda: _run_with_lock(app),
        # 03:30 UTC, after the cleanup of unattached file rows, which removes the objects of its rows itself.
        trigger=CronTrigger(hour=3, minute=30, timezone="UTC"),
        id=DAILY_JOB_ID,
        max_instances=1,
        coalesce=True,
        replace_existing=True,
    )
    return DAILY_JOB_ID


def _run_with_lock(app) -> None:
    from schedulers import run_with_advisory_lock
    from uploader.orphan_sweep import sweep_orphan_storage_objects

    if not app.config.get("ORPHAN_SWEEP_ENABLED", True):
        app.logger.info("delete_orphan_storage_objects skipped: ORPHAN_SWEEP_ENABLED is off.")
        return

    run_with_advisory_lock(
        app,
        _LOCK_NAME,
        sweep_orphan_storage_objects,
        skip_message="delete_orphan_storage_objects skipped: another instance is running.",
        start_message="Starting delete_orphan_storage_objects job.",
        complete_message="Completed delete_orphan_storage_objects job.",
    )
