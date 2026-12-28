import datetime
import logging
import time

import pytest
from botocore.exceptions import ClientError
from flask import Flask, current_app

from config.env_var_config import overwrite_config_by_env_vars
from config.validate_config import validate_config
from extensions import db
from models.file import File
from scheduler_jobs import delete_orphan_storage_objects
from uploader import orphan_sweep
from uploader.file_storage import storage_keys_for_deleted_file
from uploader.orphan_sweep import (
    SKIPPED_DISABLED,
    SKIPPED_NO_BUCKET,
    SKIPPED_NO_FILE_ROWS,
    SKIPPED_TOO_MANY_ORPHANS,
    sweep_orphan_storage_objects,
)

MIN_AGE_DAYS = 7


def _bucket():
    return current_app.config["S3_BUCKET"]


def _put(s3_mock, key, body=b"x"):
    s3_mock.put_object(Bucket=_bucket(), Key=key, Body=body)


def _exists(s3_mock, key):
    try:
        s3_mock.head_object(Bucket=_bucket(), Key=key)
    except ClientError:
        return False
    return True


def _keys(s3_mock):
    return {obj["Key"] for obj in s3_mock.list_objects_v2(Bucket=_bucket()).get("Contents") or []}


def _after_min_age():
    """A time at which every object stored so far is older than the safety age."""
    return datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=MIN_AGE_DAYS, minutes=1)


def _add_file(filename, **flags):
    file = File()
    file.original_filename = "original.jpg"
    file.filename = filename
    for name, value in flags.items():
        setattr(file, name, value)
    db.session.add(file)
    db.session.commit()
    return file


@pytest.fixture
def sweep_config(monkeypatch):
    monkeypatch.setitem(current_app.config, "ORPHAN_SWEEP_ENABLED", True)
    monkeypatch.setitem(current_app.config, "ORPHAN_SWEEP_MIN_AGE_DAYS", MIN_AGE_DAYS)
    monkeypatch.setitem(current_app.config, "ORPHAN_SWEEP_MAX_PERCENT", 20)

    def apply(**values):
        for key, value in values.items():
            monkeypatch.setitem(current_app.config, key, value)

    return apply


@pytest.fixture
def referenced_objects(s3_mock):
    """Stored objects of the file rows in the test database, so that orphans are a small share of the bucket."""
    for (filename,) in db.session.query(File.filename).all():
        for key in storage_keys_for_deleted_file(filename):
            _put(s3_mock, key)
    return _keys(s3_mock)


def test_old_orphan_is_deleted_and_counted(s3_mock, sweep_config, referenced_objects, caplog):
    _put(s3_mock, "orphan.jpeg", b"12345")
    _put(s3_mock, "orphan_xs.jpeg", b"123")

    with caplog.at_level(logging.INFO, logger=orphan_sweep.__name__):
        result = sweep_orphan_storage_objects(now=_after_min_age())

    assert (result.deleted, result.deleted_bytes, result.skipped) == (2, 8, None)
    assert _keys(s3_mock) == referenced_objects
    assert "deleted 2 object(s), 8 byte(s)" in caplog.text


def test_recent_orphan_is_kept(s3_mock, sweep_config, referenced_objects):
    _put(s3_mock, "orphan.jpeg")

    result = sweep_orphan_storage_objects()

    assert (result.deleted, result.skipped) == (0, None)
    assert _exists(s3_mock, "orphan.jpeg")


def test_only_orphans_older_than_the_age_are_deleted(s3_mock, sweep_config, referenced_objects):
    _put(s3_mock, "old-orphan.jpeg")
    stored = s3_mock.head_object(Bucket=_bucket(), Key="old-orphan.jpeg")["LastModified"]
    # Listings report whole seconds.
    time.sleep(2.1)
    _put(s3_mock, "new-orphan.jpeg")

    result = sweep_orphan_storage_objects(now=stored + datetime.timedelta(days=MIN_AGE_DAYS, seconds=1))

    assert result.deleted == 1
    assert not _exists(s3_mock, "old-orphan.jpeg")
    assert _exists(s3_mock, "new-orphan.jpeg")
    assert referenced_objects <= _keys(s3_mock)


