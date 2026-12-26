import os

import pytest
from flask import current_app
from werkzeug.datastructures import FileStorage

from config.validate_config import validate_config
from extensions import db
from models.user import User
from util.rate_limit import reset_mail_rate_limits
from util.upload_quota import pending_upload_bytes

MEMBER_EMAIL = "member@localcrag.invalid.org"


def _image(name="test_image_271_186.jpeg"):
    return FileStorage(
        stream=open(os.path.join("../tests/assets/test_image_271_186.jpeg"), "rb"),
        filename=name,
        content_type="image/jpeg",
    )


def _upload(client, token, count=1):
    return client.post(
        "/api/upload",
        token=token,
        data={"upload": [_image(f"image-{index}.jpeg") for index in range(count)]},
        content_type="multipart/form-data",
    )


@pytest.fixture
def upload_limits(monkeypatch):
    def apply(**values):
        for key, value in values.items():
            monkeypatch.setitem(current_app.config, key, value)

    return apply


def test_too_many_files_in_one_request_is_refused(client, member_token, s3_mock, upload_limits):
    upload_limits(UPLOAD_MAX_FILES_PER_REQUEST=2)
    refused = _upload(client, member_token, count=3)
    assert refused.status_code == 400
    assert refused.json["message"] == "TOO_MANY_FILES_IN_UPLOAD"
    assert _upload(client, member_token, count=2).status_code == 201


@pytest.mark.parametrize("token_fixture", ["moderator_token", "admin_token", "superadmin_token"])
def test_staff_may_send_any_number_of_files(client, s3_mock, upload_limits, request, token_fixture):
    upload_limits(UPLOAD_MAX_FILES_PER_REQUEST=1)
    rv = _upload(client, request.getfixturevalue(token_fixture), count=3)
    assert rv.status_code == 201
    assert len(rv.json) == 3


def test_unused_uploads_are_capped_per_user(client, member_token, user_token, s3_mock, upload_limits):
    member = User.find_by_email(MEMBER_EMAIL)
    first = _upload(client, member_token)
    assert first.status_code == 201
    one_file = first.json[0]["fileSize"]
    used = pending_upload_bytes(member.id)
    assert used >= one_file

    # Room for exactly one more file.
    upload_limits(UPLOAD_PENDING_BYTES_LIMIT=used + one_file)
    assert _upload(client, member_token).status_code == 201
    refused = _upload(client, member_token)
    assert refused.status_code == 400
    assert refused.json["message"] == "UPLOAD_QUOTA_EXCEEDED"

    # Two files that would pass the limit together are refused as a whole.
    upload_limits(UPLOAD_PENDING_BYTES_LIMIT=pending_upload_bytes(member.id) + one_file)
    refused = _upload(client, member_token, count=2)
    assert refused.status_code == 400
    assert refused.json["message"] == "UPLOAD_QUOTA_EXCEEDED"

    # The limit is per user.
    upload_limits(
        UPLOAD_PENDING_BYTES_LIMIT=pending_upload_bytes(User.find_by_email("user@localcrag.invalid.org").id) + one_file
    )
    assert _upload(client, user_token).status_code == 201


def test_files_in_use_do_not_count_towards_the_cap(client, member_token, s3_mock, upload_limits):
    member = User.find_by_email(MEMBER_EMAIL)
    uploaded = _upload(client, member_token)
    assert uploaded.status_code == 201
    before = pending_upload_bytes(member.id)

    member.avatar_id = uploaded.json[0]["id"]
    db.session.commit()

    assert pending_upload_bytes(member.id) == before - uploaded.json[0]["fileSize"]


@pytest.mark.parametrize("token_fixture", ["moderator_token", "admin_token"])
def test_staff_have_no_upload_cap(client, s3_mock, upload_limits, request, token_fixture):
    upload_limits(UPLOAD_PENDING_BYTES_LIMIT=1)
    token = request.getfixturevalue(token_fixture)
    assert _upload(client, token).status_code == 201
    assert _upload(client, token).status_code == 201


