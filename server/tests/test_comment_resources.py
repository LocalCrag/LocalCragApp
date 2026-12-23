from collections import namedtuple
from datetime import timedelta

from flask import current_app

from extensions import db
from i18n.notification_digest_mail import notification_digest_mail
from models.area import Area
from models.ascent import Ascent
from models.comment import Comment
from models.enums.notification_type_enum import NotificationTypeEnum
from models.enums.publication_status_enum import PublicationStatusEnum
from models.line import Line
from models.notification import Notification
from models.post import Post
from models.session import Session
from models.user import User
from resources.comment_resources import (
    COMMENT_CREATE_MAX,
    COMMENT_MAX_USER_MENTIONS,
    COMMENT_UPDATE_MAX,
)
from tests.test_suggestions import _create_draft_line
from util.notification_digest_builder import build_digest_items
from util.rate_limit import reset_mail_rate_limits

TestAuth = namedtuple("TestAuth", ["session_id", "csrf_token"])


def test_create_comment_strips_formatting_and_keeps_a_mention(client, member_token):
    line_id = Line.get_id_by_slug("the-vessel")
    payload = {
        "message": (
            '<p>See <strong>this</strong> <button type="button" '
            'data-mention-type="line" data-mention-id="11111111-1111-4111-8111-111111111111">'
            "Vessel</button><script>alert(1)</script></p>"
        ),
        "objectType": "Line",
        "objectId": str(line_id),
        "parentId": None,
    }
    rv = client.post("/api/comments", token=member_token, json=payload)
    assert rv.status_code == 201, rv.text
    message = rv.json["message"]
    assert "<strong>" not in message
    assert "<script>" not in message
    assert "alert" not in message
    assert "See this " in message
    assert 'data-mention-id="11111111-1111-4111-8111-111111111111"' in message


def _message_mentioning_users(count):
    import uuid

    buttons = "".join(
        f'<button type="button" data-mention-type="user" data-mention-id="{uuid.uuid4()}">x</button>'
        for _ in range(count)
    )
    return f"<p>{buttons}</p>"


def test_comment_cannot_mention_more_users_than_the_cap(client, member_token):
    line_id = Line.get_id_by_slug("the-vessel")
    payload = {
        "message": _message_mentioning_users(COMMENT_MAX_USER_MENTIONS + 1),
        "objectType": "Line",
        "objectId": str(line_id),
        "parentId": None,
    }

    rejected = client.post("/api/comments", token=member_token, json=payload)
    assert rejected.status_code == 400
    assert rejected.json["message"] == "TOO_MANY_MENTIONS"
    assert rejected.json["extras"] == COMMENT_MAX_USER_MENTIONS

    payload["message"] = _message_mentioning_users(COMMENT_MAX_USER_MENTIONS)
    accepted = client.post("/api/comments", token=member_token, json=payload)
    assert accepted.status_code == 201, accepted.text

    edited = client.put(
        f"/api/comments/{accepted.json['id']}",
        token=member_token,
        json={"message": _message_mentioning_users(COMMENT_MAX_USER_MENTIONS + 1)},
    )
    assert edited.status_code == 400
    assert edited.json["message"] == "TOO_MANY_MENTIONS"


def test_create_comment_on_line(client, member_token):
    line_id = Line.get_id_by_slug("the-vessel")
    payload = {
        "message": "Nice climb!",
        "objectType": "Line",
        "objectId": str(line_id),
        "parentId": None,
    }
    rv = client.post("/api/comments", token=member_token, json=payload)
    assert rv.status_code == 201
    res = rv.json
    assert res["message"] == "Nice climb!"
    assert res.get("createdBy") is not None
    assert "avatar" in res["createdBy"]
    assert res.get("rootId") is None
    assert res.get("isDeleted") in (False, None)


def test_reply_to_comment(client, member_token):
    line_id = Line.get_id_by_slug("the-vessel")
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Parent", "objectType": "Line", "objectId": str(line_id)},
    )
    assert rv.status_code == 201
    parent_id = rv.json["id"]

    rv = client.post(
        "/api/comments",
        token=member_token,
        json={
            "message": "Child",
            "objectType": "Line",
            "objectId": str(line_id),
            "parentId": parent_id,
        },
    )
    assert rv.status_code == 201
    res = rv.json
    assert res["parentId"] == parent_id
    assert res.get("rootId") == parent_id
    assert res.get("isDeleted") in (False, None)


