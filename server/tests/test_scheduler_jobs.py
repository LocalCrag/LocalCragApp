"""Scheduler plumbing (schedulers.py) and the lock-and-run wrappers in scheduler_jobs/."""

import datetime
import logging
import zlib
from contextlib import contextmanager
from unittest.mock import MagicMock, patch

import pytest
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.date import DateTrigger
from apscheduler.triggers.interval import IntervalTrigger
from sqlalchemy import text
from sqlalchemy.orm import scoped_session, sessionmaker

import schedulers as sched
from app import app
from extensions import db
from models.instance_settings import InstanceSettings
from scheduler_jobs import (
    build_rankings,
    closure_materialization,
    condicaster,
    delete_orphan_storage_objects,
    delete_unattached_files,
    notification_digests,
    purge_unactivated_accounts,
    register_jobs,
    topo_quality_week,
)

# (job module, function the locked run calls, lock name)
LOCKED_JOBS = [
    pytest.param(build_rankings, "util.build_rankings.build_rankings", "build_rankings_job_lock", id="build_rankings"),
    pytest.param(
        closure_materialization,
        "scheduler_jobs.closure_materialization.apply_materialized_closures",
        "apply_closure_schedules_job_lock",
        id="closure_materialization",
    ),
    pytest.param(condicaster, "util.condicaster.refresh_all", "condicaster_refresh_job_lock", id="condicaster"),
    pytest.param(
        delete_unattached_files,
        "util.file_links.delete_unattached_files",
        "delete_unattached_files_job_lock",
        id="delete_unattached_files",
    ),
    pytest.param(
        purge_unactivated_accounts,
        "helpers.user_helpers.purge_unactivated_accounts",
        "purge_unactivated_accounts_job_lock",
        id="purge_unactivated_accounts",
    ),
    pytest.param(
        topo_quality_week,
        "util.topo_quality_history.run_weekly_maintenance",
        "topo_quality_week_job_lock",
        id="topo_quality_week",
    ),
    pytest.param(
        delete_orphan_storage_objects,
        "uploader.orphan_sweep.sweep_orphan_storage_objects",
        "delete_orphan_storage_objects_job_lock",
        id="delete_orphan_storage_objects",
    ),
]


def _lock_id(lock_name):
    return zlib.crc32(lock_name.encode("utf-8"))


@contextmanager
def _lock_held_elsewhere(lock_name):
    """Hold the advisory lock on a second connection, as another worker would."""
    with db.engine.connect() as other:
        assert other.execute(text("SELECT pg_try_advisory_lock(:id)"), {"id": _lock_id(lock_name)}).scalar()
        try:
            yield
        finally:
            other.execute(text("SELECT pg_advisory_unlock(:id)"), {"id": _lock_id(lock_name)})
            other.commit()


def _lock_is_free(lock_name):
    with db.engine.connect() as other:
        got = other.execute(text("SELECT pg_try_advisory_lock(:id)"), {"id": _lock_id(lock_name)}).scalar()
        if got:
            other.execute(text("SELECT pg_advisory_unlock(:id)"), {"id": _lock_id(lock_name)})
        other.commit()
        return got


def _lock_holders(lock_name):
    """Count the connections holding the lock, whichever pool they sit in.

    ``_lock_is_free`` cannot see a lock leaked into this process's own pool: advisory locks are
    re-entrant, so the pooled connection that holds it can take it again.
    """
    with db.engine.connect() as other:
        return other.execute(
            text(
                "SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND objid = :id "
                "AND database = (SELECT oid FROM pg_database WHERE datname = current_database())"
            ),
            {"id": _lock_id(lock_name)},
        ).scalar()


@contextmanager
def _app_log(caplog):
    # app.logger does not propagate; attach caplog's handler directly.
    app.logger.addHandler(caplog.handler)
    caplog.set_level(logging.INFO, logger=app.logger.name)
    try:
        yield
    finally:
        app.logger.removeHandler(caplog.handler)


@contextmanager
def _paused_scheduler():
    """A running scheduler whose jobs never fire, installed as the process scheduler."""
    previous = sched._scheduler
    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.start(paused=True)
    sched._scheduler = scheduler
    try:
        yield scheduler
    finally:
        scheduler.shutdown(wait=False)
        sched._scheduler = previous


@pytest.fixture
def no_scheduler():
    previous = sched._scheduler
    sched._scheduler = None
    yield
    sched._scheduler = previous


# Locked job runs


@pytest.mark.parametrize("job,work_target,lock_name", LOCKED_JOBS)
def test_locked_job_runs_its_work_and_releases_the_lock(client, caplog, job, work_target, lock_name):
    with patch(work_target, return_value=0) as work, _app_log(caplog):
        job._run_with_lock(app)

    work.assert_called_once_with()
    assert _lock_is_free(lock_name)
    assert "Completed " in caplog.text


