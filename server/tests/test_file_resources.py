import io
import os

from flask import current_app
from PIL import Image
from PIL.ExifTags import IFD
from PIL.TiffImagePlugin import IFDRational
from werkzeug.datastructures import FileStorage

from extensions import db
from models.crag import Crag
from models.file import File
from models.user import User


def _upload_test_image(client, token):
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets/test_image_271_186.jpeg"), "rb"),
            filename="test_image_271_186.jpeg",
            content_type="image/jpeg",
        ),
    )
    rv = client.post(
        "/api/upload",
        token=token,
        data={"upload": upload_image},
        content_type="multipart/form-data",
    )
    assert rv.status_code == 201
    return rv.json[0]


def test_upload_returns_camera_gps_without_storing_it(client, user_token, s3_mock):
    image = Image.new("RGB", (8, 8), "red")
    exif = Image.Exif()
    gps = exif.get_ifd(IFD.GPSInfo)
    gps.update(
        {
            1: "N",
            2: (IFDRational(52, 1), IFDRational(30, 1), IFDRational(0, 1)),
            3: "E",
            4: (IFDRational(13, 1), IFDRational(24, 1), IFDRational(0, 1)),
        }
    )
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", exif=exif)
    buffer.seek(0)
    upload = (FileStorage(stream=buffer, filename="gps.jpg", content_type="image/jpeg"),)
    rv = client.post(
        "/api/upload",
        token=user_token,
        data={"upload": upload},
        content_type="multipart/form-data",
    )
    assert rv.status_code == 201
    assert rv.json[0]["exifLat"] == 52.5
    assert rv.json[0]["exifLng"] == 13.4
    stored = db.session.get(File, rv.json[0]["id"])
    assert stored.exif_lat is None
    assert stored.exif_lng is None


def test_update_file_focus(client, any_file, moderator_token):
    rv = client.patch(
        f"/api/files/{any_file.id}",
        token=moderator_token,
        json={"focusY": 0.35},
    )
    assert rv.status_code == 200
    assert rv.json["focusY"] == 0.35


def test_clear_file_focus(client, any_file, moderator_token):
    client.patch(
        f"/api/files/{any_file.id}",
        token=moderator_token,
        json={"focusY": 0.35},
    )
    rv = client.patch(
        f"/api/files/{any_file.id}",
        token=moderator_token,
        json={"focusY": None},
    )
    assert rv.status_code == 200
    assert rv.json["focusY"] is None


def test_transform_image_rotates_and_keeps_original(client, user_token, s3_mock):
    uploaded = _upload_test_image(client, user_token)
    source = db.session.get(File, uploaded["id"])

    rv = client.post(
        f"/api/files/{uploaded['id']}/transform",
        token=user_token,
        json={"rotation": 90, "crop": None},
    )
    assert rv.status_code == 201
    transformed = rv.json
    assert transformed["id"] != uploaded["id"]
    assert transformed["width"] == uploaded["height"]
    assert transformed["height"] == uploaded["width"]
    assert transformed["originalFilename"] == uploaded["originalFilename"]
    assert db.session.get(File, uploaded["id"]) is not None
    stored = db.session.get(File, transformed["id"])
    assert stored.exif_lat is None
    assert stored.exif_lng is None
    assert s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key=stored.filename) is not None
    assert s3_mock.get_object(Bucket=current_app.config["S3_BUCKET"], Key=source.filename) is not None


def test_transform_image_crops(client, user_token, s3_mock):
    uploaded = _upload_test_image(client, user_token)
    rv = client.post(
        f"/api/files/{uploaded['id']}/transform",
        token=user_token,
        json={"rotation": 0, "crop": {"x": 10, "y": 20, "width": 50, "height": 40}},
    )
    assert rv.status_code == 201
    assert rv.json["width"] == 50
    assert rv.json["height"] == 40
    assert rv.json["id"] != uploaded["id"]
    assert uploaded["createdById"] == str(User.find_by_email("user@localcrag.invalid.org").id)


def test_transform_image_noop_returns_same_file(client, user_token, s3_mock):
    uploaded = _upload_test_image(client, user_token)
    rv = client.post(
        f"/api/files/{uploaded['id']}/transform",
        token=user_token,
        json={"rotation": 0, "crop": {"x": 0, "y": 0, "width": 271, "height": 186}},
    )
    assert rv.status_code == 200
    assert rv.json["id"] == uploaded["id"]


