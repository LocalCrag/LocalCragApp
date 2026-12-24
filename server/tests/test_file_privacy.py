import io
import os

import pytest
from botocore.exceptions import ClientError
from flask import current_app
from werkzeug.datastructures import FileStorage

from extensions import db
from models.area import Area
from models.crag import Crag
from models.file import File
from models.line import Line
from uploader.file_storage import PRIVATE_PREFIX, THUMBNAIL_SIZES, thumbnail_storage_key
from uploader.private_storage import private_prefix_is_protected
from util import file_privacy
from util.file_links import file_reference_tables
from util.file_privacy import FILE_REFERENCE_SECRECY, sync_file_privacy

_PUBLIC_GRANT = "http://acs.amazonaws.com/groups/global/AllUsers"


@pytest.fixture(autouse=True)
def protected_prefix(monkeypatch):
    """The backend check is tested on its own. Everywhere else the prefix counts as protected."""
    monkeypatch.setattr(file_privacy, "private_prefix_is_protected", lambda: True)
    # The test config has no S3 endpoint, which normally means there is no storage to talk to.
    monkeypatch.setattr(file_privacy, "object_storage_configured", lambda: True)


def _bucket():
    return current_app.config["S3_BUCKET"]


def _upload(client, token, asset="test_image_271_186.jpeg"):
    upload_image = (
        FileStorage(
            stream=open(os.path.join("../tests/assets", asset), "rb"),
            filename=asset,
            content_type="image/jpeg",
        ),
    )
    rv = client.post("/api/upload", token=token, data={"upload": upload_image}, content_type="multipart/form-data")
    assert rv.status_code == 201
    return rv.json[0]


def _exists(s3_mock, key):
    try:
        s3_mock.head_object(Bucket=_bucket(), Key=key)
    except ClientError:
        return False
    return True


def _is_public_read(s3_mock, key):
    grants = s3_mock.get_object_acl(Bucket=_bucket(), Key=key)["Grants"]
    return any(grant["Grantee"].get("URI") == _PUBLIC_GRANT and grant["Permission"] == "READ" for grant in grants)


def _variant_keys(file_json):
    """Keys of the original and of the thumbnails the upload really produced."""
    name = file_json["filename"].rsplit("/", 1)[-1]
    flags = {"xs": "thumbnailXS", "s": "thumbnailS", "m": "thumbnailM", "l": "thumbnailL", "xl": "thumbnailXL"}
    return [name] + [thumbnail_storage_key(name, size) for size in THUMBNAIL_SIZES if file_json[flags[size]]]


def _add_topo_image(client, moderator_token, file_id, area_slug="shark-attack"):
    rv = client.post(
        f"/api/areas/{area_slug}/topo-images",
        token=moderator_token,
        json={"image": file_id, "mapMarkers": [], "title": None, "description": None},
    )
    assert rv.status_code == 201
    return rv.json


def _secret_topo_image(client, user_token, moderator_token):
    """An uploaded image that is only used as the topo image of a secret area."""
    uploaded = _upload(client, user_token)
    _add_topo_image(client, moderator_token, uploaded["id"])
    Area.find_by_slug("shark-attack").secret = True
    db.session.commit()
    return uploaded


def test_every_file_reference_is_classified(client):
    # A new foreign key to files.id has to be added to FILE_REFERENCE_SECRECY, with the
    # condition that makes the referencing row secret, or None if it is always public.
    assert set(FILE_REFERENCE_SECRECY) == set(file_reference_tables())


def test_file_of_secret_area_is_moved_out_of_public_reach(client, user_token, moderator_token, s3_mock):
    uploaded = _secret_topo_image(client, user_token, moderator_token)
    keys = _variant_keys(uploaded)
    assert len(keys) > 1
    assert all(_is_public_read(s3_mock, key) for key in keys)

    assert sync_file_privacy() == (1, 0)

    for key in keys:
        assert not _exists(s3_mock, key)
        assert _exists(s3_mock, PRIVATE_PREFIX + key)
        assert not _is_public_read(s3_mock, PRIVATE_PREFIX + key)
    assert db.session.get(File, uploaded["id"]).private is True
    # Nothing left to do.
    assert sync_file_privacy() == (0, 0)


