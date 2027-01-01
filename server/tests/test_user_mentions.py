import uuid

from flask import current_app

from extensions import db
from models.enums.notification_type_enum import NotificationTypeEnum
from models.file import File
from models.line import Line
from models.notification import Notification
from models.user import User
from tests.test_line_resources import _boulder_line_payload
from util.rate_limit import reset_mail_rate_limits
from util.user_mentions import (
    MENTION_NOTIFICATION_MAX,
    added_user_mention_ids,
    user_mention_ids,
)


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


def _extra_users(count: int) -> list[User]:
    users = []
    for index in range(count):
        user = User()
        user.email = f"mentioned-{index}@localcrag.invalid.org"
        user.firstname = "Mentioned"
        user.lastname = str(index)
        user.slug = f"mentioned-{index}"
        user.password = "unused"
        db.session.add(user)
        users.append(user)
    db.session.commit()
    return users


def _mentions(users) -> str:
    return "".join(_mention_button("user", user.id, user.lastname) for user in users)


def _mentions_by_id(user_ids) -> str:
    return "".join(_mention_button("user", user_id) for user_id in user_ids)


def _post_comment(client, token, message: str):
    return client.post(
        "/api/comments",
        token=token,
        json={"message": message, "objectType": "Line", "objectId": str(Line.get_id_by_slug("the-vessel"))},
    )


def _mention_count(actor: User) -> int:
    return Notification.query.filter_by(type=NotificationTypeEnum.USER_MENTION, actor_id=actor.id).count()