def test_update_and_delete_comment(client, member_token):
    line_id = Line.get_id_by_slug("the-vessel")
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Edit me", "objectType": "Line", "objectId": str(line_id)},
    )
    assert rv.status_code == 201
    comment_id = rv.json["id"]

    rv = client.put(f"/api/comments/{comment_id}", token=member_token, json={"message": "Edited"})
    assert rv.status_code == 200
    assert rv.json["message"] == "Edited"

    rv = client.delete(f"/api/comments/{comment_id}", token=member_token)
    assert rv.status_code == 204


def test_create_comment_on_post(client, member_token):
    post_id = Post.get_id_by_slug("my-first-post")
    payload = {
        "message": "Nice article!",
        "objectType": "Post",
        "objectId": str(post_id),
        "parentId": None,
    }
    rv = client.post("/api/comments", token=member_token, json=payload)
    assert rv.status_code == 201
    res = rv.json
    assert res["message"] == "Nice article!"
    assert res.get("createdBy") is not None


def test_get_comments_for_post(client, member_token):
    post_id = Post.get_id_by_slug("new-boulders-in-brione")
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "On topic", "objectType": "Post", "objectId": str(post_id)},
    )
    assert rv.status_code == 201

    rv = client.get(f"/api/comments?object-type=Post&object-id={post_id}&page=1&per-page=100")
    assert rv.status_code == 200
    assert "items" in rv.json
    assert len(rv.json["items"]) >= 1
    assert rv.json["items"][0]["message"] == "On topic"


def test_create_and_list_comment_on_ascent(client, member_token):
    ascent = Ascent.query.first()
    ascent_id = str(ascent.id)
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Nice tick!", "objectType": "Ascent", "objectId": ascent_id},
    )
    assert rv.status_code == 201
    root_id = rv.json["id"]

    rv = client.post(
        "/api/comments",
        token=member_token,
        json={
            "message": "Agree!",
            "objectType": "Ascent",
            "objectId": ascent_id,
            "parentId": root_id,
        },
    )
    assert rv.status_code == 201

    rv = client.get(f"/api/comments?object-type=Ascent&object-id={ascent_id}&page=1&per-page=100")
    assert rv.status_code == 200
    assert len(rv.json["items"]) == 1
    assert rv.json["items"][0]["message"] == "Nice tick!"
    assert rv.json["items"][0]["replyCount"] == 1

    rv = client.get("/api/ascents?page=1")
    assert rv.status_code == 200
    matched = next(item for item in rv.json["items"] if item["id"] == ascent_id)
    assert matched["commentCount"] == 2


def test_get_comments_for_line(client):
    line_id = Line.get_id_by_slug("the-vessel")
    rv = client.get(f"/api/comments?object-type=Line&object-id={line_id}&page=1&per-page=100")
    assert rv.status_code == 200
    assert "items" in rv.json
    for item in rv.json["items"]:
        assert "reactions" in item
        assert item["reactions"] == []
    if rv.json["items"]:
        assert rv.json["items"][0].get("createdBy") is not None
        assert "avatar" in rv.json["items"][0]["createdBy"]


def test_cascade_delete_comments(client, moderator_token, member_token):
    # create a comment on area fiona and then delete area -> comment should be gone
    rv = client.post(
        "/api/sectors/pampelmousse/areas",
        token=moderator_token,
        json={
            "name": "K-Comment",
            "description": "",
            "shortDescription": "",
            "mapMarkers": [],
            "portraitImage": None,
            "secret": False,
            "condicasterCragId": None,
            "closureSchedules": [],
        },
    )
    assert rv.status_code == 201
    area_id = Area.get_id_by_slug("k-comment")

    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Area comment", "objectType": "Area", "objectId": str(area_id)},
    )
    assert rv.status_code == 201

    rv = client.delete("/api/areas/k-comment", token=moderator_token)
    assert rv.status_code == 204

    # Fetch comments for deleted area -> should be empty
    rv = client.get(f"/api/comments?object-type=Area&object-id={area_id}&page=1&per-page=100")
    assert rv.status_code == 200
    assert rv.json["items"] == []