def test_private_file_is_served_to_members_only(client, user_token, member_token, moderator_token, s3_mock):
    uploaded = _secret_topo_image(client, user_token, moderator_token)
    name = uploaded["filename"].rsplit("/", 1)[-1]
    sync_file_privacy()

    rv = client.get("/api/areas/shark-attack/topo-images", token=member_token)
    assert rv.status_code == 200
    urls = [item["image"]["filename"] for item in rv.json if item["image"]["id"] == uploaded["id"]]
    assert urls == [f"/api/files/private/{name}"]
    thumbnail_url = f"/api/files/private/{thumbnail_storage_key(name, 'xs')}"

    for url in (urls[0], thumbnail_url):
        assert client.get(url).status_code == 404
        # A logged-in user without the member role cannot see secret spots.
        assert client.get(url, token=user_token).status_code == 404
        rv = client.get(url, token=member_token)
        assert rv.status_code == 200
        assert rv.content_type == "image/jpeg"
        assert rv.headers["Cache-Control"] == "private, max-age=3600"
        stored = s3_mock.get_object(Bucket=_bucket(), Key=PRIVATE_PREFIX + url.rsplit("/", 1)[-1])["Body"].read()
        assert rv.data == stored


def test_private_file_supports_ranges_and_revalidation(client, user_token, member_token, moderator_token, s3_mock):
    uploaded = _secret_topo_image(client, user_token, moderator_token)
    url = "/api/files/private/" + uploaded["filename"].rsplit("/", 1)[-1]
    sync_file_privacy()

    full = client.get(url, token=member_token)
    rv = client.get(url, token=member_token, headers={"Range": "bytes=10-19"})
    assert rv.status_code == 206
    assert rv.data == full.data[10:20]
    assert rv.headers["Content-Range"] == f"bytes 10-19/{len(full.data)}"

    rv = client.get(url, token=member_token, headers={"If-None-Match": full.headers["ETag"]})
    assert rv.status_code == 304
    assert rv.data == b""


def test_private_file_route_rejects_unknown_names(client, member_token, s3_mock):
    assert client.get("/api/files/private/0123456789abcdef0123456789abcdef.jpeg", token=member_token).status_code == 404
    assert client.get("/api/files/private/..%2Fsecret.jpeg", token=member_token).status_code == 404
    assert client.get("/api/files/private/access-probe", token=member_token).status_code == 404


def test_file_becomes_public_again_with_its_area(client, user_token, moderator_token, s3_mock, monkeypatch):
    uploaded = _secret_topo_image(client, user_token, moderator_token)
    keys = _variant_keys(uploaded)
    sync_file_privacy()

    Area.find_by_slug("shark-attack").secret = False
    db.session.commit()
    assert sync_file_privacy() == (0, 1)

    for key in keys:
        assert _exists(s3_mock, key)
        assert _is_public_read(s3_mock, key)
        assert not _exists(s3_mock, PRIVATE_PREFIX + key)
    assert db.session.get(File, uploaded["id"]).private is False
    # A URL handed out while the file was private leads to the public object, also for anonymous clients.
    monkeypatch.setitem(current_app.config, "S3_ACCESS_ENDPOINT", "https://storage.example.org")
    rv = client.get(f"/api/files/private/{keys[1]}")
    assert rv.status_code == 302
    assert rv.headers["Location"] == f"https://{_bucket()}.storage.example.org/{keys[1]}"


def test_file_with_a_public_use_stays_public(client, user_token, moderator_token, s3_mock):
    uploaded = _secret_topo_image(client, user_token, moderator_token)
    crag = db.session.get(Crag, Crag.get_id_by_slug("brione"))
    assert crag.secret is False
    crag.portrait_image_id = uploaded["id"]
    db.session.commit()

    assert sync_file_privacy() == (0, 0)
    assert _exists(s3_mock, _variant_keys(uploaded)[0])


def test_file_embedded_in_rich_text_stays_public(client, user_token, moderator_token, s3_mock):
    uploaded = _secret_topo_image(client, user_token, moderator_token)
    name = uploaded["filename"].rsplit("/", 1)[-1]
    area = Area.find_by_slug("shark-attack")
    area.description = f'<p><img src="{{{{BUCKET_PLACEHOLDER}}}}/{name}"></p>'
    db.session.commit()

    assert sync_file_privacy() == (0, 0)
    assert _exists(s3_mock, name)


