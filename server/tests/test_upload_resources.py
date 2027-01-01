import os
from io import BytesIO

import pytest
from flask import current_app
from werkzeug.datastructures import FileStorage


def test_upload_file_stores_video_content_type(s3_mock):
    from uploader.do_s3 import upload_file

    upload_file(s3_mock, b"\x00\x00", "clip.mp4", content_type="video/mp4")
    stored = s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key="clip.mp4")
    assert stored["ContentType"] == "video/mp4"


def test_arbitrary_upload_rejects_video_extension(client, clean_test_uploads, s3_mock, moderator_token):
    upload_file = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_pdf.pdf"), "rb"),
            filename="clip.mp4",
            content_type="application/pdf",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_file}, content_type="multipart/form-data"
    )
    assert rv.status_code == 400
    assert rv.json["message"] == "INVALID_FILETYPE_UPLOADED"


def test_upload_temp_file_stays_inside_temp_dir():
    from uploader.upload_handler_utils import (
        remove_temp_folder,
        store_tmp_file,
        upload_tmp_root,
    )

    storage = FileStorage(stream=BytesIO(b"%PDF-1.4"), filename="../../uploads/evil.pdf")
    folder, path, _saved = store_tmp_file(storage, "ab" * 16, max_bytes=1024)
    try:
        root = os.path.realpath(upload_tmp_root())
        resolved = os.path.realpath(path)
        assert os.path.isfile(resolved)
        assert os.path.basename(resolved) == "upload.pdf"
        assert os.path.commonpath([root, resolved]) == root
        uploads = os.path.realpath("uploads")
        assert os.path.commonpath([uploads, resolved]) != uploads
        assert not os.path.exists(os.path.join(uploads, "evil.pdf"))
    finally:
        remove_temp_folder(folder)


def test_traversal_filename_is_not_served_from_uploads(client, clean_test_uploads, s3_mock, moderator_token):
    upload_file = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_271_186.jpeg"), "rb"),
            filename="../../evil.jpg",
            content_type="image/jpeg",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_file}, content_type="multipart/form-data"
    )
    assert rv.status_code == 201
    file_info = rv.json[0]
    assert file_info["originalFilename"] == "evil.jpg"
    assert file_info["filename"].endswith(".jpeg")
    assert "/" not in file_info["filename"]
    assert not os.path.exists("uploads/evil.jpg")
    served = client.get("/uploads/evil.jpg")
    assert served.status_code == 404


def test_non_media_upload_is_rejected(client, clean_test_uploads, s3_mock, moderator_token):
    upload_file = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_pdf.pdf"), "rb"),
            filename="test_pdf.pdf",
            content_type="application/pdf",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_file}, content_type="multipart/form-data"
    )
    assert rv.status_code == 400
    assert rv.json["message"] == "INVALID_FILETYPE_UPLOADED"


def test_html_upload_is_rejected(client, clean_test_uploads, s3_mock, moderator_token):
    upload_file = (
        FileStorage(
            stream=BytesIO(b"<html><script>alert(1)</script></html>"),
            filename="page.html",
            content_type="text/html",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_file}, content_type="multipart/form-data"
    )
    assert rv.status_code == 400
    assert rv.json["message"] == "INVALID_FILETYPE_UPLOADED"


def test_upload_rejects_image_over_pixel_cap(client, clean_test_uploads, s3_mock, moderator_token, monkeypatch):
    import uploader.media_upload_handler as handler

    monkeypatch.setattr(handler, "MAX_IMAGE_PIXELS", 1000)
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_271_186.jpeg"), "rb"),
            filename="wide.jpg",
            content_type="image/jpeg",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_image}, content_type="multipart/form-data"
    )
    assert rv.status_code == 400
    assert rv.json["message"] == "FILESIZE_LIMIT_EXCEEDED"


