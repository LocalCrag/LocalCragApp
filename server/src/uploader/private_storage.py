"""Objects that only the API may read.

Uploads are stored with the public-read ACL at the top level of the bucket and are
fetched by browsers straight from object storage. The files of secret spots are
moved under ``PRIVATE_PREFIX`` in the same bucket, without that ACL, and are
served by ``GET /api/files/private/<name>`` to users who may see secret spots.

Whether anonymous clients can read the prefix depends on the storage backend:
- AWS S3, DigitalOcean Spaces and others that enforce object ACLs: private once
  the object has no public-read ACL.
- SeaweedFS: the ``anonymous`` identity must not have a read action that covers
  the prefix (see docker-compose.yml and the Helm chart).
- Backends that publish the bucket by policy (MinIO): the policy must exclude it.

``private_prefix_is_protected`` checks this with a real anonymous request, so
nothing is moved on a backend where the move would not protect anything.
"""

import logging

import boto3
import botocore
from botocore import UNSIGNED
from botocore.exceptions import BotoCoreError, ClientError
from flask import current_app

from uploader.do_s3 import get_s3_client
from uploader.file_storage import PRIVATE_PREFIX, file_variant_keys

logger = logging.getLogger(__name__)

_PROBE_KEY = PRIVATE_PREFIX + "access-probe"
_MISSING_CODES = {"NoSuchKey", "404", "NotFound"}


def is_missing_object_error(error: ClientError) -> bool:
    return error.response.get("Error", {}).get("Code") in _MISSING_CODES


def _anonymous_client():
    return boto3.session.Session().client(
        "s3",
        endpoint_url=current_app.config["S3_ENDPOINT"],
        region_name=current_app.config["S3_REGION"],
        config=botocore.config.Config(
            signature_version=UNSIGNED,
            s3={"addressing_style": current_app.config["S3_ADDRESSING"]},
        ),
    )


def private_prefix_is_protected() -> bool:
    """True when an anonymous client is refused an object under the private prefix.

    Any other outcome counts as unprotected: a successful read, and also an error
    that says nothing about access, such as storage that cannot be reached.
    """
    bucket = current_app.config["S3_BUCKET"]
    try:
        get_s3_client().put_object(Bucket=bucket, Key=_PROBE_KEY, Body=b"probe", ContentType="text/plain")
        _anonymous_client().get_object(Bucket=bucket, Key=_PROBE_KEY)
    except ClientError as error:
        status = error.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
        if status in (401, 403):
            return True
        logger.debug("Could not check anonymous access to the private storage prefix: %s", error)
        return False
    except BotoCoreError as error:
        logger.debug("Could not check anonymous access to the private storage prefix: %s", error)
        return False
    return False


def move_file_objects(filename: str, to_private: bool) -> None:
    """Move the original and its thumbnails under the private prefix, or back out of it.

    Every variant is copied before any source is deleted, so a failure leaves the
    file readable where it was. A source that is missing is skipped: the file has
    no thumbnail of that size, or an interrupted run already moved it.
    """
    bucket = current_app.config["S3_BUCKET"]
    client = get_s3_client()
    copied = []
    for key in file_variant_keys(filename):
        source, target = (key, PRIVATE_PREFIX + key) if to_private else (PRIVATE_PREFIX + key, key)
        params = {"Bucket": bucket, "Key": target, "CopySource": {"Bucket": bucket, "Key": source}}
        if not to_private:
            params["ACL"] = "public-read"
        try:
            client.copy_object(**params)
        except ClientError as error:
            if is_missing_object_error(error):
                continue
            raise
        copied.append(source)
    if not copied:
        return
    response = client.delete_objects(
        Bucket=bucket,
        Delete={"Objects": [{"Key": key} for key in copied], "Quiet": True},
    )
    errors = response.get("Errors") or []
    if errors:
        failed = ", ".join(f"{error.get('Key')} ({error.get('Code')})" for error in errors)
        raise RuntimeError(f"Failed to delete moved storage objects: {failed}")


def open_private_object(key: str, byte_range: str | None = None, if_none_match: str | None = None) -> dict:
    """GetObject for a key under the private prefix. `key` is given without the prefix."""
    params = {"Bucket": current_app.config["S3_BUCKET"], "Key": PRIVATE_PREFIX + key}
    if byte_range:
        params["Range"] = byte_range
    if if_none_match:
        params["IfNoneMatch"] = if_none_match
    return get_s3_client().get_object(**params)
