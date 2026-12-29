import io
import os
import shutil
import subprocess

import pytest
from flask import current_app
from werkzeug.datastructures import FileStorage

from extensions import db
from models.file import File
from models.instance_settings import InstanceSettings

_LOCATION = "+47.1234+011.5678+500.000/"
_SECRETS = (b"47.1234", b"011.5678", b"Pixel 9 Pro", b"2024-05-01", b"Lavf")


def _require_ffmpeg() -> str:
    path = shutil.which("ffmpeg")
    if path is None:
        if os.environ.get("CI"):
            pytest.fail("ffmpeg must be installed in CI")
        pytest.skip("ffmpeg is not installed")
    return path


# Built once with the ffmpeg command in _sample_video (libtheora and libvorbis), because some ffmpeg builds,
# such as Homebrew's, have no Theora encoder. The upload only remuxes, so reading it needs no encoder.
_OGG_SAMPLE = os.path.join(os.path.dirname(__file__), "assets", "video_sample.ogg")


def _sample_video(tmp_path, extension: str) -> bytes:
    """One second of test pattern and tone, tagged like a phone recording."""
    if extension == "ogg":
        with open(_OGG_SAMPLE, "rb") as sample:
            data = sample.read()
        assert b"47.1234" in data
        return data
    codecs = {
        "mov": ["-c:v", "libx264", "-c:a", "aac", "-movflags", "use_metadata_tags"],
        "mp4": ["-c:v", "libx264", "-c:a", "aac", "-movflags", "use_metadata_tags"],
        "webm": ["-c:v", "libvpx", "-c:a", "libopus"],
    }[extension]
    target = tmp_path / f"sample.{extension}"
    subprocess.run(
        [
            _require_ffmpeg(),
            "-nostdin",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc=duration=1:size=64x64:rate=10",
            "-f",
            "lavfi",
            "-i",
            "sine=duration=1",
            "-shortest",
            *codecs,
            "-metadata",
            f"location={_LOCATION}",
            "-metadata",
            f"com.apple.quicktime.location.ISO6709={_LOCATION}",
            "-metadata",
            "com.apple.quicktime.model=Pixel 9 Pro",
            "-metadata",
            "creation_time=2024-05-01T10:00:00Z",
            "-metadata:s:v:0",
            f"location={_LOCATION}",
            "-metadata:s:a:0",
            "comment=Pixel 9 Pro",
            "-y",
            str(target),
        ],
        check=True,
        timeout=60,
    )
    data = target.read_bytes()
    assert b"47.1234" in data
    return data


def _enable_video_uploads():
    settings = InstanceSettings.return_it()
    settings.video_uploads_enabled = True
    db.session.commit()


def _upload(client, token, data: bytes, filename: str):
    payload = FileStorage(stream=io.BytesIO(data), filename=filename)
    return client.post("/api/upload", token=token, data={"upload": (payload,)}, content_type="multipart/form-data")


@pytest.mark.parametrize(
    "extension,content_type",
    [
        ("mov", "video/quicktime"),
        ("mp4", "video/mp4"),
        ("webm", "video/webm"),
        ("ogg", "video/ogg"),
    ],
)
def test_video_upload_removes_location_and_device_metadata(
    client, clean_test_uploads, s3_mock, moderator_token, tmp_path, extension, content_type
):
    sample = _sample_video(tmp_path, extension)
    _enable_video_uploads()

    rv = _upload(client, moderator_token, sample, f"climb.{extension}")

    assert rv.status_code == 201, rv.json
    filename = rv.json[0]["filename"]
    assert filename.endswith(f".{extension}")
    stored = s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key=filename)
    assert stored["ContentType"] == content_type
    body = stored["Body"].read()
    for secret in _SECRETS:
        if secret == b"Lavf" and extension == "webm":
            # The Matroska muxer always names itself. Without bitexact it would add its version.
            continue
        assert secret not in body, secret
    file = db.session.get(File, rv.json[0]["id"])
    assert file.file_size == len(body)

    stored_path = tmp_path / f"stored.{extension}"
    stored_path.write_bytes(body)
    probe = subprocess.run(
        [_require_ffmpeg(), "-nostdin", "-v", "error", "-i", str(stored_path), "-f", "null", "-"],
        capture_output=True,
        timeout=60,
    )
    assert probe.returncode == 0, probe.stderr


def test_video_upload_is_refused_without_ffmpeg(client, clean_test_uploads, s3_mock, moderator_token, monkeypatch):
    import uploader.video_metadata as video_metadata

    _enable_video_uploads()
    monkeypatch.setattr(video_metadata.shutil, "which", lambda _name: None)
    with open("../tests/assets/test_image_271_186.jpeg", "rb") as image:
        image_bytes = image.read()
    # A QuickTime header is enough for the type sniffing. ffmpeg is never reached.
    header = b"\x00\x00\x00\x14ftypqt  \x00\x00\x02\x00qt  " + b"\x00" * 64

    rv = _upload(client, moderator_token, header, "climb.mov")

    assert rv.status_code == 400
    assert rv.json["message"] == "VIDEO_PROCESSING_FAILED"
    assert s3_mock.list_objects_v2(Bucket=current_app.config["S3_BUCKET"]).get("KeyCount", 0) == 0
    # Images do not need ffmpeg.
    assert _upload(client, moderator_token, image_bytes, "photo.jpeg").status_code == 201


def test_video_upload_is_refused_when_ffmpeg_fails(client, clean_test_uploads, s3_mock, moderator_token):
    _require_ffmpeg()
    _enable_video_uploads()
    # Sniffs as QuickTime but holds no playable stream.
    broken = b"\x00\x00\x00\x14ftypqt  \x00\x00\x02\x00qt  " + b"\x00" * 64

    rv = _upload(client, moderator_token, broken, "climb.mov")

    assert rv.status_code == 400
    assert rv.json["message"] == "VIDEO_PROCESSING_FAILED"
    assert s3_mock.list_objects_v2(Bucket=current_app.config["S3_BUCKET"]).get("KeyCount", 0) == 0


def test_video_upload_is_refused_when_ffmpeg_times_out(tmp_path, monkeypatch):
    import uploader.video_metadata as video_metadata
    from uploader.errors import VideoProcessingFailed

    monkeypatch.setattr(video_metadata.shutil, "which", lambda _name: "/usr/bin/ffmpeg")

    def time_out(args, **kwargs):
        assert isinstance(args, list)
        assert kwargs["timeout"] == video_metadata.FFMPEG_TIMEOUT_SECONDS
        raise subprocess.TimeoutExpired(args, kwargs["timeout"])

    monkeypatch.setattr(video_metadata.subprocess, "run", time_out)
    source = tmp_path / "upload.mov"
    source.write_bytes(b"\x00")
    with pytest.raises(VideoProcessingFailed):
        video_metadata.strip_video_metadata(str(source), str(tmp_path / "out.mov"), "video/quicktime")