def test_upload_rejects_when_disk_is_full(client, clean_test_uploads, s3_mock, moderator_token, monkeypatch):
    monkeypatch.setitem(current_app.config, "STORAGE_DISK_SPACE", "1B")
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_271_186.jpeg"), "rb"),
            filename="full.jpg",
            content_type="image/jpeg",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_image}, content_type="multipart/form-data"
    )
    assert rv.status_code == 400
    assert rv.json["message"] == "STORAGE_FULL"


def test_upload_over_the_upload_request_limit_is_rejected(
    client, clean_test_uploads, s3_mock, moderator_token, monkeypatch
):
    monkeypatch.setitem(current_app.config, "MAX_UPLOAD_REQUEST_LENGTH", 64)
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_271_186.jpeg"), "rb"),
            filename="wide.jpg",
            content_type="image/jpeg",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_image}, content_type="multipart/form-data"
    )
    assert rv.status_code == 400
    assert rv.json["message"] == "FILESIZE_LIMIT_EXCEEDED"


def test_uploads_may_exceed_the_general_body_limit(client, clean_test_uploads, s3_mock, moderator_token, monkeypatch):
    monkeypatch.setitem(current_app.config, "MAX_CONTENT_LENGTH", 64)
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_271_186.jpeg"), "rb"),
            filename="small.jpg",
            content_type="image/jpeg",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_image}, content_type="multipart/form-data"
    )
    assert rv.status_code == 201, rv.text


def test_other_requests_are_capped_at_the_general_body_limit(client):
    from config.validate_config import MAX_REQUEST_BODY_BYTES

    assert current_app.config["MAX_CONTENT_LENGTH"] == MAX_REQUEST_BODY_BYTES

    body = b'{"email": "' + b"a" * MAX_REQUEST_BODY_BYTES + b'", "password": "x"}'
    rv = client.post("/api/login", data=body, content_type="application/json")
    assert rv.status_code == 413
    assert rv.json["message"] == "REQUEST_TOO_LARGE"


def test_store_tmp_file_removes_partial_when_over_limit():
    from uploader.errors import FilesizeLimitExceeded
    from uploader.upload_handler_utils import store_tmp_file, upload_tmp_root

    upload_id = "cd" * 16
    storage = FileStorage(stream=BytesIO(b"a" * 1000), filename="notes.txt")
    with pytest.raises(FilesizeLimitExceeded):
        store_tmp_file(storage, upload_id, max_bytes=10)
    assert not os.path.exists(os.path.join(upload_tmp_root(), upload_id))


def test_file_upload_too_large_file(client, clean_test_uploads, s3_mock, moderator_token):
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_large_filesize.jpg"), "rb"),
            filename="test_image_large_filesize.jpg",
            content_type="image/jpg",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_image}, content_type="multipart/form-data"
    )
    assert rv.status_code == 400
    res = rv.json
    assert res["message"] == "FILESIZE_LIMIT_EXCEEDED"
    with pytest.raises(Exception):
        s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key="test-uuid.jpg")


def test_successful_upload_small(client, clean_test_uploads, s3_mock, moderator_token):
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_271_186.jpeg"), "rb"),
            filename="test_image_271_186.jpeg",
            content_type="image/jpg",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_image}, content_type="multipart/form-data"
    )
    assert rv.status_code == 201
    res = rv.json
    assert isinstance(res, list)
    assert len(res) == 1
    file_info = res[0]
    assert file_info["height"] == 186
    assert file_info["width"] == 271
    assert isinstance(file_info["filename"], str)
    assert file_info["originalFilename"] == "test_image_271_186.jpeg"
    assert isinstance(file_info["id"], str)
    assert file_info["thumbnailXS"] is True
    assert file_info["thumbnailS"] is True
    assert file_info["thumbnailM"] is False
    assert file_info["thumbnailL"] is False
    assert file_info["thumbnailXL"] is False
    filename_parts = file_info["filename"].split(".")
    stored_keys = [
        file_info["filename"],
        "{}_xs.{}".format(filename_parts[0], filename_parts[1]),
        "{}_s.{}".format(filename_parts[0], filename_parts[1]),
    ]
    assert file_info["fileSize"] == sum(
        s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key=key)["ContentLength"] for key in stored_keys
    )
    assert s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key=file_info["filename"]) is not None
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_xs.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_s.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_m.{}".format(filename_parts[0], filename_parts[1])
        )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_l.{}".format(filename_parts[0], filename_parts[1])
        )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_xl.{}".format(filename_parts[0], filename_parts[1])
        )