@pytest.mark.parametrize("job,work_target,lock_name", LOCKED_JOBS)
def test_locked_job_skips_while_another_worker_holds_the_lock(client, caplog, job, work_target, lock_name):
    with patch(work_target) as work, _app_log(caplog), _lock_held_elsewhere(lock_name):
        job._run_with_lock(app)

    work.assert_not_called()
    assert "another instance is running" in caplog.text


@pytest.mark.parametrize("job,work_target,lock_name", LOCKED_JOBS)
def test_locked_job_failure_is_raised_and_releases_the_lock(client, job, work_target, lock_name):
    with patch(work_target, side_effect=RuntimeError("job broke")):
        with pytest.raises(RuntimeError, match="job broke"):
            job._run_with_lock(app)

    assert _lock_is_free(lock_name)


def test_build_rankings_job_commits_the_rankings(client):
    with patch("util.build_rankings.build_rankings") as work, patch.object(db.session, "commit") as commit:
        build_rankings._run_with_lock(app)

    work.assert_called_once_with()
    # Once for the rankings and once by the lock helper after the work.
    assert commit.call_count == 2


def test_purge_job_logs_the_number_of_deleted_accounts(client, caplog):
    with patch("helpers.user_helpers.purge_unactivated_accounts", return_value=3), _app_log(caplog):
        purge_unactivated_accounts._run_with_lock(app)

    assert "Deleted 3 unactivated accounts." in caplog.text


def test_orphan_sweep_job_does_nothing_when_disabled(client, caplog):
    previous = app.config.get("ORPHAN_SWEEP_ENABLED", True)
    app.config["ORPHAN_SWEEP_ENABLED"] = False
    try:
        with patch("uploader.orphan_sweep.sweep_orphan_storage_objects") as work, _app_log(caplog):
            delete_orphan_storage_objects._run_with_lock(app)
    finally:
        app.config["ORPHAN_SWEEP_ENABLED"] = previous

    work.assert_not_called()
    assert "ORPHAN_SWEEP_ENABLED is off" in caplog.text


def test_condicaster_single_crag_refresh_runs_under_the_lock(client):
    with patch("util.condicaster.refresh_one") as refresh_one:
        condicaster._refresh_one_with_lock(app, 42)

    refresh_one.assert_called_once_with(42)
    assert _lock_is_free("condicaster_refresh_job_lock")


def test_condicaster_single_crag_refresh_skips_while_locked(client):
    with patch("util.condicaster.refresh_one") as refresh_one, _lock_held_elsewhere("condicaster_refresh_job_lock"):
        condicaster._refresh_one_with_lock(app, 42)

    refresh_one.assert_not_called()


def test_condicaster_single_crag_refresh_is_retried_when_the_lock_is_taken(client):
    """The running refresh may not know the crag yet, so the single refresh must not be dropped."""
    with patch("util.condicaster.refresh_one") as refresh_one, _paused_scheduler() as scheduler:
        before = datetime.datetime.now(datetime.timezone.utc)
        with _lock_held_elsewhere("condicaster_refresh_job_lock"):
            condicaster._refresh_one_with_lock(app, 42)

        refresh_one.assert_not_called()
        retry = scheduler.get_job("condicaster_refresh_42")
        assert retry is not None
        assert isinstance(retry.trigger, DateTrigger)
        assert retry.trigger.run_date >= before + condicaster.REFRESH_ONE_RETRY_DELAY

        # The lock is free again: the retry refreshes the crag and schedules nothing more.
        scheduler.remove_job("condicaster_refresh_42")
        retry.func()

        refresh_one.assert_called_once_with(42)
        assert scheduler.get_job("condicaster_refresh_42") is None


def test_condicaster_single_crag_refresh_gives_up_after_the_last_attempt(client, caplog):
    with patch("util.condicaster.refresh_one") as refresh_one, _paused_scheduler() as scheduler, _app_log(caplog):
        with _lock_held_elsewhere("condicaster_refresh_job_lock"):
            condicaster._refresh_one_with_lock(app, 42, attempt=condicaster.MAX_REFRESH_ONE_ATTEMPTS - 1)
            assert scheduler.get_job("condicaster_refresh_42") is not None
            scheduler.remove_job("condicaster_refresh_42")

            condicaster._refresh_one_with_lock(app, 42, attempt=condicaster.MAX_REFRESH_ONE_ATTEMPTS)

        assert scheduler.get_job("condicaster_refresh_42") is None

    refresh_one.assert_not_called()
    assert "given up" in caplog.text