def test_create_comment_missing_fields_returns_400(client, member_token):
    # Missing objectType and objectId
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Hi"},
    )
    assert rv.status_code == 400


def test_create_comment_invalid_object_type_returns_400(client, member_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Hi", "objectType": "Foo", "objectId": line_id},
    )
    assert rv.status_code == 400


def test_create_comment_empty_message_returns_400(client, member_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "", "objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 400


def test_update_comment_empty_message_returns_400(client, member_token):
    # Create first
    line_id = str(Line.get_id_by_slug("the-vessel"))
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "To edit", "objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 201
    comment_id = rv.json["id"]

    # Update with empty message
    rv = client.put(f"/api/comments/{comment_id}", token=member_token, json={"message": ""})
    assert rv.status_code == 400


def test_reply_mismatched_parent_raises_bad_request(client, member_token):
    # Create a parent on super-spreader
    line_a = str(Line.get_id_by_slug("super-spreader"))
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Parent A", "objectType": "Line", "objectId": line_a},
    )
    assert rv.status_code == 201
    parent_id = rv.json["id"]

    # Try to reply on a different line using parent from A
    line_b = str(Line.get_id_by_slug("the-vessel"))
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={
            "message": "Reply",
            "objectType": "Line",
            "objectId": line_b,
            "parentId": parent_id,
        },
    )
    assert rv.status_code == 400
    assert rv.json["message"] == "Reply must reference the same target object as its parent comment."


def test_create_comment_on_nonexistent_object_returns_404(client, member_token):
    import uuid

    fake_id = str(uuid.uuid4())
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Hi", "objectType": "Line", "objectId": fake_id},
    )
    assert rv.status_code == 404
    from messages.messages import ResponseMessage

    assert rv.json["message"] == ResponseMessage.ENTITY_NOT_FOUND.value


