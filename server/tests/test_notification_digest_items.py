"""Rendering of single notification digest rows (util/notification_digest_builder.py)."""

import html
import json
import re
import uuid
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from flask import current_app

from extensions import db
from i18n.notification_digest_mail import notification_digest_mail
from models.admin_message import AdminMessage
from models.area import Area
from models.ascent import Ascent
from models.comment import Comment
from models.crag import Crag
from models.enums.notification_type_enum import NotificationTypeEnum
from models.instance_settings import InstanceSettings
from models.line import Line
from models.moderator_task import ModeratorTask
from models.post import Post
from models.region import Region
from models.scale import Scale
from models.sector import Sector
from models.user import User
from util.app_dates import format_iso_date
from util.notification_digest_builder import (
    _comment_target_label,
    _line_grade_name,
    build_digest_items,
)
from util.notifications import create_notification_for_user

LANGUAGES = sorted(notification_digest_mail)
EN = notification_digest_mail["en"]
TASK_TITLE = '<b>Fix & "check"</b> bolts'
TASK_LINK_PATH = "topo/brione/pampelmousse/shark-attack/the-vessel/moderator-tasks"
TASK_LABEL = "Ticino › Brione › Pampelmousse › Shark Attack › The Vessel"

MODERATOR_TASK_TYPES = [
    (NotificationTypeEnum.MODERATOR_TASK_CREATED, "moderator_task_created_text"),
    (NotificationTypeEnum.MODERATOR_TASK_CREATED_AND_ASSIGNED, "moderator_task_created_and_assigned_text"),
    (NotificationTypeEnum.MODERATOR_TASK_ASSIGNED, "moderator_task_assigned_text"),
    (NotificationTypeEnum.MODERATOR_TASK_COMPLETED, "moderator_task_completed_text"),
]


def _url(path):
    return f"{current_app.config['FRONTEND_HOST']}/{path}"


def _anchor(path, label, *, quote):
    visible = f'"{html.escape(label)}"' if quote else html.escape(label)
    return f'<a href="{html.escape(_url(path), quote=True)}" target="_blank">{visible}</a>'


def _member():
    return User.find_by_email("member@localcrag.invalid.org")


def _note(notification_type, *, entity_type=None, entity_id=None, message=None):
    """A notification that is never saved; the builder only reads its fields."""
    return create_notification_for_user(
        _member().id, notification_type, entity_type=entity_type, entity_id=entity_id, message=message
    )


def _saved_note(notification_type, *, actor_id=None, entity_type=None, entity_id=None, message=None):
    note = create_notification_for_user(
        _member().id,
        notification_type,
        actor_id=actor_id,
        entity_type=entity_type,
        entity_id=entity_id,
        message=message,
    )
    db.session.add(note)
    db.session.commit()
    return note


def _vessel():
    return Line.find_by_slug("the-vessel")


def _line_task(title=TASK_TITLE):
    task = ModeratorTask()
    task.title = title
    task.object_type = "Line"
    task.object_id = _vessel().id
    db.session.add(task)
    db.session.commit()
    return task


def _comment_on(obj):
    comment = Comment()
    comment.message = "<p>Nice</p>"
    comment.object = obj
    db.session.add(comment)
    db.session.commit()
    return comment


def _grade_name(line, value):
    scale = Scale.query.filter_by(type=line.type, name=line.grade_scale).one()
    return next(grade["name"] for grade in scale.grades if grade["value"] == value)


def _render(notes, language="en"):
    return [item["html"] for item in build_digest_items(notes, notification_digest_mail[language], language)]


def _assert_fully_formatted(text):
    # "{instance_name}" is left in the suggestion link labels; see test_suggestion_link_label_names_the_instance.
    assert not re.search(r"\{(?!instance_name\})[a-z_]+\}", text), text


# Moderator tasks


