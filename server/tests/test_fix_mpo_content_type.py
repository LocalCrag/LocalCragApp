"""The one-off script that corrects the content type of images stored as ``.mpo``."""

from io import BytesIO

from flask import current_app
from PIL import Image

from extensions import db
from models.file import File
from uploader.do_s3 import upload_file
from util.scripts.fix_mpo_content_type import fix_mpo_content_types

OCTET_STREAM = "application/octet-stream"


def _jpeg_bytes(color="red") -> bytes:
    data = BytesIO()
    Image.new("RGB", (40, 30), color).save(data, format="JPEG")
    return data.getvalue()


def _file_row(filename, *, thumbnails=()):
    file = File()
    file.filename = filename
    file.original_filename = "hdr.jpg"
    file.width = 40
    file.height = 30
    for size in ("xs", "s", "m", "l", "xl"):
        setattr(file, f"thumbnail_{size}", size in thumbnails)
    db.session.add(file)
    db.session.commit()
    return file


def _stored(s3_mock, key):
    stored = s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key=key)
    return stored["ContentType"], stored["Body"].read()


def _public(s3_mock, key):
    grants = s3_mock.get_object_acl(Bucket=current_app.config["S3_BUCKET"], Key=key)["Grants"]
    return any(
        grant["Grantee"].get("URI", "").endswith("/AllUsers") and grant["Permission"] == "READ" for grant in grants
    )


def _mpo_file(s3_mock, stem="aaaa"):
    """A multi-picture JPEG as it was stored before: ``.mpo`` keys with a generic content type."""
    original, thumbnail = _jpeg_bytes("red"), _jpeg_bytes("blue")
    _file_row(f"{stem}.mpo", thumbnails=("xs", "m"))
    upload_file(s3_mock, original, f"{stem}.mpo", content_type=OCTET_STREAM)
    for size in ("xs", "m"):
        upload_file(s3_mock, thumbnail, f"{stem}_{size}.mpo", content_type=OCTET_STREAM)
    return original, thumbnail


def test_dry_run_reports_the_objects_and_changes_nothing(client, s3_mock):
    _mpo_file(s3_mock)

    result = fix_mpo_content_types()

    assert result["to_fix"] == ["aaaa.mpo", "aaaa_m.mpo", "aaaa_xs.mpo"]
    assert result["fixed"] == []
    for key in result["to_fix"]:
        assert _stored(s3_mock, key)[0] == OCTET_STREAM


def test_apply_sets_the_jpeg_content_type_and_keeps_key_bytes_and_row(client, s3_mock):
    original, thumbnail = _mpo_file(s3_mock)
    rows_before = File.query.count()

    result = fix_mpo_content_types(apply=True)

    assert result["fixed"] == ["aaaa.mpo", "aaaa_m.mpo", "aaaa_xs.mpo"]
    assert result["to_fix"] == []
    assert _stored(s3_mock, "aaaa.mpo") == ("image/jpeg", original)
    assert _stored(s3_mock, "aaaa_m.mpo") == ("image/jpeg", thumbnail)
    assert _stored(s3_mock, "aaaa_xs.mpo") == ("image/jpeg", thumbnail)
    assert all(_public(s3_mock, key) for key in result["fixed"])
    # Nothing is renamed: the row and its filename stay as they are.
    assert File.query.count() == rows_before
    assert File.query.filter_by(filename="aaaa.mpo").count() == 1


def test_second_run_changes_nothing(client, s3_mock):
    _mpo_file(s3_mock)
    fix_mpo_content_types(apply=True)

    result = fix_mpo_content_types(apply=True)

    assert result["fixed"] == []
    assert result["already_correct"] == ["aaaa.mpo", "aaaa_m.mpo", "aaaa_xs.mpo"]


def test_other_files_missing_objects_and_non_jpegs_are_left_alone(client, s3_mock):
    jpeg = _jpeg_bytes()
    # A normal image: not an .mpo key, never looked at.
    _file_row("bbbb.jpeg", thumbnails=("xs",))
    upload_file(s3_mock, jpeg, "bbbb.jpeg", content_type=OCTET_STREAM)
    # An .mpo row whose thumbnail object is gone and whose original is not a JPEG.
    _file_row("cccc.mpo", thumbnails=("s",))
    upload_file(s3_mock, b"not an image", "cccc.mpo", content_type=OCTET_STREAM)
    # An .mpo object without a thumbnail flag: the unflagged variant is not touched.
    _file_row("dddd.MPO")
    upload_file(s3_mock, jpeg, "dddd.MPO", content_type=OCTET_STREAM)
    upload_file(s3_mock, jpeg, "dddd_xs.MPO", content_type=OCTET_STREAM)

    result = fix_mpo_content_types(apply=True)

    assert result == {
        "to_fix": [],
        "fixed": ["dddd.MPO"],
        "already_correct": [],
        "missing": ["cccc_s.mpo"],
        "not_jpeg": ["cccc.mpo"],
    }
    assert _stored(s3_mock, "bbbb.jpeg")[0] == OCTET_STREAM
    assert _stored(s3_mock, "cccc.mpo") == (OCTET_STREAM, b"not an image")
    assert _stored(s3_mock, "dddd_xs.MPO")[0] == OCTET_STREAM


def test_command_line_is_a_dry_run_unless_apply_is_given(client, s3_mock, monkeypatch):
    from util.scripts import fix_mpo_content_type

    _mpo_file(s3_mock)
    # The script sets up logging for a standalone run. Keep the test run's logging as it is.
    monkeypatch.setattr("util.logging_config.configure_standalone_logging", lambda **kwargs: None)
    messages = []
    monkeypatch.setattr(fix_mpo_content_type.logger, "info", lambda message, *args: messages.append(message % args))

    monkeypatch.setattr("sys.argv", ["fix_mpo_content_type.py"])
    fix_mpo_content_type.main()
    assert "to_fix: 3" in messages
    assert "  aaaa.mpo" in messages
    assert messages[-1].startswith("Dry run. Nothing was changed.")
    assert _stored(s3_mock, "aaaa.mpo")[0] == OCTET_STREAM

    messages.clear()
    monkeypatch.setattr("sys.argv", ["fix_mpo_content_type.py", "--apply"])
    fix_mpo_content_type.main()
    assert "fixed: 3" in messages
    assert not any(message.startswith("Dry run") for message in messages)
    assert _stored(s3_mock, "aaaa.mpo")[0] == "image/jpeg"