def test_unauthorized_edit_by_other_user_returns_401(client, member_token, user_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    # Create by member
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Mine", "objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 201
    comment_id = rv.json["id"]

    # Try to edit by another user
    rv = client.put(f"/api/comments/{comment_id}", token=user_token, json={"message": "Hacked"})
    assert rv.status_code == 401
    assert rv.json["message"] == "Only the creator can edit the comment."


def test_unauthorized_delete_by_other_user_returns_401(client, member_token, user_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    # Create by member
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Mine", "objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 201
    comment_id = rv.json["id"]

    # Try to delete by another non-moderator user
    rv = client.delete(f"/api/comments/{comment_id}", token=user_token)
    assert rv.status_code == 401
    assert rv.json["message"] == "Only the creator or a moderator can delete the comment."


def test_create_comment_on_secret_area_returns_404_for_non_member(client, moderator_token, user_token):
    # Create a secret area
    rv = client.post(
        "/api/sectors/pampelmousse/areas",
        token=moderator_token,
        json={
            "name": "Secret-Area",
            "description": "",
            "shortDescription": "",
            "mapMarkers": [],
            "portraitImage": None,
            "secret": True,
            "condicasterCragId": None,
            "closureSchedules": [],
        },
    )
    assert rv.status_code == 201
    area_id = str(Area.get_id_by_slug("secret-area"))

    # Try to comment as a non-member (no secret access)
    rv = client.post(
        "/api/comments",
        token=user_token,
        json={"message": "Shh", "objectType": "Area", "objectId": area_id},
    )
    assert rv.status_code == 404
    from messages.messages import ResponseMessage

    assert rv.json["message"] == ResponseMessage.ENTITY_NOT_FOUND.value


def test_create_comment_requires_auth_returns_401(client):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    rv = client.post(
        "/api/comments",
        json={"message": "Hi", "objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 401
    from messages.messages import ResponseMessage

    assert rv.json["message"] == ResponseMessage.UNAUTHORIZED.value


def test_update_comment_not_found_returns_404(client, member_token):
    import uuid

    fake_id = str(uuid.uuid4())
    rv = client.put(f"/api/comments/{fake_id}", token=member_token, json={"message": "X"})
    assert rv.status_code == 404
    from messages.messages import ResponseMessage

    assert rv.json["message"] == ResponseMessage.ENTITY_NOT_FOUND.value


def test_get_only_root_level_comments_and_reply_count(client, member_token):
    # Arrange: create a parent and two replies on the same line
    line_id = str(Line.get_id_by_slug("the-vessel"))
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Root", "objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 201
    parent_id = rv.json["id"]

    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Reply 1", "objectType": "Line", "objectId": line_id, "parentId": parent_id},
    )
    assert rv.status_code == 201

    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Reply 2", "objectType": "Line", "objectId": line_id, "parentId": parent_id},
    )
    assert rv.status_code == 201

    # Act: fetch top-level comments
    rv = client.get(f"/api/comments?object-type=Line&object-id={line_id}&page=1&per-page=100")
    assert rv.status_code == 200
    items = rv.json["items"]

    # Assert: Only root-level comments are returned and replyCount is correct
    assert any(item["id"] == parent_id for item in items)
    parent = next(item for item in items if item["id"] == parent_id)
    assert parent["replyCount"] == 2
    assert parent.get("rootId") is None
    # Ensure no direct child reply appears in the root-level list
    assert not any(item.get("parentId") == parent_id and item["id"] != parent_id for item in items)


def test_get_replies_for_comment(client, member_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Root", "objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 201
    parent_id = rv.json["id"]

    for i in range(2):
        rv = client.post(
            "/api/comments",
            token=member_token,
            json={"message": f"Reply {i+1}", "objectType": "Line", "objectId": line_id, "parentId": parent_id},
        )
        assert rv.status_code == 201

    rv = client.get(f"/api/comments?root-id={parent_id}&page=1&per-page=100")
    assert rv.status_code == 200
    items = rv.json["items"]

    assert len(items) == 2
    assert all(item.get("parentId") == parent_id for item in items)
    assert all(item.get("rootId") == parent_id for item in items)
    assert all("replyCount" not in item for item in items)


def test_reply_to_reply_sets_root_id(client, member_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    # Create root comment
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Root", "objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 201
    root_id = rv.json["id"]
    assert rv.json.get("rootId") is None

    # First reply
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Child", "objectType": "Line", "objectId": line_id, "parentId": root_id},
    )
    assert rv.status_code == 201
    child_id = rv.json["id"]
    assert rv.json.get("rootId") == root_id

    # Reply to the reply
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Grandchild", "objectType": "Line", "objectId": line_id, "parentId": child_id},
    )
    assert rv.status_code == 201
    # Grandchild's rootId still equals the top-level root
    assert rv.json.get("rootId") == root_id


# New tests for soft/hard delete behavior


def test_delete_comment_with_replies_is_soft_deleted(client, member_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    # Create parent and a reply
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Parent to be soft-deleted", "objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 201
    parent_id = rv.json["id"]

    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Reply", "objectType": "Line", "objectId": line_id, "parentId": parent_id},
    )
    assert rv.status_code == 201

    # Delete parent -> should be soft-deleted
    rv = client.delete(f"/api/comments/{parent_id}", token=member_token)
    assert rv.status_code == 204

    # Fetch top-level comments
    rv = client.get(f"/api/comments?object-type=Line&object-id={line_id}&page=1&per-page=100")
    assert rv.status_code == 200
    items = rv.json["items"]
    # Parent should still exist but message cleared and author removed
    parent = next(i for i in items if i["id"] == parent_id)
    assert parent["message"] is None
    assert parent.get("createdBy") is None
    assert parent["isDeleted"] is True
    assert parent["replyCount"] == 1

    # Replies should still be retrievable
    rv = client.get(f"/api/comments?root-id={parent_id}&page=1&per-page=100")
    assert rv.status_code == 200
    assert len(rv.json["items"]) == 1


def test_delete_comment_without_replies_is_hard_deleted(client, member_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "To be hard deleted", "objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 201
    comment_id = rv.json["id"]

    # Delete
    rv = client.delete(f"/api/comments/{comment_id}", token=member_token)
    assert rv.status_code == 204

    # Should not be in top-level list anymore
    rv = client.get(f"/api/comments?object-type=Line&object-id={line_id}&page=1&per-page=100")
    assert rv.status_code == 200
    assert not any(item["id"] == comment_id for item in rv.json["items"])


def test_delete_child_comment_does_not_affect_parent(client, member_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    # Create parent and a reply
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Parent stays", "objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 201
    parent_id = rv.json["id"]

    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Child to delete", "objectType": "Line", "objectId": line_id, "parentId": parent_id},
    )
    assert rv.status_code == 201
    child_id = rv.json["id"]

    # Delete child -> hard delete
    rv = client.delete(f"/api/comments/{child_id}", token=member_token)
    assert rv.status_code == 204

    # Parent should remain and replyCount should be 0 now
    rv = client.get(f"/api/comments?object-type=Line&object-id={line_id}&page=1&per-page=100")
    assert rv.status_code == 200
    parent = next(i for i in rv.json["items"] if i["id"] == parent_id)
    assert parent["replyCount"] == 0


def _comment_notifications(comment_id, notification_type):
    return {
        str(n.user_id)
        for n in Notification.query.filter_by(type=notification_type, entity_type="comment", entity_id=comment_id)
    }


def _admin_ids():
    return {str(u.id) for u in User.query.filter((User.admin.is_(True)) | (User.superadmin.is_(True)))}


def test_admins_get_a_digest_notification_on_new_comment(client, user_token, smtp_mock):
    line_id = Line.get_id_by_slug("the-vessel")
    rv = client.post(
        "/api/comments",
        token=user_token,
        json={"message": "Admin notify", "objectType": "Line", "objectId": str(line_id)},
    )
    assert rv.status_code == 201, rv.text
    # No mail inside the request: admins hear about it in their notification digest.
    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 0
    admin_ids = _admin_ids()
    assert len(admin_ids) >= 2
    assert _comment_notifications(rv.json["id"], NotificationTypeEnum.COMMENT_CREATED) == admin_ids


def test_admin_reply_notifies_parent_author_and_other_admins(client, member_token, smtp_mock):
    line_id = Line.get_id_by_slug("the-vessel")
    member = User.find_by_email("member@localcrag.invalid.org")
    admin = User.find_by_email("admin@localcrag.invalid.org")
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Root", "objectType": "Line", "objectId": str(line_id)},
    )
    assert rv.status_code == 201, rv.text
    root_id = rv.json["id"]

    session = Session.create_for_user(admin, timedelta(days=1))
    db.session.flush()
    admin_token = TestAuth(session_id=session.cookie_value, csrf_token=session.csrf_token)
    reply = client.post(
        "/api/comments",
        token=admin_token,
        json={"message": "Reply", "objectType": "Line", "objectId": str(line_id), "parentId": root_id},
    )
    assert reply.status_code == 201, reply.text

    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 0
    assert _comment_notifications(reply.json["id"], NotificationTypeEnum.COMMENT_REPLY) == {str(member.id)}
    # The replying admin is not told about their own comment.
    assert _comment_notifications(reply.json["id"], NotificationTypeEnum.COMMENT_CREATED) == _admin_ids() - {
        str(admin.id)
    }


def test_reply_to_an_admin_notifies_them_once(client, member_token):
    line_id = Line.get_id_by_slug("the-vessel")
    admin = User.find_by_email("admin@localcrag.invalid.org")
    root = Comment(message="<p>Admin root</p>", object=Line.find_by_id(line_id))
    root.created_by_id = admin.id
    db.session.add(root)
    db.session.commit()

    reply = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Reply", "objectType": "Line", "objectId": str(line_id), "parentId": str(root.id)},
    )
    assert reply.status_code == 201, reply.text
    assert _comment_notifications(reply.json["id"], NotificationTypeEnum.COMMENT_REPLY) == {str(admin.id)}
    assert str(admin.id) not in _comment_notifications(reply.json["id"], NotificationTypeEnum.COMMENT_CREATED)


def test_comment_creation_is_rate_limited_per_author(client, member_token, user_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    body = {"message": "Flood", "objectType": "Line", "objectId": line_id}
    current_app.config["RATE_LIMIT_ENABLED"] = True
    try:
        for _ in range(COMMENT_CREATE_MAX):
            assert client.post("/api/comments", token=member_token, json=body).status_code == 201
        refused = client.post("/api/comments", token=member_token, json=body)
        assert refused.status_code == 429
        assert refused.json["message"] == "TOO_MANY_REQUESTS"
        # The limit is per author, so other users can still comment.
        assert client.post("/api/comments", token=user_token, json=body).status_code == 201
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_comment_editing_is_rate_limited_per_author(client, member_token, user_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    body = {"message": "Original", "objectType": "Line", "objectId": line_id}
    own = client.post("/api/comments", token=member_token, json=body)
    other = client.post("/api/comments", token=user_token, json=body)
    assert own.status_code == 201 and other.status_code == 201
    current_app.config["RATE_LIMIT_ENABLED"] = True
    try:
        for index in range(COMMENT_UPDATE_MAX):
            edited = client.put(
                f"/api/comments/{own.json['id']}", token=member_token, json={"message": f"Edit {index}"}
            )
            assert edited.status_code == 200, edited.text
        refused = client.put(f"/api/comments/{own.json['id']}", token=member_token, json={"message": "One more"})
        assert refused.status_code == 429
        assert refused.json["message"] == "TOO_MANY_REQUESTS"
        # The limit is per author, so other users can still edit their comments.
        assert (
            client.put(f"/api/comments/{other.json['id']}", token=user_token, json={"message": "Fine"}).status_code
            == 200
        )
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_comment_created_digest_row_names_author_and_target(client, user_token):
    line_id = Line.get_id_by_slug("the-vessel")
    rv = client.post(
        "/api/comments",
        token=user_token,
        json={"message": "Digest", "objectType": "Line", "objectId": str(line_id)},
    )
    assert rv.status_code == 201, rv.text
    admin = User.find_by_email("admin@localcrag.invalid.org")
    author = User.find_by_email("user@localcrag.invalid.org")
    notifications = Notification.query.filter_by(user_id=admin.id, type=NotificationTypeEnum.COMMENT_CREATED).all()
    items = build_digest_items(notifications, notification_digest_mail["en"])
    assert len(items) == 1
    row = items[0]["html"]
    assert row.startswith(f"New comment by {author.firstname} {author.lastname} on ")
    assert "The Vessel" in row


def test_reaction_post_put_delete_on_comment(client, member_token, admin_token):
    line_id = Line.get_id_by_slug("the-vessel")
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "React target", "objectType": "Line", "objectId": str(line_id)},
    )
    assert rv.status_code == 201
    comment_id = rv.json["id"]
    assert rv.json.get("reactions") == []

    rv = client.put(
        f"/api/reactions/comment/{comment_id}",
        token=admin_token,
        json={"emoji": "💪"},
    )
    assert rv.status_code == 404

    rv = client.post(
        f"/api/reactions/comment/{comment_id}",
        token=admin_token,
        json={"emoji": "🔥"},
    )
    assert rv.status_code == 201
    assert len(rv.json) == 1
    assert rv.json[0]["emoji"] == "🔥"

    rv = client.get(f"/api/comments?object-type=Line&object-id={line_id}&page=1&per-page=100")
    assert rv.status_code == 200
    item = next(i for i in rv.json["items"] if i["id"] == comment_id)
    assert len(item["reactions"]) == 1
    assert item["reactions"][0]["emoji"] == "🔥"

    rv = client.put(
        f"/api/reactions/comment/{comment_id}",
        token=admin_token,
        json={"emoji": "💪"},
    )
    assert rv.status_code == 200
    assert rv.json[0]["emoji"] == "💪"

    rv = client.delete(f"/api/reactions/comment/{comment_id}", token=admin_token)
    assert rv.status_code == 200
    assert rv.json == []

    rv = client.get(f"/api/comments?object-type=Line&object-id={line_id}&page=1&per-page=100")
    item = next(i for i in rv.json["items"] if i["id"] == comment_id)
    assert item["reactions"] == []


def test_cannot_react_to_own_comment(client, member_token):
    line_id = Line.get_id_by_slug("the-vessel")
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Own comment", "objectType": "Line", "objectId": str(line_id)},
    )
    assert rv.status_code == 201
    comment_id = rv.json["id"]

    rv = client.post(
        f"/api/reactions/comment/{comment_id}",
        token=member_token,
        json={"emoji": "🔥"},
    )
    assert rv.status_code == 400