@pytest.mark.parametrize("count", [1, 2])
@pytest.mark.parametrize("notification_type,text_key", MODERATOR_TASK_TYPES)
def test_moderator_task_items_pick_singular_or_plural_text(client, notification_type, text_key, count):
    task = _line_task()
    notes = [_note(notification_type, entity_type="moderator_task", entity_id=task.id) for _ in range(count)]

    [item] = _render(notes)

    key = f"{text_key}_single" if count == 1 else text_key
    assert item == EN[key].format(
        count=count,
        title=html.escape(TASK_TITLE),
        target_link=_anchor(TASK_LINK_PATH, TASK_LABEL, quote=True),
    )


def test_moderator_task_item_escapes_the_title(client):
    task = _line_task("<script>alert(1)</script>")

    [item] = _render(
        [_note(NotificationTypeEnum.MODERATOR_TASK_CREATED, entity_type="moderator_task", entity_id=task.id)]
    )

    assert "<script>" not in item
    assert "New task: &lt;script&gt;alert(1)&lt;/script&gt; (" in item


@pytest.mark.parametrize("notification_type,_text_key", MODERATOR_TASK_TYPES)
@pytest.mark.parametrize(
    "entity_type,known_task",
    [("moderator_task", False), ("line", True), (None, True)],
)
def test_moderator_task_item_is_skipped_without_a_task(client, notification_type, _text_key, entity_type, known_task):
    entity_id = _line_task().id if known_task else uuid.uuid4()

    assert _render([_note(notification_type, entity_type=entity_type, entity_id=entity_id)]) == []


# User mentions


@pytest.mark.parametrize("count,text_key", [(1, "user_mention_text_single"), (3, "user_mention_text")])
def test_user_mention_item_links_to_the_mentioning_text(client, count, text_key):
    line_id = _vessel().id
    notes = [_note(NotificationTypeEnum.USER_MENTION, entity_type="line", entity_id=line_id) for _ in range(count)]

    [item] = _render(notes)

    target_link = _anchor("topo/brione/pampelmousse/shark-attack/the-vessel", "The Vessel", quote=True)
    assert item == EN[text_key].format(count=count, target_link=target_link)


def test_user_mention_item_without_a_target_links_to_the_account(client):
    [item] = _render([_note(NotificationTypeEnum.USER_MENTION, entity_type="line", entity_id=uuid.uuid4())])

    assert item == EN["user_mention_text_single"].format(target_link=_anchor("account", "View", quote=False))


def test_user_mention_item_escapes_the_target_label(client):
    post = Post.query.first()
    post.title = "<i>News</i> & more"
    db.session.commit()

    [item] = _render([_note(NotificationTypeEnum.USER_MENTION, entity_type="post", entity_id=post.id)])

    assert "<i>" not in item
    assert '"&lt;i&gt;News&lt;/i&gt; &amp; more"</a>' in item


# Reactions


@pytest.mark.parametrize("count,text_key", [(1, "reaction_ascent_text_single"), (2, "reaction_ascent_text")])
def test_reaction_on_ascent_names_the_line_with_its_grade(client, count, text_key):
    ascent = Ascent.query.filter(Ascent.line.has(slug="the-vessel")).first() or Ascent.query.first()
    line = ascent.line
    notes = [_note(NotificationTypeEnum.REACTION, entity_type="ascent", entity_id=ascent.id) for _ in range(count)]

    [item] = _render(notes)

    label = f"{line.name} {_grade_name(line, line.author_grade_value)}"
    path = f"topo/{line.area.sector.crag.slug}/{line.area.sector.slug}/{line.area.slug}/{line.slug}"
    assert item == EN[text_key].format(count=count, target_link=_anchor(path, label, quote=True))


@pytest.mark.parametrize("display_user_grades", [False, True])
def test_reaction_grade_follows_the_display_user_grades_setting(client, display_user_grades):
    ascent = Ascent.query.first()
    line = ascent.line
    line.author_grade_value = 20
    line.user_grade_value = 22
    settings = InstanceSettings.return_it()
    settings.display_user_grades = display_user_grades
    db.session.commit()

    [item] = _render([_note(NotificationTypeEnum.REACTION, entity_type="ascent", entity_id=ascent.id)])

    expected = _grade_name(line, 22 if display_user_grades else 20)
    assert f'"{html.escape(line.name)} {html.escape(expected)}"' in item