def test_transform_rejects_non_image(client, user_token, s3_mock):
    owner = User.find_by_email("user@localcrag.invalid.org")
    row = File()
    row.filename = "manual.pdf"
    row.original_filename = "manual.pdf"
    row.created_by_id = owner.id
    db.session.add(row)
    db.session.commit()
    rv = client.post(
        f"/api/files/{row.id}/transform",
        token=user_token,
        json={"rotation": 90},
    )
    assert rv.status_code == 400
    assert rv.json["message"] == "INVALID_IMAGE_TRANSFORM"


def test_transform_rejects_another_users_file(client, user_token, member_token, s3_mock):
    uploaded = _upload_test_image(client, user_token)
    rv = client.post(
        f"/api/files/{uploaded['id']}/transform",
        token=member_token,
        json={"rotation": 90},
    )
    assert rv.status_code == 403
    assert rv.json["message"] == "FORBIDDEN"


def test_moderator_can_transform_another_users_file(client, user_token, moderator_token, s3_mock):
    uploaded = _upload_test_image(client, user_token)
    rv = client.post(
        f"/api/files/{uploaded['id']}/transform",
        token=moderator_token,
        json={"rotation": 90},
    )
    assert rv.status_code == 201
    assert rv.json["id"] != uploaded["id"]


def test_file_without_creator_is_staff_only(client, user_token, moderator_token, s3_mock):
    uploaded = _upload_test_image(client, user_token)
    source = db.session.get(File, uploaded["id"])
    source.created_by_id = None
    db.session.commit()

    denied = client.post(
        f"/api/files/{uploaded['id']}/transform",
        token=user_token,
        json={"rotation": 90},
    )
    assert denied.status_code == 403

    allowed = client.post(
        f"/api/files/{uploaded['id']}/transform",
        token=moderator_token,
        json={"rotation": 90},
    )
    assert allowed.status_code == 201


def test_transform_requires_login(client, user_token, s3_mock):
    uploaded = _upload_test_image(client, user_token)
    rv = client.post(
        f"/api/files/{uploaded['id']}/transform",
        json={"rotation": 90},
    )
    assert rv.status_code == 401


def _crag_portrait_original_filename(client, token=None):
    rv = client.get("/api/crags/brione", token=token)
    assert rv.status_code == 200
    return rv.json["portraitImage"]["originalFilename"]


def _set_brione_portrait(client, user_token):
    uploaded = _upload_test_image(client, user_token)
    crag = db.session.get(Crag, Crag.get_id_by_slug("brione"))
    crag.portrait_image_id = uploaded["id"]
    db.session.commit()
    return uploaded


def test_upload_response_includes_original_filename_for_uploader(client, user_token, s3_mock):
    uploaded = _upload_test_image(client, user_token)
    assert uploaded["originalFilename"] == "test_image_271_186.jpeg"


def test_original_filename_hidden_from_anonymous(client, user_token, s3_mock):
    _set_brione_portrait(client, user_token)
    assert _crag_portrait_original_filename(client) is None


def test_original_filename_hidden_from_other_user(client, user_token, member_token, s3_mock):
    _set_brione_portrait(client, user_token)
    assert _crag_portrait_original_filename(client, member_token) is None


def test_original_filename_visible_to_uploader(client, user_token, s3_mock):
    _set_brione_portrait(client, user_token)
    assert _crag_portrait_original_filename(client, user_token) == "test_image_271_186.jpeg"


def test_original_filename_visible_to_moderator(client, user_token, moderator_token, s3_mock):
    _set_brione_portrait(client, user_token)
    assert _crag_portrait_original_filename(client, moderator_token) == "test_image_271_186.jpeg"


def test_original_filename_visible_to_admin(client, user_token, admin_token, s3_mock):
    _set_brione_portrait(client, user_token)
    assert _crag_portrait_original_filename(client, admin_token) == "test_image_271_186.jpeg"


def test_original_filename_hidden_when_file_has_no_creator(client, user_token, s3_mock):
    uploaded = _set_brione_portrait(client, user_token)
    source = db.session.get(File, uploaded["id"])
    source.created_by_id = None
    db.session.commit()
    assert _crag_portrait_original_filename(client, user_token) is None
