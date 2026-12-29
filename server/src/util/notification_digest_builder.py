import html
import json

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
from models.notification import Notification
from models.post import Post
from models.region import Region
from models.scale import Scale
from models.sector import Sector
from util.app_dates import format_iso_date
from util.email_helpers import build_comment_action_link, frontend_url
from util.moderator_task_links import (
    moderator_task_list_link,
    moderator_task_target_label,
)
from util.user_mentions import mention_target


def _target_anchor(href: str, label: str, *, quote: bool = False) -> str:
    """Return an HTML anchor with escaped href and label.

    When ``quote`` is True, wraps the visible label in double quotes.
    """
    safe_href = html.escape(href, quote=True)
    safe_label = html.escape(label)
    visible = f'"{safe_label}"' if quote else safe_label
    return f'<a href="{safe_href}" target="_blank">{visible}</a>'


def build_digest_items(
    notifications: list[Notification],
    digest_i18n: dict[str, str],
    language: str | None = None,
) -> list[dict]:
    """Turn pending notifications into digest rows: each ``{"html": ...}`` for the email template.

    FA moderation rows are never merged; other types are grouped by
    ``(type, entity_type, entity_id)`` with a combined count.
    Release-note notifications are filtered out before digest send and are not rendered here.
    """
    instance_settings = InstanceSettings.return_it()
    display_user_grades = bool(instance_settings.display_user_grades) if instance_settings else False
    date_language = language or (instance_settings.language if instance_settings else None) or "en"
    instance_name = instance_settings.instance_name if instance_settings else ""
    # The suggestion rows use this label as link text, so its {instance_name} placeholder is filled here.
    digest_i18n = digest_i18n or notification_digest_mail["en"]
    digest_i18n = {
        **digest_i18n,
        "open_notifications": digest_i18n["open_notifications"].format(instance_name=instance_name),
    }
    grade_name_cache: dict[tuple[str, str, int], str | None] = {}
    grouped: dict[tuple, int] = {}
    explicit_items: list[dict] = []
    for notification in notifications:
        if notification.type in (
            NotificationTypeEnum.FA_MODERATION_REMOVED,
            NotificationTypeEnum.ASCENT_VIDEO_REMOVED,
            NotificationTypeEnum.SUGGESTION_PUBLISHED,
            NotificationTypeEnum.SUGGESTION_REJECTED,
            NotificationTypeEnum.TOPO_POINTS_WEEKLY,
            NotificationTypeEnum.COMMENT_CREATED,
        ):
            entry = _build_digest_item(
                notification.type,
                notification.entity_type,
                str(notification.entity_id) if notification.entity_id else None,
                1,
                notification=notification,
                digest_i18n=digest_i18n,
                display_user_grades=display_user_grades,
                grade_name_cache=grade_name_cache,
                language=date_language,
            )
            if entry:
                explicit_items.append(entry)
            continue
        key = (
            notification.type,
            notification.entity_type,
            str(notification.entity_id) if notification.entity_id else None,
        )
        grouped[key] = grouped.get(key, 0) + 1

    items = []
    for (notification_type, entity_type, entity_id), count in grouped.items():
        entry = _build_digest_item(
            notification_type,
            entity_type,
            entity_id,
            count,
            digest_i18n=digest_i18n,
            display_user_grades=display_user_grades,
            grade_name_cache=grade_name_cache,
            language=date_language,
        )
        if entry:
            items.append(entry)
    return explicit_items + items


