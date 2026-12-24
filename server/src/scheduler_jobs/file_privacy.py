"""Keeps the files of secret spots under the private storage prefix."""

from __future__ import annotations

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger

JOB_ID = "file_privacy_sync"


def register(app, scheduler: BackgroundScheduler) -> str:
    scheduler.add_job(
        func=lambda: _run(app),
        trigger=IntervalTrigger(minutes=1),
        id=JOB_ID,
        max_instances=1,
        coalesce=True,
        replace_existing=True,
    )
    return JOB_ID


def _run(app) -> None:
    # No advisory lock: each file is moved under its own row lock, so workers
    # that run at the same time skip the files another one is moving.
    from util.file_privacy import sync_file_privacy

    with app.app_context():
        sync_file_privacy()