# Rock explorer access-control tests
# ---------------------------------------------------------------------------
# Rock explorer comments are members-only for both create and list (including
# replies mode), unlike Line/Area/Sector/Crag/Region/Post which stay public
# for listing. See 08-02-PLAN.md.


def _create_rock_explorer_feature():
    from extensions import db
    from models.rock_explorer_feature import RockExplorerFeature

    feature = RockExplorerFeature()
    feature.title = "Comment feature"
    feature.geometry = {"type": "Point", "coordinates": [8.1, 50.2]}
    db.session.add(feature)
    db.session.commit()
    return feature


def test_rock_explorer_member_can_create_comment_on_feature(client, member_token):
    feature = _create_rock_explorer_feature()

    rv = client.post(
        "/api/comments",
        token=member_token,
        json={
            "message": "Feature comment",
            "objectType": "RockExplorerFeature",
            "objectId": str(feature.id),
            "parentId": None,
        },
    )
    assert rv.status_code == 201
    assert rv.json["message"] == "Feature comment"


def test_rock_explorer_non_member_cannot_create_comment(client, user_token):
    feature = _create_rock_explorer_feature()

    rv = client.post(
        "/api/comments",
        token=user_token,
        json={
            "message": "Nope",
            "objectType": "RockExplorerFeature",
            "objectId": str(feature.id),
            "parentId": None,
        },
    )
    assert rv.status_code == 401