def test_reaction_on_line_with_unknown_grade_shows_only_the_name(client):
    ascent = Ascent.query.first()
    ascent.line.author_grade_value = 9999
    db.session.commit()

    [item] = _render([_note(NotificationTypeEnum.REACTION, entity_type="ascent", entity_id=ascent.id)])

    assert f'"{html.escape(ascent.line.name)}"</a>' in item


@pytest.mark.parametrize("count,text_key", [(1, "reaction_comment_text_single"), (2, "reaction_comment_text")])
def test_reaction_on_geo_comment_uses_the_region_name(client, count, text_key):
    area = Area.find_by_slug("shark-attack")
    comment = _comment_on(area)
    notes = [_note(NotificationTypeEnum.REACTION, entity_type="comment", entity_id=comment.id) for _ in range(count)]

    [item] = _render(notes)

    assert item.startswith(EN[text_key].format(count=count, target_link="")[:10])
    assert '>"Ticino"</a>' in item
    assert "Shark Attack" not in item


@pytest.mark.parametrize("count,text_key", [(1, "reaction_generic_text_single"), (4, "reaction_generic_text")])
@pytest.mark.parametrize("entity_type", ["ascent", "comment", "post", None])
def test_reaction_without_known_target_links_to_the_account(client, count, text_key, entity_type):
    entity_id = uuid.uuid4()
    notes = [_note(NotificationTypeEnum.REACTION, entity_type=entity_type, entity_id=entity_id) for _ in range(count)]

    [item] = _render(notes)

    assert item == EN[text_key].format(count=count) + " " + _anchor("account", "Open account", quote=False)


# Comment target labels


def _target(kind):
    return {
        "line": lambda: _vessel(),
        "area": lambda: Area.find_by_slug("shark-attack"),
        "sector": lambda: Sector.find_by_slug("pampelmousse"),
        "crag": lambda: Crag.find_by_slug("brione"),
        "region": lambda: Region.return_it(),
        "post": lambda: Post.query.first(),
        "ascent": lambda: Ascent.query.first(),
    }[kind]()


def _expected_label(kind, obj, *, use_region):
    if kind in ("area", "sector", "crag"):
        return "Ticino" if use_region else obj.name
    if kind == "region":
        return obj.name
    if kind == "post":
        return obj.title
    line = obj.line if kind == "ascent" else obj
    return f"{line.name} {_grade_name(line, line.author_grade_value)}"


@pytest.mark.parametrize("use_region", [False, True])
@pytest.mark.parametrize("kind", ["line", "area", "sector", "crag", "region", "post", "ascent"])
def test_comment_target_label_per_commented_object(client, kind, use_region):
    obj = _target(kind)
    comment = _comment_on(obj)

    label = _comment_target_label(
        comment, display_user_grades=False, grade_name_cache={}, use_region_for_geo_targets=use_region
    )

    assert label == _expected_label(kind, obj, use_region=use_region)


@pytest.mark.parametrize("kind", ["area", "sector", "crag"])
def test_comment_target_label_falls_back_to_the_place_without_region(client, kind):
    obj = _target(kind)
    comment = _comment_on(obj)

    with patch("util.notification_digest_builder.Region.return_it", return_value=None):
        label = _comment_target_label(
            comment, display_user_grades=False, grade_name_cache={}, use_region_for_geo_targets=True
        )

    assert label == obj.name


def test_comment_target_label_is_none_for_missing_or_unknown_targets(client):
    assert (
        _comment_target_label(None, display_user_grades=False, grade_name_cache={}, use_region_for_geo_targets=True)
        is None
    )
    comment = _comment_on(_member())
    assert (
        _comment_target_label(comment, display_user_grades=False, grade_name_cache={}, use_region_for_geo_targets=False)
        is None
    )


