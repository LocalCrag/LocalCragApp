"""Error and edge paths of uploader/file_storage.py and uploader/image_gps.py."""

import logging
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from flask import current_app

from uploader import file_storage
from uploader.file_storage import (
    delete_storage_keys,
    delete_unreferenced_storage_objects,
    discard_storage_keys,
    discard_stored_files,
    object_sizes_in_bucket,
    object_storage_configured,
    referenced_storage_keys,
    storage_keys_for_deleted_file,
    stored_bytes_for_file,
    thumbnail_storage_key,
)
from uploader.image_gps import (
    _component,
    _direction,
    _dms_to_decimal,
    extract_gps_from_image,
)


@pytest.fixture
def s3_config():
    keys = ("S3_BUCKET", "S3_ENDPOINT")
    previous = {key: current_app.config.get(key) for key in keys}
    yield current_app.config
    current_app.config.update(previous)


@pytest.fixture
def fake_s3():
    client = MagicMock()
    client.delete_objects.return_value = {}
    with patch("uploader.file_storage.get_s3_client", return_value=client):
        yield client


# file_storage


def test_thumbnail_key_of_a_name_without_extension():
    assert thumbnail_storage_key("README", "m") == "README_m"


def test_referenced_keys_skip_rows_without_filename_and_read_objects():
    rows = [
        {"filename": None, "thumbnail_xs": True},
        {"filename": "", "thumbnail_xs": True},
        SimpleNamespace(
            filename="a.png", thumbnail_xs=False, thumbnail_s=True, thumbnail_m=False, thumbnail_l=False, thumbnail_xl=0
        ),
    ]

    assert referenced_storage_keys(rows) == {"a.png", "a_s.png"}


@pytest.mark.parametrize("filename", [None, ""])
def test_deleted_file_without_filename_has_no_keys(filename):
    assert storage_keys_for_deleted_file(filename) == set()


@pytest.mark.parametrize("keys", [[], [None, ""]])
def test_deleting_no_keys_does_not_call_storage(client, fake_s3, keys):
    assert delete_storage_keys(keys) == 0
    fake_s3.delete_objects.assert_not_called()


def test_deleting_keys_without_a_bucket_is_an_error(client, s3_config, fake_s3):
    s3_config["S3_BUCKET"] = ""

    with pytest.raises(RuntimeError, match="S3_BUCKET is not configured."):
        delete_storage_keys(["a.png"])

    fake_s3.delete_objects.assert_not_called()


def test_deleting_keys_reports_storage_errors(client, fake_s3):
    fake_s3.delete_objects.return_value = {
        "Errors": [{"Key": "a.png", "Code": "AccessDenied"}, {"Key": "b.png", "Code": "InternalError"}]
    }

    with pytest.raises(RuntimeError, match=r"Failed to delete storage objects: a.png \(AccessDenied\), b.png"):
        delete_storage_keys(["a.png", "b.png"])


def test_deleting_keys_batches_and_removes_duplicates(client, fake_s3):
    keys = [f"key-{index}" for index in range(1500)] + ["key-0", "key-1"]

    assert delete_storage_keys(keys) == 1500

    batches = [call.kwargs["Delete"]["Objects"] for call in fake_s3.delete_objects.call_args_list]
    assert [len(batch) for batch in batches] == [1000, 500]
    assert batches[0][0] == {"Key": "key-0"}
    assert batches[1][-1] == {"Key": "key-1499"}
    assert all(call.kwargs["Delete"]["Quiet"] is True for call in fake_s3.delete_objects.call_args_list)


def test_discarding_keys_logs_a_failed_delete(client, fake_s3, caplog):
    fake_s3.delete_objects.side_effect = RuntimeError("storage down")

    with caplog.at_level(logging.ERROR, logger=file_storage.logger.name):
        discard_storage_keys(["a.png"])

    assert "Could not remove the objects of a failed upload." in caplog.text


def test_discarding_stored_files_removes_every_variant(client, fake_s3):
    files = [SimpleNamespace(filename="a.jpeg"), SimpleNamespace(filename=None), object()]

    discard_stored_files(files)

    [call] = fake_s3.delete_objects.call_args_list
    deleted = {item["Key"] for item in call.kwargs["Delete"]["Objects"]}
    assert deleted == storage_keys_for_deleted_file("a.jpeg")


@pytest.mark.parametrize(
    "bucket,endpoint,configured",
    [("bucket", "http://s3", True), ("bucket", "", False), ("", "http://s3", False), (None, None, False)],
)
def test_object_storage_configured_needs_bucket_and_endpoint(client, s3_config, bucket, endpoint, configured):
    s3_config["S3_BUCKET"] = bucket
    s3_config["S3_ENDPOINT"] = endpoint

    assert object_storage_configured() is configured


def test_orphan_cleanup_without_a_bucket_is_skipped(client, s3_config, fake_s3, caplog):
    s3_config["S3_BUCKET"] = None

    with caplog.at_level(logging.WARNING, logger=file_storage.logger.name):
        assert delete_unreferenced_storage_objects(set()) == 0

    fake_s3.get_paginator.assert_not_called()
    assert "S3_BUCKET is not configured" in caplog.text