def test_condicaster_single_crag_refresh_is_not_retried_after_it_ran_or_failed(client):
    with _paused_scheduler() as scheduler:
        with patch("util.condicaster.refresh_one"):
            condicaster._refresh_one_with_lock(app, 42)
        with patch("util.condicaster.refresh_one", side_effect=RuntimeError("api down")):
            with pytest.raises(RuntimeError, match="api down"):
                condicaster._refresh_one_with_lock(app, 42)

        assert scheduler.get_job("condicaster_refresh_42") is None


def test_condicaster_single_crag_refresh_skips_without_a_running_scheduler(client, no_scheduler):
    with patch("util.condicaster.refresh_one") as refresh_one, _lock_held_elsewhere("condicaster_refresh_job_lock"):
        condicaster._refresh_one_with_lock(app, 42)

    refresh_one.assert_not_called()


# run_with_advisory_lock error handling


def _run_test_lock(lock_name, work):
    sched.run_with_advisory_lock(
        app, lock_name, work, skip_message="skip", start_message="start", complete_message="done"
    )


@pytest.mark.parametrize("commits", [1, 2, 3])
def test_lock_is_released_when_the_work_commits_on_a_pooled_session(client, monkeypatch, commits):
    """Every commit returns the session's connection to the pool, as in production.

    The test session is pinned to one connection, which hides a lock that is taken on one pooled
    connection and released on another.
    """
    lock_name = f"test_lock_pooled_{commits}"
    pooled_session = scoped_session(sessionmaker(bind=db.engine))
    monkeypatch.setattr(db, "session", pooled_session)
    # Leave two idle connections in the pool, as after two parallel requests.
    with db.engine.connect(), db.engine.connect():
        pass

    def work():
        for _ in range(commits):
            db.session.execute(text("SELECT 1"))
            db.session.commit()

    try:
        _run_test_lock(lock_name, work)
        assert _lock_holders(lock_name) == 0
    finally:
        pooled_session.remove()
        # Drop the pool so a leaked lock cannot outlive a failing run of this test.
        db.engine.dispose()


def test_lock_is_held_on_another_connection_while_the_work_runs(client):
    seen = []

    _run_test_lock("test_lock_held", lambda: seen.append(_lock_is_free("test_lock_held")))

    assert seen == [False]
    assert _lock_holders("test_lock_held") == 0


def test_work_runs_when_the_lock_connection_fails(client, caplog):
    """Without the lock the job still runs, rather than never running at all."""
    work = MagicMock()
    with patch.object(db.engine, "connect", side_effect=RuntimeError("db down")), _app_log(caplog):
        _run_test_lock("test_lock", work)

    work.assert_called_once_with()
    assert "Failed to acquire lock" in caplog.text


def test_work_runs_when_the_lock_query_fails(client, caplog):
    work = MagicMock()
    connection = MagicMock()
    connection.execution_options.return_value = connection
    connection.execute.side_effect = RuntimeError("lock query failed")
    with patch.object(db.engine, "connect", return_value=connection), _app_log(caplog):
        _run_test_lock("test_lock", work)

    work.assert_called_once_with()
    # The lock was never taken, so there is nothing to unlock; the connection is still returned.
    connection.execute.assert_called_once()
    connection.close.assert_called_once_with()
    assert "Failed to acquire lock" in caplog.text


def test_failed_unlock_drops_the_connection_and_is_not_raised(client, caplog):
    work = MagicMock()
    lock_result = MagicMock()
    lock_result.scalar.return_value = True
    connection = MagicMock()
    connection.execution_options.return_value = connection
    connection.execute.side_effect = [lock_result, RuntimeError("unlock failed")]
    with patch.object(db.engine, "connect", return_value=connection), _app_log(caplog):
        _run_test_lock("test_lock", work)

    work.assert_called_once_with()
    # A pooled connection would keep the lock; a closed database connection releases it.
    connection.invalidate.assert_called_once_with()
    connection.close.assert_called_once_with()
    assert "Failed to release lock" in caplog.text


def test_failing_work_rolls_back_before_raising(client):
    with patch.object(db.session, "rollback") as rollback:
        with pytest.raises(ValueError):
            sched.run_with_advisory_lock(
                app,
                "test_lock_failing_work",
                MagicMock(side_effect=ValueError("bad")),
                skip_message="skip",
                start_message="start",
                complete_message="done",
            )

    rollback.assert_called_once_with()
    assert _lock_is_free("test_lock_failing_work")


def test_skipped_run_does_not_unlock_the_other_workers_lock(client):
    work = MagicMock()
    with _lock_held_elsewhere("test_lock_skip"):
        sched.run_with_advisory_lock(
            app, "test_lock_skip", work, skip_message="skip", start_message="start", complete_message="done"
        )
        assert not _lock_is_free("test_lock_skip")

    work.assert_not_called()


# Immediate jobs and rescheduling