@pytest.mark.parametrize("kind", ["line", "area", "sector", "crag", "region", "post", "ascent"])
def test_comment_reply_item_names_the_concrete_target(client, kind):
    obj = _target(kind)
    comment = _comment_on(obj)

    [item] = _render([_note(NotificationTypeEnum.COMMENT_REPLY, entity_type="comment", entity_id=comment.id)])

    label = _expected_label(kind, obj, use_region=False)
    assert item.startswith("New reply to your comment on <a href=")
    assert f'>"{html.escape(label)}"</a>' in item


def test_comment_reply_item_without_comment_links_to_the_account(client):
    missing_id = uuid.uuid4()
    notes = [_note(NotificationTypeEnum.COMMENT_REPLY, entity_type="comment", entity_id=missing_id) for _ in range(2)]

    [item] = _render(notes)

    assert item == EN["comment_reply_text"].format(count=2, target_link=_anchor("account", "View comment", quote=True))


def test_comment_created_item_is_skipped_when_the_comment_is_gone(client):
    assert _render([_note(NotificationTypeEnum.COMMENT_CREATED, entity_type="comment", entity_id=uuid.uuid4())]) == []


# Weekly topo points


def test_weekly_points_item_lists_names_and_points(client):
    message = json.dumps(
        {
            "week": "2024-05-06",
            "rows": [
                {"name": "Alice", "points": 12},
                "not a row",
                {"name": "  ", "points": 3},
                {"name": "<Bob>", "points": 5},
            ],
        }
    )

    [item] = _render([_note(NotificationTypeEnum.TOPO_POINTS_WEEKLY, message=message)])

    assert item == EN["topo_points_weekly_text"].format(
        week=html.escape(format_iso_date("2024-05-06", "en")),
        summary="Alice 12, &lt;Bob&gt; 5",
        target_link=_anchor("topo-quality/trends", "Open the trends", quote=False),
    )


@pytest.mark.parametrize("language", LANGUAGES)
def test_weekly_points_week_uses_the_recipient_language(client, language):
    message = json.dumps({"week": "2024-05-06", "rows": [{"name": "Alice", "points": 1}]})

    [item] = _render([_note(NotificationTypeEnum.TOPO_POINTS_WEEKLY, message=message)], language)

    assert html.escape(format_iso_date("2024-05-06", language)) in item
    assert "Alice 1" in item


@pytest.mark.parametrize(
    "message",
    [
        None,
        "",
        "{not json",
        json.dumps(["a", "list"]),
        json.dumps({"week": "2024-05-06", "rows": []}),
        json.dumps({"week": "2024-05-06", "rows": [{"name": "", "points": 1}, 7]}),
    ],
)
def test_weekly_points_item_without_rows_uses_the_empty_text(client, message):
    [item] = _render([_note(NotificationTypeEnum.TOPO_POINTS_WEEKLY, message=message)])

    assert item.startswith("Topo points for the week of ")
    assert item.endswith(_anchor("topo-quality/trends", "Open the trends", quote=False))
    assert ":" not in item.split(" <a ")[0]


# Moderator actions on ascents


def _actor(firstname, lastname, email):
    actor = User()
    actor.email = email
    actor.firstname = firstname
    actor.lastname = lastname
    actor.slug = f"digest-actor-{uuid.uuid4().hex[:8]}"
    actor.password = "unused"
    db.session.add(actor)
    db.session.commit()
    return actor


@pytest.mark.parametrize(
    "notification_type,text_key,query_param,link_key",
    [
        (NotificationTypeEnum.FA_MODERATION_REMOVED, "fa_removed_text", "faRemoval", "fa_removed_message_link"),
        (
            NotificationTypeEnum.ASCENT_VIDEO_REMOVED,
            "ascent_video_removed_text",
            "ascentVideoRemoval",
            "ascent_video_removed_message_link",
        ),
    ],
)
def test_moderator_action_item_escapes_the_actor_and_links_the_message(
    client, notification_type, text_key, query_param, link_key
):
    actor = _actor("<Mod>", "& Co", "mod&co@example.com")
    ascent = Ascent.query.first()
    line = ascent.line
    note = _saved_note(
        notification_type, actor_id=actor.id, entity_type="ascent", entity_id=ascent.id, message="Not an FA."
    )

    [item] = _render([note])

    path = f"topo/{line.area.sector.crag.slug}/{line.area.sector.slug}/{line.area.slug}/{line.slug}"
    body = EN[text_key].format(
        moderator_name="&lt;Mod&gt; &amp; Co",
        moderator_email="mod&amp;co@example.com",
        target_link=_anchor(path, line.name, quote=True),
    )
    message_link = _anchor(f"notifications?{query_param}={note.id}", EN[link_key], quote=False)
    assert item == f"{body} {message_link}"