def test_mention_notifications_are_limited_per_author_and_hour(client, member_token, user_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    other = User.find_by_email("user@localcrag.invalid.org")
    users = _extra_users(MENTION_NOTIFICATION_MAX + 4)
    current_app.config["RATE_LIMIT_ENABLED"] = True
    try:
        # 8 + 8 + 8 = 24 notifications, all inside the budget of 30.
        for batch in (users[0:8], users[8:16], users[16:24]):
            assert _post_comment(client, member_token, _mentions(batch)).status_code == 201
        assert _mention_count(member) == 24

        # 10 more mentions, but only 6 fit. The comment is saved with all of its mentions.
        over = _post_comment(client, member_token, _mentions(users[24:34]))
        assert over.status_code == 201, over.text
        assert all(str(user.id) in over.json["message"] for user in users[24:34])
        assert _mention_count(member) == MENTION_NOTIFICATION_MAX

        # Nothing is left: a new comment and an edit that adds a mention are saved without notifying.
        assert _post_comment(client, member_token, _mentions(users[:1])).status_code == 201
        edited = client.put(
            f"/api/comments/{over.json['id']}",
            token=member_token,
            json={"message": _mentions(users[24:33] + users[5:6])},
        )
        assert edited.status_code == 200, edited.text
        assert _mention_count(member) == MENTION_NOTIFICATION_MAX

        # The budget is per author.
        assert _post_comment(client, user_token, _mentions(users[:3])).status_code == 201
        assert _mention_count(other) == 3
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_mentions_kept_by_an_edit_do_not_use_the_budget(client, member_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    users = _extra_users(MENTION_NOTIFICATION_MAX)
    current_app.config["RATE_LIMIT_ENABLED"] = True
    try:
        created = _post_comment(client, member_token, _mentions(users[:10]))
        assert created.status_code == 201, created.text
        # Three edits keep the ten mentions; none of them counts again.
        for index in range(3):
            edited = client.put(
                f"/api/comments/{created.json['id']}",
                token=member_token,
                json={"message": _mentions(users[:10]) + f"<p>Edit {index}</p>"},
            )
            assert edited.status_code == 200, edited.text
        assert _mention_count(member) == 10

        # 20 units are left, so two more comments with ten new users each notify everyone.
        assert _post_comment(client, member_token, _mentions(users[10:20])).status_code == 201
        assert _post_comment(client, member_token, _mentions(users[20:30])).status_code == 201
        assert _mention_count(member) == MENTION_NOTIFICATION_MAX
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_moderators_are_exempt_from_the_mention_budget(client, moderator_token):
    moderator = User.find_by_email("moderator@localcrag.invalid.org")
    users = _extra_users(MENTION_NOTIFICATION_MAX + 10)
    current_app.config["RATE_LIMIT_ENABLED"] = True
    try:
        for batch in (users[0:10], users[10:20], users[20:30], users[30:40]):
            assert _post_comment(client, moderator_token, _mentions(batch)).status_code == 201
        assert _mention_count(moderator) == MENTION_NOTIFICATION_MAX + 10
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def _entity_mention_notes(user_id, entity_type, entity_id):
    return Notification.query.filter_by(
        user_id=user_id,
        type=NotificationTypeEnum.USER_MENTION,
        entity_type=entity_type,
        entity_id=entity_id,
    ).all()


def _create_draft_line_with_mentions(client, token, description: str):
    payload = _boulder_line_payload("Mentioning Draft", 10)
    payload["description"] = description
    created = client.post("/api/areas/shark-attack/lines", token=token, json=payload)
    assert created.status_code == 201, created.text
    assert created.json["publicationStatus"] == "draft"
    return created.json


def test_mentions_in_a_draft_line_notify_when_it_is_published(client, member_token, admin_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    user = User.find_by_email("user@localcrag.invalid.org")
    moderator = User.find_by_email("moderator@localcrag.invalid.org")
    draft = _create_draft_line_with_mentions(client, member_token, _mentions_by_id([member.id, user.id, moderator.id]))

    # The draft is hidden from the user. The moderator can open it and is notified right away.
    assert _entity_mention_notes(user.id, "line", draft["id"]) == []
    assert len(_entity_mention_notes(moderator.id, "line", draft["id"])) == 1

    published = client.post(f"/api/lines/{draft['slug']}/publish", token=admin_token, json={"message": None})
    assert published.status_code == 200, published.text

    notes = _entity_mention_notes(user.id, "line", draft["id"])
    assert len(notes) == 1
    assert notes[0].actor_id == member.id
    assert len(_entity_mention_notes(moderator.id, "line", draft["id"])) == 1
    assert _entity_mention_notes(member.id, "line", draft["id"]) == []


def test_mentions_in_a_rejected_draft_line_never_notify(client, member_token, admin_token):
    user = User.find_by_email("user@localcrag.invalid.org")
    draft = _create_draft_line_with_mentions(client, member_token, _mentions_by_id([user.id]))

    rejected = client.post(f"/api/lines/{draft['slug']}/reject", token=admin_token, json={"message": None})
    assert rejected.status_code == 204, rejected.text

    assert _entity_mention_notes(user.id, "line", draft["id"]) == []


def test_mentions_in_a_draft_topo_image_notify_when_it_is_published(client, member_token, admin_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    user = User.find_by_email("user@localcrag.invalid.org")
    created = client.post(
        "/api/areas/shark-attack/topo-images",
        token=member_token,
        json={
            "image": str(File.query.first().id),
            "title": "Draft wall",
            "description": _mentions_by_id([user.id]),
            "mapMarkers": [],
        },
    )
    assert created.status_code == 201, created.text
    assert created.json["publicationStatus"] == "draft"
    image_id = created.json["id"]
    assert _entity_mention_notes(user.id, "topo_image", image_id) == []

    published = client.post(f"/api/topo-images/{image_id}/publish", token=admin_token, json={"message": None})
    assert published.status_code == 200, published.text

    notes = _entity_mention_notes(user.id, "topo_image", image_id)
    assert len(notes) == 1
    assert notes[0].actor_id == member.id


def test_mentions_of_a_published_draft_use_the_budget_of_its_author(client, member_token, admin_token):
    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        member = User.find_by_email("member@localcrag.invalid.org")
        users = _extra_users(MENTION_NOTIFICATION_MAX + 4)
        draft = _create_draft_line_with_mentions(client, member_token, _mentions(users))
        assert _mention_count(member) == 0

        published = client.post(f"/api/lines/{draft['slug']}/publish", token=admin_token, json={"message": None})
        assert published.status_code == 200, published.text

        assert _mention_count(member) == MENTION_NOTIFICATION_MAX
        assert _mention_count(User.find_by_email("admin@localcrag.invalid.org")) == 0
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()