def test_successful_upload_medium(client, clean_test_uploads, s3_mock, moderator_token):
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_512_512.jpg"), "rb"),
            filename="test_image_512_512.jpg",
            content_type="image/jpg",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_image}, content_type="multipart/form-data"
    )
    assert rv.status_code == 201
    res = rv.json
    assert isinstance(res, list)
    assert len(res) == 1
    file_info = res[0]
    assert file_info["height"] == 512
    assert file_info["width"] == 512
    assert isinstance(file_info["filename"], str)
    assert file_info["originalFilename"] == "test_image_512_512.jpg"
    assert isinstance(file_info["id"], str)
    assert file_info["thumbnailXS"] is True
    assert file_info["thumbnailS"] is True
    assert file_info["thumbnailM"] is True
    assert file_info["thumbnailL"] is False
    assert file_info["thumbnailXL"] is False
    filename_parts = file_info["filename"].split(".")
    assert s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key=file_info["filename"]) is not None
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_xs.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_s.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_m.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_l.{}".format(filename_parts[0], filename_parts[1])
        )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_xl.{}".format(filename_parts[0], filename_parts[1])
        )


def test_successful_upload_large(client, clean_test_uploads, s3_mock, moderator_token):
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_4000_2667.jpg"), "rb"),
            filename="test_image_4000_2667.jpg",
            content_type="image/jpeg",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_image}, content_type="multipart/form-data"
    )
    assert rv.status_code == 201
    res = rv.json
    assert isinstance(res, list)
    assert len(res) == 1
    file_info = res[0]
    assert file_info["height"] == 2667
    assert file_info["width"] == 4000
    assert isinstance(file_info["filename"], str)
    assert file_info["originalFilename"] == "test_image_4000_2667.jpg"
    assert isinstance(file_info["id"], str)
    assert file_info["thumbnailXS"] is True
    assert file_info["thumbnailS"] is True
    assert file_info["thumbnailM"] is True
    assert file_info["thumbnailL"] is True
    assert file_info["thumbnailXL"] is True
    filename_parts = file_info["filename"].split(".")
    assert s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key=file_info["filename"]) is not None
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_xs.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_s.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_m.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_l.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_xl.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )


def test_upload_too_large_file(client, clean_test_uploads, s3_mock, moderator_token):
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_large_filesize.jpg"), "rb"),
            filename="test_image_large_filesize.jpg",
            content_type="image/jpg",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_image}, content_type="multipart/form-data"
    )
    assert rv.status_code == 400
    res = rv.json
    assert res["message"] == "FILESIZE_LIMIT_EXCEEDED"


def test_successful_upload_small_png(client, clean_test_uploads, s3_mock, moderator_token):
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_271_186.png"), "rb"),
            filename="test_image_271_186.png",
            content_type="image/png",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_image}, content_type="multipart/form-data"
    )
    assert rv.status_code == 201
    res = rv.json
    assert isinstance(res, list)
    assert len(res) == 1
    file_info = res[0]
    assert file_info["height"] == 186
    assert file_info["width"] == 271
    assert isinstance(file_info["filename"], str)
    assert file_info["originalFilename"] == "test_image_271_186.png"
    assert isinstance(file_info["id"], str)
    assert file_info["thumbnailXS"] is True
    assert file_info["thumbnailS"] is True
    assert file_info["thumbnailM"] is False
    assert file_info["thumbnailL"] is False
    assert file_info["thumbnailXL"] is False
    filename_parts = file_info["filename"].split(".")
    assert s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key=file_info["filename"]) is not None
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_xs.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_s.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_m.{}".format(filename_parts[0], filename_parts[1])
        )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_l.{}".format(filename_parts[0], filename_parts[1])
        )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_xl.{}".format(filename_parts[0], filename_parts[1])
        )