def test_object_sizes_cover_every_page(client, fake_s3):
    fake_s3.get_paginator.return_value.paginate.return_value = [
        {"Contents": [{"Key": "a.png", "Size": 10}, {"Key": "a_xs.png", "Size": "2"}]},
        {},
        {"Contents": [{"Key": "b.png", "Size": 7}]},
    ]

    assert object_sizes_in_bucket() == {"a.png": 10, "a_xs.png": 2, "b.png": 7}
    fake_s3.get_paginator.assert_called_once_with("list_objects_v2")


def test_object_sizes_against_the_mocked_bucket(client, s3_mock):
    bucket = current_app.config["S3_BUCKET"]
    s3_mock.put_object(Bucket=bucket, Key="sized.png", Body=b"12345")

    assert object_sizes_in_bucket() == {"sized.png": 5}


@pytest.mark.parametrize(
    "filename,flags,expected",
    [
        (None, {"thumbnail_xs": True}, 0),
        ("", {}, 0),
        ("a.png", {}, 100),
        ("a.png", {"thumbnail_xs": True, "thumbnail_m": True}, 111),
        ("a.png", {"thumbnail_l": True}, 100),
        ("missing.png", {"thumbnail_xs": True}, 0),
    ],
)
def test_stored_bytes_count_only_flagged_variants(filename, flags, expected):
    sizes = {"a.png": 100, "a_xs.png": 1, "a_m.png": 10, "a_xl.png": 1000}

    assert stored_bytes_for_file(sizes, filename, flags) == expected


# image_gps


@pytest.mark.parametrize(
    "ref,expected",
    [(None, ""), (b"S\x00", "S"), ("w", "W"), ("\x00 n ", "N"), ("", ""), ("North", "N")],
)
def test_direction_reads_the_first_letter(ref, expected):
    assert _direction(ref) == expected


@pytest.mark.parametrize(
    "value,expected",
    [
        ((1, 0), None),
        ((3, 2), 1.5),
        (("a", 1), None),
        (None, None),
        ("not a number", None),
        (float("inf"), None),
        (float("-inf"), None),
        (float("nan"), None),
        ((1, 2, 3), None),
        (7, 7.0),
    ],
)
def test_component_rejects_unusable_values(value, expected):
    assert _component(value) == expected


@pytest.mark.parametrize("dms", [None, 5, (1, 2), ()])
def test_dms_that_is_not_three_values_is_no_coordinate(dms):
    assert _dms_to_decimal(dms, "N") is None


def test_dms_with_a_bad_component_is_no_coordinate():
    assert _dms_to_decimal((1, (1, 0), 0), "N") is None


@pytest.mark.parametrize("ref,sign", [("N", 1), ("S", -1), ("E", 1), ("W", -1), (None, 1)])
def test_dms_sign_follows_the_reference(ref, sign):
    assert _dms_to_decimal((10, 30, 0), ref) == sign * 10.5


class _Exif:
    def __init__(self, gps, truthy=True):
        self._gps = gps
        self._truthy = truthy

    def __bool__(self):
        return self._truthy

    def get_ifd(self, _marker):
        if isinstance(self._gps, Exception):
            raise self._gps
        return self._gps


class _Image:
    def __init__(self, exif):
        self._exif = exif

    def getexif(self):
        if isinstance(self._exif, Exception):
            raise self._exif
        return self._exif


_VALID = {1: "N", 2: (47, 0, 0), 3: "E", 4: (8, 30, 0)}


@pytest.mark.parametrize(
    "image",
    [
        _Image(_Exif({}, truthy=False)),
        _Image(_Exif({})),
        _Image(_Exif({**_VALID, 2: None})),
        _Image(_Exif({**_VALID, 4: (8, "x", 0)})),
        _Image(_Exif({**_VALID, 2: (91, 0, 0)})),
        _Image(_Exif({**_VALID, 4: (181, 0, 0)})),
        _Image(_Exif({**_VALID, 3: "W", 4: (180, 0, 1)})),
        _Image(_Exif(KeyError("no gps ifd"))),
        _Image(OSError("broken exif")),
    ],
    ids=[
        "no-exif",
        "no-gps",
        "missing-latitude",
        "bad-longitude",
        "latitude-out-of-range",
        "longitude-out-of-range",
        "west-out-of-range",
        "gps-ifd-error",
        "exif-error",
    ],
)
def test_unusable_gps_gives_no_coordinates(image):
    assert extract_gps_from_image(image) == (None, None)


def test_southern_and_western_coordinates_are_negative():
    image = _Image(_Exif({1: "S", 2: (33, 52, 0), 3: "W", 4: (151, 12, 36)}))

    lat, lng = extract_gps_from_image(image)

    assert lat == pytest.approx(-(33 + 52 / 60))
    assert lng == pytest.approx(-(151 + 12 / 60 + 36 / 3600))


@pytest.mark.parametrize(
    "markers,expected",
    [
        ({"GPS": 0x8825}, (47.0, 8.5)),
        ({}, (None, None)),
    ],
    ids=["older-pillow-name", "no-gps-marker"],
)
def test_gps_ifd_marker_across_pillow_versions(markers, expected):
    """Pillow 11 names the marker GPSInfo, older releases GPS. Without either there is no GPS."""
    fake_ifd = SimpleNamespace(**markers)
    with patch("uploader.image_gps.IFD", fake_ifd):
        assert extract_gps_from_image(_Image(_Exif(_VALID))) == expected
