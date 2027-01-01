"""Hourly CondiCaster conditions refresh."""

from __future__ import annotations

import datetime

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.date import DateTrigger
from apscheduler.triggers.interval import IntervalTrigger

JOB_ID = "condicaster_refresh_hourly"
_LOCK_NAME = "condicaster_refresh_job_lock"
# A single-crag refresh that finds the lock taken is tried again for up to ten minutes.
REFRESH_ONE_RETRY_DELAY = datetime.timedelta(seconds=30)
MAX_REFRESH_ONE_ATTEMPTS = 20


def register(app, scheduler: BackgroundScheduler) -> str:
    scheduler.add_job(
        func=lambda: _run_with_lock(app),
        trigger=IntervalTrigger(hours=1),
        id=JOB_ID,
        max_instances=1,
        coalesce=True,
        replace_existing=True,
    )
    return JOB_ID


def enqueue(app, crag_id: int) -> bool:
    """Refresh one crag as soon as the scheduler can, without blocking the request."""
    from schedulers import schedule_immediate_job

    return schedule_immediate_job(
        f"condicaster_refresh_{crag_id}",
        lambda: _refresh_one_with_lock(app, crag_id),
    )


def _run_with_lock(app) -> None:
    from schedulers import run_with_advisory_lock
    from util.condicaster import refresh_all

    run_with_advisory_lock(
        app,
        _LOCK_NAME,
        refresh_all,
        skip_message="CondiCaster refresh skipped: another instance is running.",
        start_message="Starting CondiCaster refresh.",
        complete_message="Completed CondiCaster refresh.",
    )


def _refresh_one_with_lock(app, crag_id: int, attempt: int = 1) -> None:
    from schedulers import run_with_advisory_lock
    from util.condicaster import refresh_one

    got_lock = False

    def work() -> None:
        nonlocal got_lock
        got_lock = True
        refresh_one(crag_id)

    run_with_advisory_lock(
        app,
        _LOCK_NAME,
        work,
        skip_message=f"CondiCaster refresh for {crag_id} postponed: another instance is running.",
        start_message=f"Starting CondiCaster refresh for {crag_id}.",
        complete_message=f"Completed CondiCaster refresh for {crag_id}.",
    )
    if not got_lock:
        _retry_refresh_one(app, crag_id, attempt)


def _retry_refresh_one(app, crag_id: int, attempt: int) -> None:
    """Try a postponed single-crag refresh again once the running refresh has had time to finish.

    The running refresh may have collected its crag ids before this crag was linked, so skipping would leave
    the new link without data until the next hourly run.
    """
    from schedulers import get_scheduler

    if attempt >= MAX_REFRESH_ONE_ATTEMPTS:
        app.logger.warning(
            "CondiCaster refresh for %s given up after %s attempts; the hourly refresh will cover it.",
            crag_id,
            attempt,
        )
        return

    scheduler = get_scheduler()
    if not scheduler or not scheduler.running:
        return

    scheduler.add_job(
        func=lambda: _refresh_one_with_lock(app, crag_id, attempt + 1),
        trigger=DateTrigger(run_date=datetime.datetime.now(datetime.timezone.utc) + REFRESH_ONE_RETRY_DELAY),
        id=f"condicaster_refresh_{crag_id}",
        max_instances=1,
        coalesce=True,
        replace_existing=True,
    )