def test_transform_counts_towards_the_cap(client, member_token, s3_mock, upload_limits):
    member = User.find_by_email(MEMBER_EMAIL)
    uploaded = _upload(client, member_token)
    assert uploaded.status_code == 201
    upload_limits(UPLOAD_PENDING_BYTES_LIMIT=pending_upload_bytes(member.id))
    refused = client.post(
        f"/api/files/{uploaded.json[0]['id']}/transform",
        token=member_token,
        json={"rotation": 90, "crop": None},
    )
    assert refused.status_code == 400
    assert refused.json["message"] == "UPLOAD_QUOTA_EXCEEDED"


def test_uploads_are_rate_limited_per_account(
    client, member_token, user_token, moderator_token, s3_mock, upload_limits
):
    upload_limits(RATE_LIMIT_ENABLED=True, UPLOAD_RATE_LIMIT_PER_HOUR=2)
    try:
        assert _upload(client, member_token).status_code == 201
        assert _upload(client, member_token).status_code == 201
        refused = _upload(client, member_token)
        assert refused.status_code == 429
        assert refused.json["message"] == "UPLOAD_RATE_LIMITED"
        # Other accounts keep their own count.
        assert _upload(client, user_token).status_code == 201
        # Moderators are not limited.
        for _ in range(4):
            assert _upload(client, moderator_token).status_code == 201
    finally:
        reset_mail_rate_limits()


def test_zero_turns_the_limits_off(client, member_token, s3_mock, upload_limits):
    upload_limits(UPLOAD_PENDING_BYTES_LIMIT=0, UPLOAD_MAX_FILES_PER_REQUEST=0)
    assert _upload(client, member_token, count=3).status_code == 201


def _valid_config():
    """The test app's config, with the settings other tests may clear filled in."""
    config = dict(current_app.config)
    config.update(
        SUPERADMIN_EMAIL="superadmin@localcrag.invalid.org",
        SUPERADMIN_FIRSTNAME="Super",
        SUPERADMIN_LASTNAME="Admin",
    )
    return config


@pytest.mark.parametrize(
    "raw, expected",
    [("4Gi", 4 * 1024**3), ("500MB", 500 * 1000**2), ("1048576", 1048576), (2048, 2048), ("0", 0), ("", 0)],
)
def test_pending_bytes_limit_is_parsed(raw, expected):
    config = _valid_config()
    config["UPLOAD_PENDING_BYTES_LIMIT"] = raw
    validate_config(config)
    assert config["UPLOAD_PENDING_BYTES_LIMIT"] == expected


@pytest.mark.parametrize(
    "key, raw",
    [
        ("UPLOAD_PENDING_BYTES_LIMIT", "lots"),
        ("UPLOAD_RATE_LIMIT_PER_HOUR", "-1"),
        ("UPLOAD_MAX_FILES_PER_REQUEST", "many"),
    ],
)
def test_invalid_upload_limits_are_rejected(key, raw):
    config = _valid_config()
    config[key] = raw
    with pytest.raises(Exception, match=key):
        validate_config(config)


def test_upload_limit_defaults():
    config = current_app.config
    assert config["UPLOAD_PENDING_BYTES_LIMIT"] == 4 * 1024**3
    assert config["UPLOAD_RATE_LIMIT_PER_HOUR"] == 60
    assert config["UPLOAD_MAX_FILES_PER_REQUEST"] == 20


class _WatchedBody:
    """Empty request body that records whether the server read from it."""

    was_read = False

    def read(self, *_args):
        self.was_read = True
        return b""

    readline = read


def _enable_video_uploads():
    from models.instance_settings import InstanceSettings

    InstanceSettings.return_it().video_uploads_enabled = True
    db.session.commit()


def _upload_declaring(client, token, content_length):
    """Posts an upload that declares `content_length`. Returns the response and the watched body."""
    body = _WatchedBody()
    rv = client.post(
        "/api/upload",
        token=token,
        content_type="multipart/form-data; boundary=x",
        environ_overrides={"CONTENT_LENGTH": str(content_length), "wsgi.input": body},
    )
    return rv, body


