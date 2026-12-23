import uuid

from models.enums.notification_type_enum import NotificationTypeEnum
from models.line import Line
from models.notification import Notification
from models.user import User
from util.user_mentions import added_user_mention_ids, user_mention_ids


def _mention_button(mention_type: str, mention_id, label: str = "Someone") -> str:
    return (
        f'<p>Hey <button type="button" data-mention-type="{mention_type}" '
        f'data-mention-id="{mention_id}">{label}</button></p>'
    )


def test_user_mention_ids_reads_user_buttons_only():
    user_id = uuid.UUID("22222222-2222-4222-8222-222222222222")
    html = (
        _mention_button("user", user_id, "Ada")
        + '<button data-mention-id="33333333-3333-4333-8333-333333333333" data-mention-type="user">Bea</button>'
        + _mention_button("line", "11111111-1111-4111-8111-111111111111", "Vessel")
        + '<button data-mention-type="user" data-mention-id="not-a-uuid">Nope</button>'
    )

    assert user_mention_ids(html) == {
        user_id,
        uuid.UUID("33333333-3333-4333-8333-333333333333"),
    }
    assert user_mention_ids(None) == set()
    assert user_mention_ids("mail me at ada@example.com") == set()


def test_added_user_mention_ids_unions_every_field():
    kept = uuid.UUID("22222222-2222-4222-8222-222222222222")
    added = uuid.UUID("33333333-3333-4333-8333-333333333333")
    assert added_user_mention_ids(
        [_mention_button("user", kept, "Ada"), ""],
        [_mention_button("user", kept, "Ada"), _mention_button("user", added, "Bea")],
    ) == {added}


def _mention_notes(user_id, entity_id):
    return Notification.query.filter_by(
        user_id=user_id,
        type=NotificationTypeEnum.USER_MENTION,
        entity_type="comment",
        entity_id=entity_id,
    ).all()


def test_comment_mention_notifies_the_other_user_once(client, admin_token, member_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    moderator = User.find_by_email("moderator@localcrag.invalid.org")
    line_id = Line.get_id_by_slug("the-vessel")
    created = client.post(
        "/api/comments",
        token=admin_token,
        json={
            "message": _mention_button("user", member.id, "Member"),
            "objectType": "Line",
            "objectId": str(line_id),
            "parentId": None,
        },
    )
    assert created.status_code == 201, created.text
    comment_id = created.json["id"]

    notes = _mention_notes(member.id, comment_id)
    assert len(notes) == 1
    assert notes[0].actor_id == User.find_by_email("admin@localcrag.invalid.org").id

    listed = client.get("/api/account/notifications?include_dismissed=1", token=member_token)
    assert listed.status_code == 200, listed.text
    mention = next(item for item in listed.json["items"] if item["id"] == str(notes[0].id))
    assert mention["type"] == "user_mention"
    assert mention["properties"]["subject"]["topicName"] == "The Vessel"
    assert mention["actionLink"] == f"/topo/brione/pampelmousse/shark-attack/the-vessel/comments#{comment_id}"

    edited = client.put(
        f"/api/comments/{comment_id}",
        token=admin_token,
        json={"message": _mention_button("user", member.id, "Member") + "<p>Still there</p>"},
    )
    assert edited.status_code == 201 or edited.status_code == 200, edited.text
    assert len(_mention_notes(member.id, comment_id)) == 1

    added = client.put(
        f"/api/comments/{comment_id}",
        token=admin_token,
        json={
            "message": _mention_button("user", member.id, "Member")
            + _mention_button("user", moderator.id, "Moderator"),
        },
    )
    assert added.status_code == 200, added.text
    assert len(_mention_notes(member.id, comment_id)) == 1
    assert len(_mention_notes(moderator.id, comment_id)) == 1


def test_mentioning_yourself_does_not_notify(client, member_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    line_id = Line.get_id_by_slug("the-vessel")
    created = client.post(
        "/api/comments",
        token=member_token,
        json={
            "message": _mention_button("user", member.id, "Me"),
            "objectType": "Line",
            "objectId": str(line_id),
            "parentId": None,
        },
    )
    assert created.status_code == 201, created.text
    assert _mention_notes(member.id, created.json["id"]) == []


def test_unknown_user_mention_is_saved_without_a_notification(client, member_token):
    line_id = Line.get_id_by_slug("the-vessel")
    missing_id = "44444444-4444-4444-8444-444444444444"
    created = client.post(
        "/api/comments",
        token=member_token,
        json={
            "message": _mention_button("user", missing_id, "Ghost"),
            "objectType": "Line",
            "objectId": str(line_id),
            "parentId": None,
        },
    )
    assert created.status_code == 201, created.text
    assert missing_id in created.json["message"]
    assert (
        Notification.query.filter_by(
            type=NotificationTypeEnum.USER_MENTION,
            entity_id=created.json["id"],
        ).count()
        == 0
    )


def test_mention_in_two_fields_notifies_once(client, admin_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    button = _mention_button("user", member.id, "Member")
    saved = client.put(
        "/api/region",
        token=admin_token,
        json={
            "name": "Ticino",
            "description": button,
            "rules": button,
            "rulesTitle": None,
            "image": None,
        },
    )
    assert saved.status_code == 200, saved.text
    assert (
        Notification.query.filter_by(
            user_id=member.id,
            type=NotificationTypeEnum.USER_MENTION,
            entity_type="region",
        ).count()
        == 1
    )

    moved = client.put(
        "/api/region",
        token=admin_token,
        json={
            "name": "Ticino",
            "description": "<p>No mention here</p>",
            "rules": button,
            "rulesTitle": None,
            "image": None,
        },
    )
    assert moved.status_code == 200, moved.text
    assert (
        Notification.query.filter_by(
            user_id=member.id,
            type=NotificationTypeEnum.USER_MENTION,
            entity_type="region",
        ).count()
        == 1
    )


def test_removing_and_re_adding_a_comment_mention_does_not_notify_again(client, admin_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    line_id = Line.get_id_by_slug("the-vessel")
    button = _mention_button("user", member.id, "Member")
    created = client.post(
        "/api/comments",
        token=admin_token,
        json={"message": button, "objectType": "Line", "objectId": str(line_id), "parentId": None},
    )
    assert created.status_code == 201, created.text
    comment_id = created.json["id"]
    assert len(_mention_notes(member.id, comment_id)) == 1

    for message in ["<p>Nobody here</p>", button, "<p>Gone again</p>", button + "<p>Back</p>"]:
        edited = client.put(f"/api/comments/{comment_id}", token=admin_token, json={"message": message})
        assert edited.status_code == 200, edited.text

    assert len(_mention_notes(member.id, comment_id)) == 1


def test_removing_and_re_adding_a_mention_in_other_texts_does_not_notify_again(client, admin_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    button = _mention_button("user", member.id, "Member")

    def save_region(description):
        saved = client.put(
            "/api/region",
            token=admin_token,
            json={"name": "Ticino", "description": description, "rules": None, "rulesTitle": None, "image": None},
        )
        assert saved.status_code == 200, saved.text

    for description in [button, "<p>No mention here</p>", button]:
        save_region(description)

    assert (
        Notification.query.filter_by(
            user_id=member.id,
            type=NotificationTypeEnum.USER_MENTION,
            entity_type="region",
        ).count()
        == 1
    )
