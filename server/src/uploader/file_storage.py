"""Object-storage keys for a File row, and deletion of those objects.

Image uploads store the original plus size variants. Variant keys follow the
client URL rule: the extension is replaced with ``_<size>.<ext>`` (for example
``abc.jpeg`` -> ``abc_xs.jpeg``).
"""

import logging
from collections.abc import Iterable, Mapping

from flask import current_app

from uploader.do_s3 import get_s3_client

logger = logging.getLogger(__name__)

THUMBNAIL_SIZES = ("xs", "s", "m", "l", "xl")
# Files of secret spots are kept under this key prefix, which anonymous clients cannot
# read (see uploader/private_storage.py). The prefix is not part of `File.filename`.
PRIVATE_PREFIX = "private/"
_DELETE_BATCH_SIZE = 1000


def thumbnail_storage_key(filename: str, size: str) -> str:
    stem, dot, extension = filename.rpartition(".")
    if not dot:
        return f"{filename}_{size}"
    return f"{stem}_{size}.{extension}"


def referenced_storage_keys(rows: Iterable[Mapping | object]) -> set[str]:
    """Keys that must stay because a files row still points at them."""
    keys: set[str] = set()
    for row in rows:
        filename = _row_value(row, "filename")
        if not filename:
            continue
        keys.add(filename)
        for size in THUMBNAIL_SIZES:
            if _row_value(row, f"thumbnail_{size}"):
                keys.add(thumbnail_storage_key(filename, size))
    return keys


def file_variant_keys(filename: str) -> list[str]:
    """Original key and every thumbnail variant, without the private prefix."""
    return [filename, *(thumbnail_storage_key(filename, size) for size in THUMBNAIL_SIZES)]


def storage_keys_for_deleted_file(filename: str | None) -> set[str]:
    """Original key plus every thumbnail variant for a removed files row.

    Missing variants are ignored by object storage. Deleting all sizes covers
    rows whose thumbnail flags do not match what was actually uploaded. The keys
    under the private prefix are included, so it does not matter where the
    objects of the file are at the moment.
    """
    if not filename:
        return set()
    keys = set(file_variant_keys(filename))
    keys.update(PRIVATE_PREFIX + key for key in file_variant_keys(filename))
    return keys


def delete_storage_keys(keys: Iterable[str]) -> int:
    """Delete the given keys from the configured bucket. Missing keys are fine."""
    unique_keys = list(dict.fromkeys(key for key in keys if key))
    if not unique_keys:
        return 0

    bucket = current_app.config.get("S3_BUCKET")
    if not bucket:
        raise RuntimeError("S3_BUCKET is not configured.")

    client = get_s3_client()
    for start in range(0, len(unique_keys), _DELETE_BATCH_SIZE):
        end = start + _DELETE_BATCH_SIZE
        chunk = unique_keys[start:end]
        response = client.delete_objects(
            Bucket=bucket,
            Delete={"Objects": [{"Key": key} for key in chunk], "Quiet": True},
        )
        errors = response.get("Errors") or []
        if errors:
            failed = ", ".join(f"{error.get('Key')} ({error.get('Code')})" for error in errors)
            raise RuntimeError(f"Failed to delete storage objects: {failed}")
    return len(unique_keys)


def discard_storage_keys(keys: Iterable[str]) -> None:
    """Remove objects written by a request that then failed.

    No files row will point at them, so the quota, the capacity check and the cleanup
    job would never see them. A failed delete is logged and does not replace the
    error the request is already answering with.
    """
    try:
        delete_storage_keys(keys)
    except Exception:
        logger.exception("Could not remove the objects of a failed upload.")


def discard_stored_files(files: Iterable[object]) -> None:
    """Remove the stored objects of File objects that will not be saved."""
    keys: set[str] = set()
    for file in files:
        keys.update(storage_keys_for_deleted_file(getattr(file, "filename", None)))
    discard_storage_keys(keys)


def object_storage_configured() -> bool:
    """True when this process can reach a bucket.

    Migration configs used in CI set a bucket name and dummy credentials, but
    leave the endpoint empty. Listing that bucket would call AWS with those
    credentials and fail the migration.
    """
    return bool(current_app.config.get("S3_BUCKET") and current_app.config.get("S3_ENDPOINT"))


def delete_unreferenced_storage_objects(referenced_keys: set[str]) -> int:
    """Delete bucket objects that no files row still references."""
    bucket = current_app.config.get("S3_BUCKET")
    if not bucket:
        logger.warning("Skipping orphan storage cleanup because S3_BUCKET is not configured.")
        return 0

    client = get_s3_client()
    orphans: list[str] = []
    paginator = client.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=bucket):
        for obj in page.get("Contents") or []:
            key = obj["Key"]
            if key not in referenced_keys:
                orphans.append(key)

    deleted = delete_storage_keys(orphans)
    logger.info("Deleted %s orphan storage object(s).", deleted)
    return deleted


def _row_value(row, name: str):
    if isinstance(row, Mapping):
        return row.get(name)
    return getattr(row, name)


def object_sizes_in_bucket() -> dict[str, int]:
    """Key to byte size for every object currently in the configured bucket."""
    bucket = current_app.config["S3_BUCKET"]
    client = get_s3_client()
    sizes: dict[str, int] = {}
    paginator = client.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=bucket):
        for obj in page.get("Contents") or []:
            sizes[obj["Key"]] = int(obj["Size"])
    return sizes


def stored_bytes_for_file(sizes: Mapping[str, int], filename: str | None, thumbnail_flags: Mapping) -> int:
    """Original object plus the thumbnail variants this row says it has."""
    if not filename:
        return 0
    total = int(sizes.get(filename, 0))
    for size in THUMBNAIL_SIZES:
        if thumbnail_flags.get(f"thumbnail_{size}"):
            total += int(sizes.get(thumbnail_storage_key(filename, size), 0))
    return total