def test_rock_explorer_anonymous_cannot_create_comment(client):
    feature = _create_rock_explorer_feature()

    rv = client.post(
        "/api/comments",
        json={
            "message": "Nope",
            "objectType": "RockExplorerFeature",
            "objectId": str(feature.id),
            "parentId": None,
        },
    )
    assert rv.status_code == 401


def test_rock_explorer_member_can_list_comments(client, member_token):
    feature = _create_rock_explorer_feature()

    rv = client.post(
        "/api/comments",
        token=member_token,
        json={
            "message": "Listed comment",
            "objectType": "RockExplorerFeature",
            "objectId": str(feature.id),
            "parentId": None,
        },
    )
    assert rv.status_code == 201
    comment_id = rv.json["id"]

    rv = client.get(
        f"/api/comments?object-type=RockExplorerFeature&object-id={feature.id}&per-page=20",
        token=member_token,
    )
    assert rv.status_code == 200
    assert comment_id in [i["id"] for i in rv.json["items"]]


def test_rock_explorer_non_member_cannot_list_comments(client, member_token, user_token):
    feature = _create_rock_explorer_feature()

    rv = client.post(
        "/api/comments",
        token=member_token,
        json={
            "message": "Listed comment",
            "objectType": "RockExplorerFeature",
            "objectId": str(feature.id),
            "parentId": None,
        },
    )
    assert rv.status_code == 201

    rv = client.get(
        f"/api/comments?object-type=RockExplorerFeature&object-id={feature.id}&per-page=20",
        token=user_token,
    )
    assert rv.status_code == 401