@pytest.mark.parametrize(
    "notification_type", [NotificationTypeEnum.FA_MODERATION_REMOVED, NotificationTypeEnum.ASCENT_VIDEO_REMOVED]
)
@pytest.mark.parametrize("entity_type", ["ascent", "line"])
def test_moderator_action_item_is_skipped_without_the_ascent(client, notification_type, entity_type):
    entity_id = uuid.uuid4() if entity_type == "ascent" else Ascent.query.first().id
    note = _saved_note(notification_type, entity_type=entity_type, entity_id=entity_id)

    assert _render([note]) == []


# Other grouped types


@pytest.mark.parametrize("count,text_key", [(1, "suggestion_submitted_text_single"), (2, "suggestion_submitted_text")])
def test_suggestion_submitted_item_counts_suggestions(client, count, text_key):
    notes = [_note(NotificationTypeEnum.SUGGESTION_SUBMITTED) for _ in range(count)]

    [item] = _render(notes)

    prefix = EN[text_key].split("{target_link}")[0].format(count=count)
    assert item.startswith(f'{prefix}<a href="{html.escape(_url("suggestions"), quote=True)}" target="_blank">')
    assert item.endswith("</a>)")


@pytest.mark.xfail(
    strict=True,
    reason="digest_i18n['open_notifications'] is used as link text without formatting {instance_name}",
)
@pytest.mark.parametrize(
    "notification_type",
    [
        NotificationTypeEnum.SUGGESTION_SUBMITTED,
        NotificationTypeEnum.SUGGESTION_PUBLISHED,
        NotificationTypeEnum.SUGGESTION_REJECTED,
    ],
)
def test_suggestion_link_label_names_the_instance(client, notification_type):
    instance_name = InstanceSettings.return_it().instance_name

    [item] = _render([_note(notification_type)])

    assert "{instance_name}" not in item
    assert f">Open {html.escape(instance_name)}</a>" in item


def test_admin_message_item_is_skipped_when_the_message_is_gone(client):
    assert (
        _render([_note(NotificationTypeEnum.ADMIN_MESSAGE, entity_type="admin_message", entity_id=uuid.uuid4())]) == []
    )


# Every language