def test_every_size_of_a_referenced_file_is_kept(s3_mock, sweep_config, referenced_objects):
    # The row's flags say there are no thumbnails. The objects are kept all the same.
    image = _add_file("image.jpeg", thumbnail_xs=True, thumbnail_s=False, thumbnail_m=None)
    video = _add_file("video.mp4")
    kept = storage_keys_for_deleted_file(image.filename) | {video.filename}
    for key in kept:
        _put(s3_mock, key)
    _put(s3_mock, "orphan.jpeg")

    result = sweep_orphan_storage_objects(now=_after_min_age())

    assert result.deleted == 1
    assert _keys(s3_mock) == referenced_objects | kept


def test_share_guard_refuses_to_delete(s3_mock, sweep_config, referenced_objects, caplog):
    # More than 20% of the bucket: this is not what a few interrupted uploads look like.
    orphans = {f"foreign-{index}.bin" for index in range(len(referenced_objects))}
    for key in orphans:
        _put(s3_mock, key)

    with caplog.at_level(logging.ERROR, logger=orphan_sweep.__name__):
        result = sweep_orphan_storage_objects(now=_after_min_age())

    assert (result.deleted, result.skipped) == (0, SKIPPED_TOO_MANY_ORPHANS)
    assert _keys(s3_mock) == referenced_objects | orphans
    assert "ORPHAN_SWEEP_MAX_PERCENT" in caplog.text

    sweep_config(ORPHAN_SWEEP_MAX_PERCENT=50)
    assert sweep_orphan_storage_objects(now=_after_min_age()).deleted == len(orphans)
    assert _keys(s3_mock) == referenced_objects


def test_share_guard_counts_only_objects_past_the_age(s3_mock, sweep_config, referenced_objects):
    # Many uploads in progress do not block the deletion of one old orphan.
    _put(s3_mock, "old-orphan.jpeg")
    stored = s3_mock.head_object(Bucket=_bucket(), Key="old-orphan.jpeg")["LastModified"]
    time.sleep(2.1)
    recent = {f"recent-{index}.jpeg" for index in range(len(referenced_objects))}
    for key in recent:
        _put(s3_mock, key)

    result = sweep_orphan_storage_objects(now=stored + datetime.timedelta(days=MIN_AGE_DAYS, seconds=1))

    assert result.deleted == 1
    assert recent <= _keys(s3_mock)


def test_empty_files_table_deletes_nothing(s3_mock, sweep_config, monkeypatch, caplog):
    # A fresh or wrong database, even with the share guard wide open.
    sweep_config(ORPHAN_SWEEP_MAX_PERCENT=100)
    monkeypatch.setattr(orphan_sweep, "protected_storage_keys", lambda: set())
    _put(s3_mock, "someone-elses.jpeg")

    with caplog.at_level(logging.ERROR, logger=orphan_sweep.__name__):
        result = sweep_orphan_storage_objects(now=_after_min_age())

    assert (result.deleted, result.skipped) == (0, SKIPPED_NO_FILE_ROWS)
    assert _exists(s3_mock, "someone-elses.jpeg")
    assert "files table is empty" in caplog.text


def test_failing_to_read_the_files_table_deletes_nothing(s3_mock, sweep_config, monkeypatch):
    def fail():
        raise RuntimeError("database is gone")

    monkeypatch.setattr(orphan_sweep, "protected_storage_keys", fail)
    _put(s3_mock, "orphan.jpeg")

    with pytest.raises(RuntimeError):
        sweep_orphan_storage_objects(now=_after_min_age())
    assert _exists(s3_mock, "orphan.jpeg")


def test_failing_to_list_the_bucket_deletes_nothing(s3_mock, sweep_config, referenced_objects):
    _put(s3_mock, "orphan.jpeg")
    bucket = _bucket()
    sweep_config(S3_BUCKET="no-such-bucket")

    with pytest.raises(ClientError):
        sweep_orphan_storage_objects(now=_after_min_age())

    sweep_config(S3_BUCKET=bucket)
    assert _exists(s3_mock, "orphan.jpeg")