def _build_digest_item(
    notification_type: NotificationTypeEnum,
    entity_type: str | None,
    entity_id: str | None,
    count: int,
    notification: Notification | None = None,
    digest_i18n: dict[str, str] | None = None,
    display_user_grades: bool = False,
    grade_name_cache: dict[tuple[str, str, int], str | None] | None = None,
    language: str | None = None,
):
    """Render one digest item for a notification type."""
    digest_i18n = digest_i18n or notification_digest_mail["en"]
    grade_name_cache = grade_name_cache or {}
    if notification_type == NotificationTypeEnum.REACTION:
        return _build_reaction_digest_item(
            entity_type,
            entity_id,
            count,
            digest_i18n,
            display_user_grades=display_user_grades,
            grade_name_cache=grade_name_cache,
        )
    if notification_type == NotificationTypeEnum.COMMENT_REPLY:
        comment = Comment.query.filter_by(id=entity_id).first() if entity_id else None
        target_label = _comment_target_label(
            comment,
            display_user_grades=display_user_grades,
            grade_name_cache=grade_name_cache,
            use_region_for_geo_targets=False,
        )
        target = target_label or digest_i18n["view_comment_label"]
        href = build_comment_action_link(comment) if comment else frontend_url("account")
        target_link = _target_anchor(href, target, quote=True)
        comment_reply_text_key = "comment_reply_text_single" if count == 1 else "comment_reply_text"
        return {
            "html": digest_i18n[comment_reply_text_key].format(count=count, target_link=target_link),
        }
    if notification_type == NotificationTypeEnum.COMMENT_CREATED:
        comment = Comment.query.filter_by(id=entity_id).first() if entity_id else None
        if not comment:
            return None
        target_label = _comment_target_label(
            comment,
            display_user_grades=display_user_grades,
            grade_name_cache=grade_name_cache,
            use_region_for_geo_targets=False,
        )
        target_link = _target_anchor(
            build_comment_action_link(comment), target_label or digest_i18n["view_comment_label"], quote=True
        )
        author_name = _actor_name(notification)
        if not author_name:
            return {"html": digest_i18n["comment_created_text_no_actor"].format(target_link=target_link)}
        return {
            "html": digest_i18n["comment_created_text"].format(
                author_name=html.escape(author_name), target_link=target_link
            ),
        }
    if notification_type == NotificationTypeEnum.USER_MENTION:
        path, label = mention_target(entity_type, entity_id)
        href = frontend_url(path) if path else frontend_url("account")
        target = label or digest_i18n["view_mention_label"]
        target_link = _target_anchor(href, target, quote=bool(label))
        mention_text_key = "user_mention_text_single" if count == 1 else "user_mention_text"
        return {
            "html": digest_i18n[mention_text_key].format(count=count, target_link=target_link),
        }
    if notification_type in (
        NotificationTypeEnum.MODERATOR_TASK_COMPLETED,
        NotificationTypeEnum.MODERATOR_TASK_CREATED,
        NotificationTypeEnum.MODERATOR_TASK_CREATED_AND_ASSIGNED,
        NotificationTypeEnum.MODERATOR_TASK_ASSIGNED,
    ):
        if entity_type == "moderator_task" and entity_id:
            task = ModeratorTask.query.filter_by(id=entity_id).first()
            if task:
                target = moderator_task_target_label(task)
                href = frontend_url(moderator_task_list_link(task).lstrip("/"))
                target_link = _target_anchor(href, target, quote=True)
                if notification_type == NotificationTypeEnum.MODERATOR_TASK_CREATED:
                    text_key = "moderator_task_created_text_single" if count == 1 else "moderator_task_created_text"
                elif notification_type == NotificationTypeEnum.MODERATOR_TASK_CREATED_AND_ASSIGNED:
                    text_key = (
                        "moderator_task_created_and_assigned_text_single"
                        if count == 1
                        else "moderator_task_created_and_assigned_text"
                    )
                elif notification_type == NotificationTypeEnum.MODERATOR_TASK_ASSIGNED:
                    text_key = "moderator_task_assigned_text_single" if count == 1 else "moderator_task_assigned_text"
                else:
                    text_key = "moderator_task_completed_text_single" if count == 1 else "moderator_task_completed_text"
                return {
                    "html": digest_i18n[text_key].format(
                        count=count, target_link=target_link, title=html.escape(task.title)
                    ),
                }
        return None
    if notification_type == NotificationTypeEnum.ADMIN_MESSAGE:
        if entity_type == "admin_message" and entity_id:
            message = AdminMessage.query.filter_by(id=entity_id).first()
            if message:
                href = frontend_url(f"notifications?adminMessage={entity_id}")
                title_link = _target_anchor(href, message.title, quote=False)
                return {
                    "html": digest_i18n["admin_message_text"].format(title_link=title_link),
                }
        return None
    if notification_type == NotificationTypeEnum.FA_MODERATION_REMOVED:
        if entity_type == "ascent" and entity_id:
            ascent = Ascent.query.filter_by(id=entity_id).first()
            if ascent and ascent.line:
                line = ascent.line
                line_link = frontend_url(
                    f"topo/{line.area.sector.crag.slug}/{line.area.sector.slug}/{line.area.slug}/{line.slug}"
                )
                target_link = _target_anchor(line_link, line.name, quote=True)
                body = _moderator_action_text(digest_i18n, "fa_removed_text", notification, target_link)
                if notification is not None and notification.message:
                    message_href = frontend_url(f"notifications?faRemoval={notification.id}")
                    message_link = _target_anchor(message_href, digest_i18n["fa_removed_message_link"])
                    body = f"{body} {message_link}"
                return {"html": body}
        return None
    if notification_type == NotificationTypeEnum.ASCENT_VIDEO_REMOVED:
        if entity_type == "ascent" and entity_id:
            ascent = Ascent.query.filter_by(id=entity_id).first()
            if ascent and ascent.line:
                line = ascent.line
                line_link = frontend_url(
                    f"topo/{line.area.sector.crag.slug}/{line.area.sector.slug}/{line.area.slug}/{line.slug}"
                )
                target_link = _target_anchor(line_link, line.name, quote=True)
                body = _moderator_action_text(digest_i18n, "ascent_video_removed_text", notification, target_link)
                if notification is not None and notification.message:
                    message_href = frontend_url(f"notifications?ascentVideoRemoval={notification.id}")
                    message_link = _target_anchor(message_href, digest_i18n["ascent_video_removed_message_link"])
                    body = f"{body} {message_link}"
                return {"html": body}
        return None
    if notification_type == NotificationTypeEnum.SUGGESTION_SUBMITTED:
        target_link = _target_anchor(frontend_url("suggestions"), digest_i18n["open_notifications"], quote=False)
        text_key = "suggestion_submitted_text_single" if count == 1 else "suggestion_submitted_text"
        return {"html": digest_i18n[text_key].format(count=count, target_link=target_link)}
    if notification_type in (
        NotificationTypeEnum.SUGGESTION_PUBLISHED,
        NotificationTypeEnum.SUGGESTION_REJECTED,
    ):
        moderator_name = _actor_name(notification)
        href = (
            frontend_url(f"notifications?suggestionReview={notification.id}")
            if notification is not None
            else frontend_url("notifications")
        )
        target_link = _target_anchor(href, digest_i18n["open_notifications"], quote=False)
        text_key = (
            "suggestion_published_text"
            if notification_type == NotificationTypeEnum.SUGGESTION_PUBLISHED
            else "suggestion_rejected_text"
        )
        if not moderator_name:
            return {"html": digest_i18n[f"{text_key}_no_actor"].format(target_link=target_link)}
        body = digest_i18n[text_key].format(
            moderator_name=html.escape(moderator_name),
            target_link=target_link,
        )
        return {"html": body}
    if notification_type == NotificationTypeEnum.TOPO_POINTS_WEEKLY:
        week, summary = _weekly_points_text(notification, language)
        href = frontend_url("topo-quality/trends")
        target_link = _target_anchor(href, digest_i18n["topo_points_weekly_link"], quote=False)
        if summary:
            body = digest_i18n["topo_points_weekly_text"].format(
                week=html.escape(week),
                summary=html.escape(summary),
                target_link=target_link,
            )
        else:
            body = digest_i18n["topo_points_weekly_empty"].format(
                week=html.escape(week),
                target_link=target_link,
            )
        return {"html": body}
    return None