@pytest.mark.parametrize("language", LANGUAGES)
def test_every_digest_item_renders_in_every_language(client, language):
    """Each type and count looks up its text key in every locale without a KeyError or a left-over placeholder."""
    moderator = User.find_by_email("moderator@localcrag.invalid.org")
    task = _line_task()
    ascent = Ascent.query.first()
    line_comment = _comment_on(_vessel())
    area_comment = _comment_on(Area.find_by_slug("shark-attack"))
    line_id = _vessel().id
    weekly = json.dumps({"week": "2024-05-06", "rows": [{"name": "Alice", "points": 3}]})

    grouped_specs = [
        (NotificationTypeEnum.REACTION, "ascent", ascent.id),
        (NotificationTypeEnum.REACTION, "comment", area_comment.id),
        (NotificationTypeEnum.REACTION, None, None),
        (NotificationTypeEnum.COMMENT_REPLY, "comment", line_comment.id),
        (NotificationTypeEnum.USER_MENTION, "line", line_id),
        (NotificationTypeEnum.USER_MENTION, None, None),
        (NotificationTypeEnum.SUGGESTION_SUBMITTED, None, None),
        *[(notification_type, "moderator_task", task.id) for notification_type, _ in MODERATOR_TASK_TYPES],
    ]
    notes = []
    for count in (1, 2):
        notes = [
            _note(notification_type, entity_type=entity_type, entity_id=entity_id)
            for notification_type, entity_type, entity_id in grouped_specs
            for _ in range(count)
        ]
        items = _render(notes, language)
        assert len(items) == len(grouped_specs)
        for item in items:
            _assert_fully_formatted(item)
            if count == 2:
                assert "2" in item

    explicit = [
        _saved_note(NotificationTypeEnum.TOPO_POINTS_WEEKLY, message=weekly),
        _saved_note(NotificationTypeEnum.TOPO_POINTS_WEEKLY),
        _saved_note(
            NotificationTypeEnum.FA_MODERATION_REMOVED,
            actor_id=moderator.id,
            entity_type="ascent",
            entity_id=ascent.id,
            message="msg",
        ),
        _saved_note(
            NotificationTypeEnum.ASCENT_VIDEO_REMOVED,
            actor_id=moderator.id,
            entity_type="ascent",
            entity_id=ascent.id,
            message="msg",
        ),
        _saved_note(NotificationTypeEnum.SUGGESTION_PUBLISHED, actor_id=moderator.id),
        _saved_note(NotificationTypeEnum.SUGGESTION_REJECTED, actor_id=moderator.id),
        _saved_note(
            NotificationTypeEnum.COMMENT_CREATED,
            actor_id=moderator.id,
            entity_type="comment",
            entity_id=line_comment.id,
        ),
    ]
    items = _render(explicit, language)
    assert len(items) == len(explicit)
    for item in items:
        _assert_fully_formatted(item)


# Grade names


def _line_stub(**fields):
    vessel = _vessel()
    values = {
        "name": "Stub",
        "type": vessel.type,
        "grade_scale": vessel.grade_scale,
        "author_grade_value": vessel.author_grade_value,
        "user_grade_value": vessel.user_grade_value,
    }
    values.update(fields)
    return SimpleNamespace(**values)


@pytest.mark.parametrize(
    "fields",
    [
        {"author_grade_value": None},
        {"type": None},
        {"grade_scale": ""},
        {"grade_scale": "NO_SUCH_SCALE"},
        {"author_grade_value": 9999},
    ],
    ids=["no-grade", "no-type", "no-scale-name", "unknown-scale", "unknown-value"],
)
def test_line_grade_name_is_none_when_it_cannot_be_resolved(client, fields):
    assert _line_grade_name(_line_stub(**fields), display_user_grades=False, grade_name_cache={}) is None


def test_line_grade_name_of_no_line_is_none(client):
    assert _line_grade_name(None, display_user_grades=False, grade_name_cache={}) is None


def test_line_grade_name_is_cached_per_digest(client):
    line = _line_stub()
    cache = {}
    expected = _grade_name(_vessel(), line.author_grade_value)

    assert _line_grade_name(line, display_user_grades=False, grade_name_cache=cache) == expected
    with patch("util.notification_digest_builder.Scale.query") as scale_query:
        assert _line_grade_name(line, display_user_grades=False, grade_name_cache=cache) == expected
        missing = _line_stub(grade_scale="NO_SUCH_SCALE")
        cache[(missing.type.value, "NO_SUCH_SCALE", missing.author_grade_value)] = None
        assert _line_grade_name(missing, display_user_grades=False, grade_name_cache=cache) is None
    scale_query.filter_by.assert_not_called()


def test_types_without_a_digest_text_render_nothing(client):
    assert _render([_note(NotificationTypeEnum.RELEASE_NOTES, entity_type="release_note_bundle")]) == []


def test_admin_message_item_links_the_escaped_title(client):
    message = AdminMessage()
    message.title = "<b>Maintenance</b> & news"
    message.text = "<p>Body</p>"
    db.session.add(message)
    db.session.commit()

    [item] = _render([_note(NotificationTypeEnum.ADMIN_MESSAGE, entity_type="admin_message", entity_id=message.id)])

    title_link = _anchor(f"notifications?adminMessage={message.id}", message.title, quote=False)
    assert item == EN["admin_message_text"].format(title_link=title_link)