def test_switch_off_deletes_nothing(s3_mock, sweep_config, referenced_objects):
    sweep_config(ORPHAN_SWEEP_ENABLED=False)
    _put(s3_mock, "orphan.jpeg")

    result = sweep_orphan_storage_objects(now=_after_min_age())

    assert (result.deleted, result.skipped) == (0, SKIPPED_DISABLED)
    assert _exists(s3_mock, "orphan.jpeg")


def test_job_does_not_run_while_switched_off(sweep_config, monkeypatch):
    calls = []
    monkeypatch.setattr(orphan_sweep, "sweep_orphan_storage_objects", lambda: calls.append(1))

    sweep_config(ORPHAN_SWEEP_ENABLED=False)
    delete_orphan_storage_objects._run_with_lock(current_app._get_current_object())
    assert calls == []

    sweep_config(ORPHAN_SWEEP_ENABLED=True)
    delete_orphan_storage_objects._run_with_lock(current_app._get_current_object())
    assert calls == [1]


def test_no_bucket_deletes_nothing(sweep_config):
    sweep_config(S3_BUCKET=None)
    assert sweep_orphan_storage_objects().skipped == SKIPPED_NO_BUCKET


def test_job_is_registered():
    from apscheduler.schedulers.background import BackgroundScheduler

    from scheduler_jobs import register_jobs

    scheduler = BackgroundScheduler(timezone="UTC")
    assert delete_orphan_storage_objects.DAILY_JOB_ID in register_jobs(current_app._get_current_object(), scheduler)


def test_sweep_defaults():
    config = current_app.config
    assert config["ORPHAN_SWEEP_ENABLED"] is True
    assert config["ORPHAN_SWEEP_MIN_AGE_DAYS"] == 7
    assert config["ORPHAN_SWEEP_MAX_PERCENT"] == 20


def _valid_config(**overrides):
    """The test app's config, with the settings other tests may clear filled in."""
    config = dict(current_app.config)
    config.update(
        SUPERADMIN_EMAIL="superadmin@localcrag.invalid.org",
        SUPERADMIN_FIRSTNAME="Super",
        SUPERADMIN_LASTNAME="Admin",
    )
    config.update(overrides)
    return config


def test_sweep_settings_from_the_environment(monkeypatch):
    target = Flask("config-test")
    monkeypatch.setenv("ORPHAN_SWEEP_ENABLED", "false")
    monkeypatch.setenv("ORPHAN_SWEEP_MIN_AGE_DAYS", "14")
    monkeypatch.setenv("ORPHAN_SWEEP_MAX_PERCENT", "5")
    overwrite_config_by_env_vars(target)
    config = _valid_config(**{key: target.config[key] for key in target.config if key.startswith("ORPHAN_SWEEP_")})
    validate_config(config)
    assert config["ORPHAN_SWEEP_ENABLED"] is False
    assert config["ORPHAN_SWEEP_MIN_AGE_DAYS"] == 14
    assert config["ORPHAN_SWEEP_MAX_PERCENT"] == 5


def test_sweep_switch_typo_stops_startup(monkeypatch):
    monkeypatch.setenv("ORPHAN_SWEEP_ENABLED", "flase")
    with pytest.raises(Exception, match="ORPHAN_SWEEP_ENABLED must be one of true, false"):
        overwrite_config_by_env_vars(Flask("config-test"))


@pytest.mark.parametrize(
    "key, raw",
    [
        ("ORPHAN_SWEEP_ENABLED", "false"),
        ("ORPHAN_SWEEP_MIN_AGE_DAYS", "0"),
        ("ORPHAN_SWEEP_MIN_AGE_DAYS", "soon"),
        ("ORPHAN_SWEEP_MAX_PERCENT", "101"),
        ("ORPHAN_SWEEP_MAX_PERCENT", "-1"),
    ],
)
def test_invalid_sweep_settings_are_rejected(key, raw):
    with pytest.raises(Exception, match=key):
        validate_config(_valid_config(**{key: raw}))
