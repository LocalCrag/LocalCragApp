"""Decide which files are private, and move their stored objects accordingly.

A file is private when at least one secret topo entity uses it and nothing public
does. `File.private` records where the objects are right now. The scheduled job
(scheduler_jobs/file_privacy.py) calls `sync_file_privacy`, which compares both
and moves what differs. That covers new uploads, an entity that becomes secret or
public later, and the files that existed before this was introduced.
"""

from __future__ import annotations

import logging
import time

from flask import current_app
from sqlalchemy import text

from extensions import db
from uploader.file_storage import object_storage_configured
from uploader.private_storage import move_file_objects, private_prefix_is_protected
from util.file_links import file_reference_tables

logger = logging.getLogger(__name__)

_UNPROTECTED_LOG_INTERVAL_SECONDS = 3600
_last_unprotected_log = 0.0

_SECRET_IDS = "SELECT entity_id FROM secret_topo_entities"

# For every foreign key to files.id: the SQL condition under which the referencing row
# `r` belongs to a secret spot, or None when the reference is always public.
# A file stays public as soon as one public reference exists.
# Every new foreign key to files.id has to be listed here. The discovery test in
# tests/test_file_privacy.py fails until it is decided.
FILE_REFERENCE_SECRECY: dict[tuple[str, str], str | None] = {
    ("crags", "portrait_image_id"): f"r.id IN ({_SECRET_IDS})",
    ("sectors", "portrait_image_id"): f"r.id IN ({_SECRET_IDS})",
    ("areas", "portrait_image_id"): f"r.id IN ({_SECRET_IDS})",
    ("topo_images", "file_id"): f"r.area_id IN ({_SECRET_IDS})",
    # Same rule as SecretService.secret_gallery_image_ids_subquery.
    ("gallery_images", "file_id"): (
        "r.id IN (SELECT git.gallery_image_id FROM gallery_image_tags git "
        "JOIN tags t ON t.id = git.tag_id "
        "JOIN secret_topo_entities s ON s.entity_id = t.object_id)"
    ),
    # Uploaded videos stay public: their URL is stored on the video row, and the
    # API route is not meant for streaming large files.
    ("videos", "file_id"): None,
    ("regions", "image_id"): None,
    ("users", "avatar_id"): None,
    ("instance_settings", "logo_image_id"): None,
    ("instance_settings", "dark_logo_image_id"): None,
    ("instance_settings", "favicon_image_id"): None,
    ("instance_settings", "bg_image_id"): None,
}


def _desired_private_sql() -> str:
    """Ids of the files that should be private."""
    secret_refs = []
    # A file embedded in rich text keeps its storage URL in the stored HTML, so it has to stay public.
    public_refs = ["SELECT file_id FROM file_links"]
    for table, column in file_reference_tables():
        condition = FILE_REFERENCE_SECRECY.get((table, column))
        base = f"SELECT r.{column} AS file_id FROM {table} r WHERE r.{column} IS NOT NULL"
        if condition is None:
            public_refs.append(base)
            continue
        secret_refs.append(f"{base} AND {condition}")
        public_refs.append(f"{base} AND NOT ({condition})")
    if not secret_refs:
        return "SELECT NULL::uuid AS file_id WHERE FALSE"
    return f"({' UNION '.join(secret_refs)}) EXCEPT ({' UNION '.join(public_refs)})"


def private_files_enabled() -> bool:
    return bool(current_app.config.get("S3_PRIVATE_SECRET_FILES")) and object_storage_configured()


def pending_file_ids() -> tuple[list, list]:
    """File ids to make private and file ids to make public again."""
    if private_files_enabled():
        desired = _desired_private_sql()
    else:
        # Turned off: everything that was moved goes back.
        desired = "SELECT NULL::uuid AS file_id WHERE FALSE"
    rows = db.session.execute(text(f"""
            WITH desired AS ({desired})
            SELECT files.id, files.private
            FROM files
            WHERE files.private <> (files.id IN (SELECT file_id FROM desired))
            ORDER BY files.time_created
            """)).all()
    to_private = [row.id for row in rows if not row.private]
    to_public = [row.id for row in rows if row.private]
    return to_private, to_public


def sync_file_privacy() -> tuple[int, int]:
    """Move files whose stored location does not match what they should be.

    Returns how many files became private and how many became public.
    """
    if not object_storage_configured():
        return 0, 0
    to_private, to_public = pending_file_ids()
    if to_private and not private_prefix_is_protected():
        _log_unprotected(len(to_private))
        to_private = []
    made_private = sum(_move(file_id, True) for file_id in to_private)
    made_public = sum(_move(file_id, False) for file_id in to_public)
    if made_private or made_public:
        logger.info("File privacy sync: %s made private, %s made public.", made_private, made_public)
    return made_private, made_public


def _log_unprotected(count: int) -> None:
    """The job runs every minute in every worker, so this is logged once an hour per process."""
    global _last_unprotected_log
    now = time.monotonic()
    if _last_unprotected_log and now - _last_unprotected_log < _UNPROTECTED_LOG_INTERVAL_SECONDS:
        return
    _last_unprotected_log = now
    logger.error(
        "%s file(s) of secret spots stay publicly readable: the storage does not refuse anonymous "
        "clients under the 'private/' prefix of the bucket, or that could not be checked. "
        "See docs/secret-spot-files.md.",
        count,
    )


def _move(file_id, to_private: bool) -> bool:
    """Move one file in its own transaction. The row lock keeps two workers off the same file."""
    try:
        row = db.session.execute(
            text("SELECT filename, private FROM files WHERE id = :id FOR UPDATE SKIP LOCKED"),
            {"id": file_id},
        ).first()
        if row is None or row.private == to_private:
            # Locked by another worker, deleted, or already moved. The commit releases the row lock.
            db.session.commit()
            return False
        move_file_objects(row.filename, to_private)
        db.session.execute(
            text("UPDATE files SET private = :private WHERE id = :id"),
            {"private": to_private, "id": file_id},
        )
        db.session.commit()
        return True
    except Exception:
        db.session.rollback()
        logger.exception("Could not move the stored objects of file %s.", file_id)
        return False