def test_successful_upload_small_gif(client, clean_test_uploads, s3_mock, moderator_token):
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_271_186.gif"), "rb"),
            filename="test_image_271_186.gif",
            content_type="image/gif",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_image}, content_type="multipart/form-data"
    )
    assert rv.status_code == 201
    res = rv.json
    assert isinstance(res, list)
    assert len(res) == 1
    file_info = res[0]
    assert file_info["height"] == 186
    assert file_info["width"] == 271
    assert isinstance(file_info["filename"], str)
    assert file_info["originalFilename"] == "test_image_271_186.gif"
    assert isinstance(file_info["id"], str)
    assert file_info["thumbnailXS"] is True
    assert file_info["thumbnailS"] is True
    assert file_info["thumbnailM"] is False
    assert file_info["thumbnailL"] is False
    assert file_info["thumbnailXL"] is False
    filename_parts = file_info["filename"].split(".")
    assert s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key=file_info["filename"]) is not None
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_xs.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_s.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_m.{}".format(filename_parts[0], filename_parts[1])
        )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_l.{}".format(filename_parts[0], filename_parts[1])
        )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_xl.{}".format(filename_parts[0], filename_parts[1])
        )


def test_successful_upload_small_bmp(client, clean_test_uploads, s3_mock, moderator_token):
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_271_186.bmp"), "rb"),
            filename="test_image_271_186.bmp",
            content_type="image/bmp",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_image}, content_type="multipart/form-data"
    )
    assert rv.status_code == 201
    res = rv.json
    assert isinstance(res, list)
    assert len(res) == 1
    file_info = res[0]
    assert file_info["height"] == 186
    assert file_info["width"] == 271
    assert isinstance(file_info["filename"], str)
    assert file_info["originalFilename"] == "test_image_271_186.bmp"
    assert isinstance(file_info["id"], str)
    assert file_info["thumbnailXS"] is True
    assert file_info["thumbnailS"] is True
    assert file_info["thumbnailM"] is False
    assert file_info["thumbnailL"] is False
    assert file_info["thumbnailXL"] is False
    filename_parts = file_info["filename"].split(".")
    assert s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key=file_info["filename"]) is not None
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_xs.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    assert (
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_s.{}".format(filename_parts[0], filename_parts[1])
        )
        is not None
    )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_m.{}".format(filename_parts[0], filename_parts[1])
        )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_l.{}".format(filename_parts[0], filename_parts[1])
        )
    with pytest.raises(Exception):
        s3_mock.get_object(
            Bucket=current_app.config["S3_BUCKET"], Key="{}_xl.{}".format(filename_parts[0], filename_parts[1])
        )


def test_open_uploaded_image_only_tries_accepted_decoders():
    from PIL import Image

    from uploader.errors import InvalidFiletypeUploaded
    from uploader.media_upload_handler import open_uploaded_image

    tiff = BytesIO()
    Image.new("RGB", (4, 4)).save(tiff, format="TIFF")
    tiff.seek(0)
    with pytest.raises(InvalidFiletypeUploaded):
        open_uploaded_image(tiff)

    png = BytesIO()
    Image.new("RGB", (4, 4)).save(png, format="PNG")
    png.seek(0)
    assert open_uploaded_image(png).format == "PNG"