def test_rock_explorer_anonymous_cannot_list_comments(client):
    feature = _create_rock_explorer_feature()

    rv = client.get(f"/api/comments?object-type=RockExplorerFeature&object-id={feature.id}&per-page=20")
    assert rv.status_code == 401


def test_rock_explorer_replies_mode_is_member_gated(client, member_token, user_token):
    feature = _create_rock_explorer_feature()

    rv = client.post(
        "/api/comments",
        token=member_token,
        json={
            "message": "Root",
            "objectType": "RockExplorerFeature",
            "objectId": str(feature.id),
            "parentId": None,
        },
    )
    assert rv.status_code == 201
    root_id = rv.json["id"]

    rv = client.post(
        "/api/comments",
        token=member_token,
        json={
            "message": "Reply",
            "objectType": "RockExplorerFeature",
            "objectId": str(feature.id),
            "parentId": root_id,
        },
    )
    assert rv.status_code == 201

    rv = client.get(f"/api/comments?root-id={root_id}&per-page=20")
    assert rv.status_code == 401

    rv = client.get(f"/api/comments?root-id={root_id}&per-page=20", token=user_token)
    assert rv.status_code == 401

    rv = client.get(f"/api/comments?root-id={root_id}&per-page=20", token=member_token)
    assert rv.status_code == 200
    assert any(item["message"] == "Reply" for item in rv.json["items"])


