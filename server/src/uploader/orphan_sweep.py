"""Deletion of bucket objects that no files row references.

A failed upload request removes the objects it stored. Objects stay behind when the
process dies in the middle of a request, or when they were orphaned before that cleanup
existed. No files row counts them, so the upload quota and the capacity check miss them.

Deleting is permanent, so the sweep refuses to delete whenever the result looks like a
wrong database or a wrong bucket instead of a few leftovers. See `sweep_orphan_storage_objects`.
"""

from __future__ import annotations

import datetime
import logging
from dataclasses import dataclass

from flask import current_app
from sqlalchemy import text

from extensions import db
from uploader.do_s3 import get_s3_client
from uploader.file_storage import delete_storage_keys, storage_keys_for_deleted_file

logger = logging.getLogger(__name__)

SKIPPED_DISABLED = "disabled"
SKIPPED_NO_BUCKET = "no_bucket"
SKIPPED_NO_FILE_ROWS = "no_file_rows"
SKIPPED_TOO_MANY_ORPHANS = "too_many_orphans"


@dataclass(frozen=True)
class OrphanSweepResult:
    deleted: int = 0
    deleted_bytes: int = 0
    # Set when the sweep deleted nothing on purpose.
    skipped: str | None = None


def protected_storage_keys() -> set[str]:
    """Every key a files row may still be served from.

    The original and all thumbnail sizes are kept for each row, whatever its thumbnail
    flags say, so a row with wrong flags never loses an object. Uploads are the only code
    that writes to the bucket, and videos are stored as one object under `filename`.
    """
    keys: set[str] = set()
    for filename in db.session.execute(text("SELECT filename FROM files")).scalars():
        keys.update(storage_keys_for_deleted_file(filename))
    return keys


def sweep_orphan_storage_objects(now: datetime.datetime | None = None) -> OrphanSweepResult:
    """Delete objects that no files row references and that are older than the safety age.

    Nothing is deleted when:
    - the switch is off or no bucket is configured,
    - listing the bucket or reading the files table fails (the error propagates),
    - the files table is empty, which is what a fresh or wrong database looks like,
    - the orphans are more than ORPHAN_SWEEP_MAX_PERCENT of all objects in the bucket,
      which is what a wrong bucket, a shared bucket or a database restored to a much
      older state looks like.

    An object younger than ORPHAN_SWEEP_MIN_AGE_DAYS is always kept: an upload stores its
    objects first and commits its rows at the end of the request.
    """
    config = current_app.config
    if not config.get("ORPHAN_SWEEP_ENABLED", True):
        return OrphanSweepResult(skipped=SKIPPED_DISABLED)
    bucket = config.get("S3_BUCKET")
    if not bucket:
        logger.info("Orphan storage sweep skipped: S3_BUCKET is not configured.")
        return OrphanSweepResult(skipped=SKIPPED_NO_BUCKET)

    now = now or datetime.datetime.now(datetime.timezone.utc)
    cutoff = now - datetime.timedelta(days=int(config["ORPHAN_SWEEP_MIN_AGE_DAYS"]))
    max_percent = int(config["ORPHAN_SWEEP_MAX_PERCENT"])

    # A file uploaded while this runs is either in `protected` or younger than the cutoff.
    protected = protected_storage_keys()

    # An object without a modification time is treated as new.
    total_objects = 0
    orphans: dict[str, int] = {}
    paginator = get_s3_client().get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=bucket):
        for obj in page.get("Contents") or []:
            total_objects += 1
            last_modified = obj.get("LastModified")
            if obj["Key"] in protected or last_modified is None or _as_utc(last_modified) >= cutoff:
                continue
            orphans[obj["Key"]] = int(obj.get("Size") or 0)

    if not orphans:
        logger.info("Orphan storage sweep: nothing to delete (%s object(s) in the bucket).", total_objects)
        return OrphanSweepResult()

    if not protected:
        logger.error(
            "Orphan storage sweep refused to delete %s object(s): the files table is empty, so every object "
            "in bucket %s looks unreferenced. Check that the server uses the right database and bucket.",
            len(orphans),
            bucket,
        )
        return OrphanSweepResult(skipped=SKIPPED_NO_FILE_ROWS)

    if len(orphans) * 100 > max_percent * total_objects:
        logger.error(
            "Orphan storage sweep refused to delete %s of %s object(s) in bucket %s: that is more than "
            "ORPHAN_SWEEP_MAX_PERCENT (%s%%). This happens when the bucket holds data of another application, "
            "or when the database was restored to an older state. Check both before raising the limit.",
            len(orphans),
            total_objects,
            bucket,
            max_percent,
        )
        return OrphanSweepResult(skipped=SKIPPED_TOO_MANY_ORPHANS)

    deleted = delete_storage_keys(orphans)
    deleted_bytes = sum(orphans.values())
    logger.info("Orphan storage sweep deleted %s object(s), %s byte(s) in total.", deleted, deleted_bytes)
    return OrphanSweepResult(deleted=deleted, deleted_bytes=deleted_bytes)


def _as_utc(value: datetime.datetime) -> datetime.datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=datetime.timezone.utc)
    return value