def test_upload_rejects_an_image_pillow_cannot_open(client, clean_test_uploads, s3_mock, moderator_token):
    # Sniffed as JPEG from its header, but no accepted decoder can read it.
    upload_file = (
        FileStorage(
            stream=BytesIO(b"\xff\xd8\xff\xe0\x00\x10JFIF\x00" + b"\x00" * 64),
            filename="broken.jpg",
            content_type="image/jpeg",
        ),
    )
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_file}, content_type="multipart/form-data"
    )
    assert rv.status_code == 400
    assert rv.json["message"] == "INVALID_FILETYPE_UPLOADED"


def _stored_keys(s3_client):
    listing = s3_client.list_objects_v2(Bucket=current_app.config["S3_BUCKET"])
    return [obj["Key"] for obj in listing.get("Contents") or []]


def test_refused_file_removes_the_files_stored_before_it(client, clean_test_uploads, s3_mock, moderator_token):
    from models.file import File

    rows_before = File.query.count()
    uploads = [
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_512_512.jpg"), "rb"),
            filename="test_image_512_512.jpg",
            content_type="image/jpg",
        ),
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_pdf.pdf"), "rb"),
            filename="test_pdf.pdf",
            content_type="application/pdf",
        ),
    ]

    rv = client.post("/api/upload", token=moderator_token, data={"upload": uploads}, content_type="multipart/form-data")

    assert rv.status_code == 400
    assert rv.json["message"] == "INVALID_FILETYPE_UPLOADED"
    assert File.query.count() == rows_before
    assert _stored_keys(s3_mock) == []


def test_failed_thumbnail_removes_the_original(client, clean_test_uploads, s3_mock, moderator_token, monkeypatch):
    from uploader import media_upload_handler

    real_upload = media_upload_handler.upload_file
    calls = []

    def fail_on_second_object(s3_client, payload, name, content_type=None):
        calls.append(name)
        if len(calls) == 2:
            raise RuntimeError("storage went away")
        real_upload(s3_client, payload, name, content_type=content_type)

    monkeypatch.setattr(media_upload_handler, "upload_file", fail_on_second_object)
    upload_image = FileStorage(
        stream=open(os.path.join("../tests/assets/test_image_512_512.jpg"), "rb"),
        filename="test_image_512_512.jpg",
        content_type="image/jpg",
    )

    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_image}, content_type="multipart/form-data"
    )

    assert rv.status_code == 500
    assert len(calls) == 2
    assert _stored_keys(s3_mock) == []


def _multi_picture_jpeg(size=(1200, 800)) -> BytesIO:
    """A JPEG in the Multi-Picture (MPO) container, as phones write it for HDR and depth photos."""
    from PIL import Image

    data = BytesIO()
    Image.new("RGB", size, "red").save(
        data, format="MPO", save_all=True, append_images=[Image.new("RGB", (100, 80), "blue")]
    )
    data.seek(0)
    return data


def test_multi_picture_jpeg_is_stored_as_jpeg(client, clean_test_uploads, s3_mock, moderator_token):
    from PIL import Image

    data = _multi_picture_jpeg()
    assert Image.open(data).format == "MPO"
    data.seek(0)

    upload_file = (FileStorage(stream=data, filename="hdr.jpg", content_type="image/jpeg"),)
    rv = client.post(
        "/api/upload", token=moderator_token, data={"upload": upload_file}, content_type="multipart/form-data"
    )
    assert rv.status_code == 201, rv.text
    file_info = rv.json[0]
    assert file_info["filename"].endswith(".jpeg")
    assert file_info["width"] == 1200
    assert file_info["height"] == 800
    assert file_info["thumbnailL"] is True

    stem = file_info["filename"].rsplit(".", 1)[0]
    for key in (file_info["filename"], f"{stem}_l.jpeg"):
        stored = s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key=key)
        assert stored["ContentType"] == "image/jpeg"
        assert Image.open(BytesIO(stored["Body"].read())).format == "JPEG"