@pytest.mark.parametrize(
    "enqueue,job_id",
    [
        (lambda: closure_materialization.enqueue_closure_materialization(app), "apply_closure_schedules_immediate"),
        (lambda: condicaster.enqueue(app, 7), "condicaster_refresh_7"),
    ],
    ids=["closure_materialization", "condicaster"],
)
def test_enqueue_returns_false_without_a_running_scheduler(client, no_scheduler, enqueue, job_id):
    assert enqueue() is False


@pytest.mark.parametrize(
    "enqueue,job_id,run_target,expected_args",
    [
        (
            lambda: closure_materialization.enqueue_closure_materialization(app),
            "apply_closure_schedules_immediate",
            "scheduler_jobs.closure_materialization._run_with_lock",
            (app,),
        ),
        (
            lambda: condicaster.enqueue(app, 7),
            "condicaster_refresh_7",
            "scheduler_jobs.condicaster._refresh_one_with_lock",
            (app, 7),
        ),
    ],
    ids=["closure_materialization", "condicaster"],
)
def test_enqueue_adds_one_coalesced_job_when_the_scheduler_runs(client, enqueue, job_id, run_target, expected_args):
    with _paused_scheduler() as scheduler:
        assert enqueue() is True
        assert enqueue() is True

        jobs = [job for job in scheduler.get_jobs() if job.id == job_id]
        assert len(jobs) == 1
        job = jobs[0]
        assert isinstance(job.trigger, DateTrigger)
        assert job.coalesce is True
        assert job.max_instances == 1
        with patch(run_target) as run:
            job.func()
        run.assert_called_once_with(*expected_args)


def test_reschedule_is_a_no_op_without_a_running_scheduler(client, no_scheduler):
    sched.reschedule_job_trigger("missing", IntervalTrigger(minutes=1))
    assert sched.get_scheduler() is None


@pytest.mark.parametrize(
    "job,reschedule,job_id,hour,minute",
    [
        (
            closure_materialization,
            closure_materialization.reschedule_closure_materialization_job,
            "apply_closure_schedules_daily",
            0,
            0,
        ),
        (
            delete_unattached_files,
            delete_unattached_files.reschedule_unattached_file_cleanup_job,
            "delete_unattached_files_daily",
            3,
            0,
        ),
        (topo_quality_week, topo_quality_week.reschedule_topo_quality_week_job, "topo_quality_week_daily", 3, 20),
    ],
    ids=["closure_materialization", "delete_unattached_files", "topo_quality_week"],
)
def test_daily_jobs_follow_the_instance_timezone(client, job, reschedule, job_id, hour, minute):
    with _paused_scheduler() as scheduler:
        assert job.register(app, scheduler) == job_id
        assert str(scheduler.get_job(job_id).trigger.timezone) == "UTC"

        settings = InstanceSettings.return_it()
        settings.timezone = "Europe/Zurich"
        db.session.commit()
        reschedule(app)

        trigger = scheduler.get_job(job_id).trigger
        assert isinstance(trigger, CronTrigger)
        assert str(trigger.timezone) == "Europe/Zurich"
        fields = {field.name: str(field) for field in trigger.fields}
        assert fields["hour"] == str(hour)
        assert fields["minute"] == str(minute)


# Registration


EXPECTED_JOBS = {
    "build_rankings_every_15m": (build_rankings, IntervalTrigger),
    "condicaster_refresh_hourly": (condicaster, IntervalTrigger),
    "send_notification_digests_daily": (notification_digests, CronTrigger),
    "apply_closure_schedules_daily": (closure_materialization, CronTrigger),
    "delete_unattached_files_daily": (delete_unattached_files, CronTrigger),
    "topo_quality_week_daily": (topo_quality_week, CronTrigger),
    "purge_unactivated_accounts_daily": (purge_unactivated_accounts, CronTrigger),
    "delete_orphan_storage_objects_daily": (delete_orphan_storage_objects, CronTrigger),
}


def test_register_jobs_adds_every_job_with_its_locked_run(client):
    with _paused_scheduler() as scheduler:
        job_ids = register_jobs(app, scheduler)

        assert sorted(job_ids) == sorted(EXPECTED_JOBS)
        for job_id, (module, trigger_type) in EXPECTED_JOBS.items():
            job = scheduler.get_job(job_id)
            assert isinstance(job.trigger, trigger_type), job_id
            assert job.max_instances == 1 and job.coalesce is True, job_id
            with patch.object(module, "_run_with_lock") as run:
                job.func()
            run.assert_called_once_with(app)


def test_init_schedulers_does_not_start_a_second_scheduler(client):
    with _paused_scheduler() as scheduler:
        with patch("scheduler_jobs.register_jobs") as register:
            sched.init_schedulers(app)

        register.assert_not_called()
        assert sched.get_scheduler() is scheduler