def test_portrait_of_secret_crag_becomes_private(client, user_token, s3_mock):
    uploaded = _upload(client, user_token)
    crag = db.session.get(Crag, Crag.get_id_by_slug("brione"))
    crag.portrait_image_id = uploaded["id"]
    crag.secret = True
    db.session.commit()

    assert sync_file_privacy() == (1, 0)
    assert db.session.get(File, uploaded["id"]).private is True


def test_gallery_image_tagged_with_secret_line_becomes_private(client, user_token, member_token, s3_mock):
    uploaded = _upload(client, user_token)
    line = Line.query.first()
    rv = client.post(
        "/api/gallery",
        token=member_token,
        json={"fileId": uploaded["id"], "tags": [{"objectType": "Line", "objectId": str(line.id)}]},
    )
    assert rv.status_code == 201
    assert sync_file_privacy() == (0, 0)

    line.secret = True
    db.session.commit()
    assert sync_file_privacy() == (1, 0)
    assert db.session.get(File, uploaded["id"]).private is True


def test_nothing_moves_when_anonymous_clients_can_read_the_prefix(
    client, user_token, moderator_token, s3_mock, monkeypatch
):
    uploaded = _secret_topo_image(client, user_token, moderator_token)
    monkeypatch.setattr(file_privacy, "private_prefix_is_protected", lambda: False)

    assert sync_file_privacy() == (0, 0)
    assert _exists(s3_mock, _variant_keys(uploaded)[0])
    assert db.session.get(File, uploaded["id"]).private is False


def test_turning_the_setting_off_moves_files_back(client, user_token, moderator_token, s3_mock, monkeypatch):
    uploaded = _secret_topo_image(client, user_token, moderator_token)
    sync_file_privacy()
    monkeypatch.setitem(current_app.config, "S3_PRIVATE_SECRET_FILES", False)

    assert sync_file_privacy() == (0, 1)
    assert _exists(s3_mock, _variant_keys(uploaded)[0])


def test_interrupted_move_is_finished_by_the_next_run(client, user_token, moderator_token, s3_mock):
    uploaded = _secret_topo_image(client, user_token, moderator_token)
    keys = _variant_keys(uploaded)
    # As if a run stopped after it moved the objects, before it stored the flag.
    for key in keys:
        s3_mock.copy_object(Bucket=_bucket(), Key=PRIVATE_PREFIX + key, CopySource={"Bucket": _bucket(), "Key": key})
        s3_mock.delete_object(Bucket=_bucket(), Key=key)

    assert sync_file_privacy() == (1, 0)
    assert all(_exists(s3_mock, PRIVATE_PREFIX + key) for key in keys)
    assert db.session.get(File, uploaded["id"]).private is True


def test_deleting_a_private_file_removes_its_objects(client, user_token, moderator_token, s3_mock):
    uploaded = _secret_topo_image(client, user_token, moderator_token)
    keys = _variant_keys(uploaded)
    sync_file_privacy()

    db.session.execute(db.text("DELETE FROM topo_images WHERE file_id = :id"), {"id": uploaded["id"]})
    db.session.delete(db.session.get(File, uploaded["id"]))
    db.session.commit()

    assert not any(_exists(s3_mock, PRIVATE_PREFIX + key) for key in keys)


def test_private_image_can_still_be_transformed(client, user_token, moderator_token, s3_mock):
    uploaded = _secret_topo_image(client, user_token, moderator_token)
    sync_file_privacy()

    rv = client.post(f"/api/files/{uploaded['id']}/transform", token=user_token, json={"rotation": 90, "crop": None})
    assert rv.status_code == 201
    assert rv.json["width"] == uploaded["height"]


class _AnonymousClient:
    def __init__(self, status):
        self.status = status

    def get_object(self, **kwargs):
        if self.status == 200:
            return {"Body": io.BytesIO(b"probe")}
        raise ClientError(
            {"Error": {"Code": str(self.status)}, "ResponseMetadata": {"HTTPStatusCode": self.status}}, "GetObject"
        )


@pytest.mark.parametrize("status,protected", [(403, True), (401, True), (200, False), (404, False), (500, False)])
def test_prefix_counts_as_protected_only_when_anonymous_read_is_refused(s3_mock, monkeypatch, status, protected):
    monkeypatch.setattr("uploader.private_storage._anonymous_client", lambda: _AnonymousClient(status))
    assert private_prefix_is_protected() is protected