def test_rock_explorer_gating_does_not_affect_line_comments(client):
    line_id = Line.get_id_by_slug("the-vessel")
    rv = client.get(f"/api/comments?object-type=Line&object-id={line_id}&per-page=20")
    assert rv.status_code == 200


def test_comment_on_hidden_line_matches_line_visibility(client, member_token, user_token, moderator_token):
    created = _create_draft_line(client, member_token, "Comment Visibility")
    assert created.status_code == 201, created.text
    line_id = created.json["id"]
    payload = {"message": "On a draft", "objectType": "Line", "objectId": line_id}

    hidden = client.post("/api/comments", token=user_token, json=payload)
    assert hidden.status_code == 404

    owner = client.post("/api/comments", token=member_token, json=payload)
    assert owner.status_code == 201, owner.text

    moderator = client.post(
        "/api/comments",
        token=moderator_token,
        json={"message": "Moderator note", "objectType": "Line", "objectId": line_id},
    )
    assert moderator.status_code == 201, moderator.text

    line = Line.find_by_id(line_id)
    line.publication_status = PublicationStatusEnum.REJECTED
    db.session.commit()
    rejected = client.post("/api/comments", token=member_token, json=payload)
    assert rejected.status_code == 404


def test_comments_on_hidden_line_are_only_listed_for_viewers_of_the_line(
    client, member_token, user_token, moderator_token
):
    created = _create_draft_line(client, member_token, "Hidden Comment Thread")
    assert created.status_code == 201, created.text
    line_id = created.json["id"]
    root = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Draft note", "objectType": "Line", "objectId": line_id},
    )
    assert root.status_code == 201, root.text
    root_id = root.json["id"]
    reply = client.post(
        "/api/comments",
        token=moderator_token,
        json={"message": "Draft reply", "objectType": "Line", "objectId": line_id, "parentId": root_id},
    )
    assert reply.status_code == 201, reply.text

    top_level_url = f"/api/comments?object-type=Line&object-id={line_id}&per-page=50"
    replies_url = f"/api/comments?root-id={root_id}&per-page=50"

    for token in (None, user_token):
        assert client.get(top_level_url, token=token).status_code == 404
        assert client.get(replies_url, token=token).status_code == 404

    for token in (member_token, moderator_token):
        top_level = client.get(top_level_url, token=token)
        assert top_level.status_code == 200, top_level.text
        assert [c["id"] for c in top_level.json["items"]] == [root_id]
        replies = client.get(replies_url, token=token)
        assert replies.status_code == 200, replies.text
        assert [c["id"] for c in replies.json["items"]] == [reply.json["id"]]

    line = Line.find_by_id(line_id)
    line.publication_status = PublicationStatusEnum.REJECTED
    db.session.commit()
    for token in (None, user_token, member_token, moderator_token):
        assert client.get(top_level_url, token=token).status_code == 404
        assert client.get(replies_url, token=token).status_code == 404

    line.publication_status = PublicationStatusEnum.PUBLISHED
    db.session.commit()
    for token in (None, user_token):
        assert client.get(top_level_url, token=token).status_code == 200
        assert client.get(replies_url, token=token).status_code == 200
