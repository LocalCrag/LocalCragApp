"""GET /api/account/release-notes/<bundle_id>."""

import uuid

import pytest

from extensions import db
from models.enums.release_note_item_type_enum import ReleaseNoteItemTypeEnum
from models.release_note_bundle import ReleaseNoteBundle
from models.release_note_item import ReleaseNoteItem

FIX = ReleaseNoteItemTypeEnum.FIX
FEATURE = ReleaseNoteItemTypeEnum.FEATURE


def _bundle(items):
    bundle = ReleaseNoteBundle()
    db.session.add(bundle)
    db.session.flush()
    for key, note_type in items:
        item = ReleaseNoteItem()
        item.item_key = key
        item.note_type = note_type
        item.bundle_id = bundle.id
        db.session.add(item)
    db.session.commit()
    return bundle


def _url(bundle_id):
    return f"/api/account/release-notes/{bundle_id}"


@pytest.mark.parametrize("token_fixture", ["user_token", "member_token", "moderator_token", "admin_token"])
def test_bundle_lists_features_first_then_fixes_each_sorted_by_key(client, request, token_fixture):
    bundle = _bundle(
        [
            ("rnTestFixB", FIX),
            ("rnTestFeatureB", FEATURE),
            ("rnTestFixA", FIX),
            ("rnTestFeatureA", FEATURE),
        ]
    )

    rv = client.get(_url(bundle.id), token=request.getfixturevalue(token_fixture))

    assert rv.status_code == 200
    assert rv.json["id"] == str(bundle.id)
    assert rv.json["timeCreated"]
    assert rv.json["items"] == [
        {"key": "rnTestFeatureA", "type": "FEATURE"},
        {"key": "rnTestFeatureB", "type": "FEATURE"},
        {"key": "rnTestFixA", "type": "FIX"},
        {"key": "rnTestFixB", "type": "FIX"},
    ]


def test_bundle_without_items_has_an_empty_list(client, member_token):
    bundle = _bundle([])

    rv = client.get(_url(bundle.id), token=member_token)

    assert rv.status_code == 200
    assert rv.json["items"] == []


def test_unknown_bundle_is_not_found(client, member_token):
    rv = client.get(_url(uuid.uuid4()), token=member_token)

    assert rv.status_code == 404


def test_malformed_bundle_id_is_not_found(client, member_token):
    rv = client.get(_url("not-a-uuid"), token=member_token)

    assert rv.status_code == 404


def test_bundle_requires_a_session(client):
    bundle = _bundle([("rnTestAnonymous", FEATURE)])

    rv = client.get(_url(bundle.id))

    assert rv.status_code == 401
    assert "rnTestAnonymous" not in rv.text