def _actor_name(notification: Notification | None) -> str:
    """Full name of the notification's actor, or "" when the actor account was deleted."""
    actor = notification.actor if notification is not None else None
    if actor is None:
        return ""
    return f"{actor.firstname} {actor.lastname}".strip()


def _moderator_action_text(
    digest_i18n: dict[str, str], text_key: str, notification: Notification | None, target_link: str
) -> str:
    """Text naming the moderator and their contact address, or a neutral text when the actor was deleted."""
    actor = notification.actor if notification is not None else None
    if actor is None:
        return digest_i18n[f"{text_key}_no_actor"].format(target_link=target_link)
    return digest_i18n[text_key].format(
        moderator_name=html.escape(_actor_name(notification)),
        moderator_email=html.escape(actor.email),
        target_link=target_link,
    )


def _weekly_points_text(notification: Notification | None, language: str | None) -> tuple[str, str]:
    if notification is None or not notification.message:
        return "", ""
    try:
        payload = json.loads(notification.message)
    except json.JSONDecodeError:
        return "", ""
    if not isinstance(payload, dict):
        return "", ""
    week = format_iso_date(str(payload.get("week") or ""), language)
    parts = []
    for row in payload.get("rows") or []:
        if not isinstance(row, dict):
            continue
        name = str(row.get("name") or "").strip()
        if name:
            parts.append(f"{name} {row.get('points')}")
    return week, ", ".join(parts)


