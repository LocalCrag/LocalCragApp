"""
Correct the content type of images that were stored as ``<uuid>.mpo``.

Multi-picture JPEGs used to be stored under the extension ``.mpo`` with the content type
``application/octet-stream``, the original and every thumbnail. The stored bytes are plain JPEGs. This
script stores each of these objects again under the same key with ``image/jpeg``.

The keys are not renamed: the filename is part of URLs that are saved in editor texts and known to
clients, and a rename cannot be done in one step for the bucket and the database. No database row is
changed. Objects that are not JPEGs, and objects that already have the right type, are left alone, so
the script can be run again at any time.

Without ``--apply`` it only reports what it would do::

  cd server/src
  PYTHONPATH=. LOCALCRAG_CONFIG=config/<config>.cfg python3 util/scripts/fix_mpo_content_type.py
  PYTHONPATH=. LOCALCRAG_CONFIG=config/<config>.cfg python3 util/scripts/fix_mpo_content_type.py --apply
"""

import argparse
import logging

from botocore.exceptions import ClientError
from flask import current_app
from sqlalchemy import func

from extensions import db
from models.file import File
from uploader.do_s3 import get_s3_client, upload_file
from uploader.file_storage import referenced_storage_keys

logger = logging.getLogger(__name__)

JPEG_CONTENT_TYPE = "image/jpeg"
_JPEG_SIGNATURE = b"\xff\xd8\xff"
_MISSING_CODES = ("404", "NoSuchKey", "NotFound")


def mpo_storage_keys() -> list[str]:
    """The keys of every files row stored as ``.mpo``: the original and the thumbnails the row has."""
    rows = (
        db.session.query(
            File.filename,
            File.thumbnail_xs,
            File.thumbnail_s,
            File.thumbnail_m,
            File.thumbnail_l,
            File.thumbnail_xl,
        )
        .filter(func.lower(File.filename).like("%.mpo"))
        .all()
    )
    return sorted(referenced_storage_keys([row._asdict() for row in rows]))


def fix_mpo_content_types(apply: bool = False) -> dict[str, list[str]]:
    """
    Store the ``.mpo`` objects again with the JPEG content type. Needs an app context.

    Returns the keys by outcome: ``fixed`` (``to_fix`` in a dry run), ``already_correct``, ``missing``
    and ``not_jpeg``.
    """
    bucket = current_app.config["S3_BUCKET"]
    client = get_s3_client()
    result = {"to_fix": [], "fixed": [], "already_correct": [], "missing": [], "not_jpeg": []}
    for key in mpo_storage_keys():
        try:
            stored = client.get_object(Bucket=bucket, Key=key)
        except ClientError as error:
            if error.response.get("Error", {}).get("Code") not in _MISSING_CODES:
                raise
            result["missing"].append(key)
            continue
        if stored.get("ContentType") == JPEG_CONTENT_TYPE:
            stored["Body"].close()
            result["already_correct"].append(key)
            continue
        body = stored["Body"].read()
        if not body.startswith(_JPEG_SIGNATURE):
            result["not_jpeg"].append(key)
            continue
        if not apply:
            result["to_fix"].append(key)
            continue
        # Same key, same bytes and the same call as an upload. The old object stays if this fails.
        upload_file(client, body, key, content_type=JPEG_CONTENT_TYPE)
        result["fixed"].append(key)
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Correct the content type of images stored as .mpo.")
    parser.add_argument("--apply", action="store_true", help="Change the objects. Without it nothing is changed.")
    args = parser.parse_args()

    from app import app
    from util.logging_config import configure_standalone_logging

    configure_standalone_logging(level="INFO")
    with app.app_context():
        result = fix_mpo_content_types(apply=args.apply)
    for outcome, keys in result.items():
        logger.info("%s: %s", outcome, len(keys))
        for key in keys:
            logger.info("  %s", key)
    if not args.apply:
        logger.info("Dry run. Nothing was changed. Run again with --apply to change the objects.")


if __name__ == "__main__":
    main()