def test_upload_request_limit_fits_only_images_while_videos_are_off(client, member_token, upload_limits):
    from util.upload_quota import MULTIPART_WRAPPER_BYTES, upload_request_byte_limit

    upload_limits(UPLOAD_MAX_FILES_PER_REQUEST=3, MAX_IMAGE_SIZE=2, MAX_FILE_SIZE=100)
    upload_limits(MAX_UPLOAD_REQUEST_LENGTH=101 * 1024 * 1024)
    member = User.find_by_email(MEMBER_EMAIL)
    image_limit = 3 * 2 * 1024 * 1024 + MULTIPART_WRAPPER_BYTES

    assert upload_request_byte_limit(member) == image_limit
    # The general limit still applies when it is the smaller one.
    upload_limits(MAX_UPLOAD_REQUEST_LENGTH=1024)
    assert upload_request_byte_limit(member) == 1024


def test_upload_request_limit_fits_a_video_while_videos_are_on(client, member_token, upload_limits):
    from util.upload_quota import upload_request_byte_limit

    upload_limits(UPLOAD_MAX_FILES_PER_REQUEST=3, MAX_IMAGE_SIZE=2, MAX_UPLOAD_REQUEST_LENGTH=101 * 1024 * 1024)
    _enable_video_uploads()
    assert upload_request_byte_limit(User.find_by_email(MEMBER_EMAIL)) == 101 * 1024 * 1024


def test_upload_request_limit_is_general_for_staff_and_without_file_limit(client, moderator_token, upload_limits):
    from util.upload_quota import upload_request_byte_limit

    upload_limits(UPLOAD_MAX_FILES_PER_REQUEST=3, MAX_IMAGE_SIZE=2, MAX_UPLOAD_REQUEST_LENGTH=101 * 1024 * 1024)
    moderator = User.query.filter_by(moderator=True).first()
    assert upload_request_byte_limit(moderator) == 101 * 1024 * 1024

    upload_limits(UPLOAD_MAX_FILES_PER_REQUEST=0)
    assert upload_request_byte_limit(User.find_by_email(MEMBER_EMAIL)) == 101 * 1024 * 1024


def test_oversized_upload_is_refused_unread_while_videos_are_off(client, member_token, upload_limits):
    from util.upload_quota import MULTIPART_WRAPPER_BYTES

    upload_limits(UPLOAD_MAX_FILES_PER_REQUEST=1, MAX_IMAGE_SIZE=1, MAX_UPLOAD_REQUEST_LENGTH=101 * 1024 * 1024)
    image_limit = 1024 * 1024 + MULTIPART_WRAPPER_BYTES

    rv, body = _upload_declaring(client, member_token, image_limit + 1)
    assert rv.status_code == 400
    assert rv.json["message"] == "FILESIZE_LIMIT_EXCEEDED"
    assert rv.json["extras"] == 1024 * 1024
    assert not body.was_read

    _, body = _upload_declaring(client, member_token, image_limit)
    assert body.was_read


def test_upload_of_video_size_is_read_while_videos_are_on(client, member_token, upload_limits):
    from util.upload_quota import MULTIPART_WRAPPER_BYTES

    upload_limits(UPLOAD_MAX_FILES_PER_REQUEST=1, MAX_IMAGE_SIZE=1, MAX_UPLOAD_REQUEST_LENGTH=101 * 1024 * 1024)
    _enable_video_uploads()

    _, body = _upload_declaring(client, member_token, 1024 * 1024 + MULTIPART_WRAPPER_BYTES + 1)
    assert body.was_read


def test_image_upload_still_works_under_the_image_request_limit(client, member_token, s3_mock, upload_limits):
    upload_limits(UPLOAD_MAX_FILES_PER_REQUEST=2, MAX_IMAGE_SIZE=1)
    assert _upload(client, member_token, count=2).status_code == 201