def _build_reaction_digest_item(
    entity_type: str | None,
    entity_id: str | None,
    count: int,
    digest_i18n: dict[str, str],
    *,
    display_user_grades: bool,
    grade_name_cache: dict[tuple[str, str, int], str | None],
):
    """Build a reaction digest row; uses region name for geo comment targets when reacting to a comment."""
    ascent_text_key = "reaction_ascent_text_single" if count == 1 else "reaction_ascent_text"
    comment_text_key = "reaction_comment_text_single" if count == 1 else "reaction_comment_text"
    generic_text_key = "reaction_generic_text_single" if count == 1 else "reaction_generic_text"
    if entity_type == "ascent" and entity_id:
        ascent = Ascent.query.filter_by(id=entity_id).first()
        if ascent and ascent.line:
            line = ascent.line
            line_target = _line_label_with_grade(
                line,
                display_user_grades=display_user_grades,
                grade_name_cache=grade_name_cache,
            )
            line_link = frontend_url(
                f"topo/{line.area.sector.crag.slug}/{line.area.sector.slug}/{line.area.slug}/{line.slug}"
            )
            target_link = _target_anchor(line_link, line_target, quote=True)
            return {
                "html": digest_i18n[ascent_text_key].format(count=count, target_link=target_link),
            }
    if entity_type == "comment" and entity_id:
        comment = Comment.query.filter_by(id=entity_id).first()
        if comment:
            target_label = _comment_target_label(
                comment,
                display_user_grades=display_user_grades,
                grade_name_cache=grade_name_cache,
                use_region_for_geo_targets=True,
            )
            target = target_label or digest_i18n["view_comment_label"]
            href = build_comment_action_link(comment)
            target_link = _target_anchor(href, target, quote=True)
            return {
                "html": digest_i18n[comment_text_key].format(count=count, target_link=target_link),
            }
    acct = frontend_url("account")
    return {
        "html": digest_i18n[generic_text_key].format(count=count)
        + " "
        + _target_anchor(acct, digest_i18n["open_account_label"]),
    }


def _line_label_with_grade(
    line: Line,
    *,
    display_user_grades: bool,
    grade_name_cache: dict[tuple[str, str, int], str | None],
) -> str:
    """Line display name plus grade label (author vs user grade from instance settings)."""
    grade_name = _line_grade_name(line, display_user_grades=display_user_grades, grade_name_cache=grade_name_cache)
    return f"{line.name} {grade_name}" if grade_name else line.name


def _line_grade_name(
    line: Line | None,
    *,
    display_user_grades: bool,
    grade_name_cache: dict[tuple[str, str, int], str | None],
) -> str | None:
    """Resolve the scale grade *name* for a line's stored grade value; uses ``grade_name_cache`` per digest."""
    if not line:
        return None
    grade_value = line.user_grade_value if display_user_grades else line.author_grade_value
    if grade_value is None:
        return None
    line_type = line.type.value if line.type else None
    scale_name = line.grade_scale
    if not line_type or not scale_name:
        return None
    cache_key = (line_type, scale_name, grade_value)
    if cache_key in grade_name_cache:
        return grade_name_cache[cache_key]
    scale = Scale.query.filter_by(type=line.type, name=scale_name).first()
    if not scale:
        grade_name_cache[cache_key] = None
        return None
    grade_name = None
    for grade in scale.grades:
        if grade.get("value") == grade_value:
            grade_name = grade.get("name")
            break
    grade_name_cache[cache_key] = grade_name
    return grade_name


def _comment_target_label(
    comment: Comment | None,
    *,
    display_user_grades: bool,
    grade_name_cache: dict[tuple[str, str, int], str | None],
    use_region_for_geo_targets: bool,
) -> str | None:
    """Human label for what the comment is on (line+grade, post title, area/sector/crag/region).

    When ``use_region_for_geo_targets`` is True (reactions on comments), area/sector/crag use the
    instance region name; when False (replies), use the concrete place name.
    """
    if not comment:
        return None
    obj = comment.object
    if isinstance(obj, Line):
        return _line_label_with_grade(
            obj,
            display_user_grades=display_user_grades,
            grade_name_cache=grade_name_cache,
        )
    if isinstance(obj, Area):
        if use_region_for_geo_targets:
            region = Region.return_it()
            return region.name if region else obj.name
        return obj.name
    if isinstance(obj, Sector):
        if use_region_for_geo_targets:
            region = Region.return_it()
            return region.name if region else obj.name
        return obj.name
    if isinstance(obj, Crag):
        if use_region_for_geo_targets:
            region = Region.return_it()
            return region.name if region else obj.name
        return obj.name
    if isinstance(obj, Region):
        return obj.name
    if isinstance(obj, Post):
        return obj.title
    if isinstance(obj, Ascent) and obj.line:
        return _line_label_with_grade(
            obj.line,
            display_user_grades=display_user_grades,
            grade_name_cache=grade_name_cache,
        )
    return None
