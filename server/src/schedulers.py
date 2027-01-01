"""Generic APScheduler setup and shared job infrastructure."""

from __future__ import annotations

import atexit
import datetime
import zlib
from collections.abc import Callable
from typing import Optional

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.base import BaseTrigger
from apscheduler.triggers.date import DateTrigger
from sqlalchemy import text

from extensions import db

# Keep a module-level reference so we don't start multiple schedulers per process
_scheduler: Optional[BackgroundScheduler] = None


def get_scheduler() -> Optional[BackgroundScheduler]:
    return _scheduler


def run_with_advisory_lock(
    app,
    lock_name: str,
    work: Callable[[], None],
    *,
    skip_message: str,
    start_message: str,
    complete_message: str,
) -> None:
    """Run ``work`` inside an app context, guarded by a Postgres advisory lock.

    Session-level advisory locks belong to one database connection. The lock is therefore taken and
    released on a dedicated connection that is held for the whole job. ``db.session`` hands its
    connection back to the pool on every commit, so an unlock sent through it can reach a different
    connection and leave the lock held.
    """
    with app.app_context():
        lock_id = zlib.crc32(lock_name.encode("utf-8"))
        lock_connection = None
        locked = False
        try:
            try:
                lock_connection = db.engine.connect().execution_options(isolation_level="AUTOCOMMIT")
                locked = lock_connection.execute(
                    text("SELECT pg_try_advisory_lock(:lock_id)"), {"lock_id": lock_id}
                ).scalar()
                run_work = locked
            except Exception:
                # Without a working lock the job still runs, rather than never running at all.
                app.logger.exception("Failed to acquire lock %s", lock_id)
                run_work = True

            if not run_work:
                app.logger.info(skip_message)
                return

            app.logger.info(start_message)
            work()
            # Some jobs leave their last changes uncommitted and rely on this commit.
            db.session.commit()
            app.logger.info(complete_message)
        except Exception:
            db.session.rollback()
            raise
        finally:
            if lock_connection is not None:
                _release_advisory_lock(app, lock_connection, lock_id, locked)


def _release_advisory_lock(app, lock_connection, lock_id: int, locked: bool) -> None:
    try:
        if locked:
            lock_connection.execute(text("SELECT pg_advisory_unlock(:lock_id)"), {"lock_id": lock_id})
    except Exception:
        app.logger.exception("Failed to release lock %s", lock_id)
        # Closing the database connection releases the lock; a pooled one would keep it.
        lock_connection.invalidate()
    finally:
        lock_connection.close()


def schedule_immediate_job(job_id: str, func: Callable[[], None]) -> bool:
    """Queue a one-shot job to run as soon as possible.

    Multiple requests coalesce into a single pending job. Returns False when the
    background scheduler is not running (caller should run work synchronously).
    """
    if not _scheduler or not _scheduler.running:
        return False

    _scheduler.add_job(
        func=func,
        trigger=DateTrigger(run_date=datetime.datetime.now(datetime.timezone.utc)),
        id=job_id,
        max_instances=1,
        coalesce=True,
        replace_existing=True,
    )
    return True


def reschedule_job_trigger(job_id: str, trigger: BaseTrigger) -> None:
    """Update an existing job's trigger when the scheduler is running."""
    if not _scheduler or not _scheduler.running:
        return
    _scheduler.reschedule_job(job_id, trigger=trigger)


def init_schedulers(app) -> None:
    """Initialize and start background schedulers.

    Safe to call multiple times; it will only start once per process.
    """
    global _scheduler
    if _scheduler and _scheduler.running:
        return

    from scheduler_jobs import register_jobs

    scheduler = BackgroundScheduler(timezone="UTC")
    job_ids = register_jobs(app, scheduler)
    scheduler.start()
    _scheduler = scheduler
    app.logger.info("APScheduler started with jobs: %s", ", ".join(job_ids))

    atexit.register(lambda: _scheduler and _scheduler.shutdown(wait=False))
