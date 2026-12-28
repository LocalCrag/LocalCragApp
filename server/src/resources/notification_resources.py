import json

from flask import current_app, jsonify, request
from flask.views import MethodView
from sqlalchemy import text
from webargs.flaskparser import parser

from error_handling.http_exceptions.not_found import NotFound
from extensions import db
from marshmallow_schemas.line_schema import ascent_and_todo_lines_schema
from models.admin_message import AdminMessage
from models.ascent import Ascent
from models.comment import Comment
from models.enums.notification_type_enum import NotificationTypeEnum
from models.enums.release_note_item_type_enum import release_note_type_display_rank
from models.line import Line
from models.moderator_task import ModeratorTask
from models.notification import Notification
from models.post import Post
from models.reaction import Reaction
from models.release_note_item import ReleaseNoteItem
from models.user import User
from util.auth_session import (
    get_session_identity,
    session_required,
)
from util.email_helpers import build_comment_action_link as _build_comment_action_link
from util.moderator_task_links import (
    moderator_task_list_link,
    moderator_task_target_label,
)
from util.moderator_task_notifications import should_show_notification_to_user
from util.notification_visibility import user_can_see_entity_ref
from util.pagination import MAX_PER_PAGE
from util.suggestions import published_suggestion_link, suggestion_review_subject
from util.user_mentions import mention_target
from webargs_schemas.notification_args import get_notifications_args


def _line_from_comment(comment: Comment) -> Line | None:
    if not comment:
        return None
    if getattr(comment, "object", None) is not None and isinstance(comment.object, Line):
        return comment.object
    return None


def _topic_name_from_comment(comment: Comment) -> str | None:
    if not comment:
        return None
    if getattr(comment, "object", None) is not None:
        if isinstance(comment.object, Post):
            return comment.object.title
        if isinstance(comment.object, Ascent) and comment.object.line:
            return comment.object.line.name
        if hasattr(comment.object, "name"):
            return comment.object.name
    return None


def _notification_action_link(notification: Notification) -> str | None:
    if notification.type == NotificationTypeEnum.USER_MENTION:
        path, _label = mention_target(notification.entity_type, notification.entity_id)
        return path
    if notification.entity_type == "comment" and notification.entity_id:
        comment = Comment.query.filter_by(id=notification.entity_id).first()
        if not comment:
            return None
        absolute_link = _build_comment_action_link(comment)
        return absolute_link.replace(f"{current_app.config['FRONTEND_HOST']}", "")
    if notification.entity_type == "ascent" and notification.entity_id:
        ascent = Ascent.query.filter_by(id=notification.entity_id).first()
        if ascent and ascent.line:
            line = ascent.line
            return f"/topo/{line.area.sector.crag.slug}/{line.area.sector.slug}/{line.area.slug}/{line.slug}/ascents"
    if (
        notification.type == NotificationTypeEnum.RELEASE_NOTES
        and notification.entity_type == "release_note_bundle"
        and notification.entity_id
    ):
        return f"/release-notes/{notification.entity_id}"
    if notification.entity_type == "moderator_task" and notification.entity_id:
        task = ModeratorTask.query.filter_by(id=notification.entity_id).first()
        if task:
            return moderator_task_list_link(task)
    if (
        notification.type == NotificationTypeEnum.ADMIN_MESSAGE
        and notification.entity_type == "admin_message"
        and notification.entity_id
    ):
        return f"/notifications?adminMessage={notification.entity_id}"
    if notification.type == NotificationTypeEnum.SUGGESTION_SUBMITTED:
        return "/suggestions"
    if notification.type == NotificationTypeEnum.TOPO_POINTS_WEEKLY:
        return "/topo-quality/trends"
    if notification.type in (
        NotificationTypeEnum.SUGGESTION_PUBLISHED,
        NotificationTypeEnum.SUGGESTION_REJECTED,
    ):
        return f"/notifications?suggestionReview={notification.id}"
    return None


def _serialize_notification(notification: Notification, user: User) -> dict:
    actor_name = None
    if notification.actor:
        actor_name = f"{notification.actor.firstname} {notification.actor.lastname}".strip()
    if not user_can_see_entity_ref(user, notification.entity_type, notification.entity_id):
        # The recipient lost access to the entity (or never had it): keep the notification
        # itself, but leave out everything that names or links to the entity.
        return {
            "id": str(notification.id),
            "type": notification.type.value,
            "timeCreated": notification.time_created,
            "actorId": str(notification.actor_id) if notification.actor_id else None,
            "actorName": actor_name,
            "entityType": notification.entity_type,
            "entityId": None,
            "actionLink": None,
            "isDismissed": notification.dismissed_at is not None,
            "properties": {},
        }
    line_payload = None
    topic_name = None
    reaction_emoji = None
    if notification.entity_type == "ascent" and notification.entity_id:
        ascent = Ascent.query.filter_by(id=notification.entity_id).first()
        if ascent and ascent.line:
            line_payload = ascent_and_todo_lines_schema.dump(ascent.line)
    if notification.entity_type == "comment" and notification.entity_id:
        comment = Comment.query.filter_by(id=notification.entity_id).first()
        topic_line = _line_from_comment(comment)
        if topic_line:
            line_payload = ascent_and_todo_lines_schema.dump(topic_line)
        topic_name = _topic_name_from_comment(comment)
    if (
        notification.type.value == "reaction"
        and notification.actor_id
        and notification.entity_type
        and notification.entity_id
    ):
        reaction = (
            Reaction.query.filter_by(
                created_by_id=notification.actor_id,
                target_type=notification.entity_type,
                target_id=notification.entity_id,
            )
            .order_by(Reaction.time_created.desc())
            .first()
        )
        if reaction:
            reaction_emoji = reaction.emoji
    properties: dict = {}
    if line_payload is not None or topic_name is not None:
        properties["subject"] = {
            "line": line_payload,
            "topicName": topic_name,
        }
    if reaction_emoji is not None:
        properties["reaction"] = {"emoji": reaction_emoji}
    if notification.type.value == "release_notes" and notification.entity_id:
        properties["releaseNotes"] = {
            "releaseNoteItemKeys": _release_note_item_keys_for_bundle(
                notification.entity_id,
            ),
        }
    if notification.entity_type == "moderator_task" and notification.entity_id:
        task = ModeratorTask.query.filter_by(id=notification.entity_id).first()
        if task:
            properties["moderatorTask"] = {
                "title": task.title,
                "targetLabel": moderator_task_target_label(task),
            }
    if (
        notification.type == NotificationTypeEnum.ADMIN_MESSAGE
        and notification.entity_type == "admin_message"
        and notification.entity_id
    ):
        admin_message = AdminMessage.query.filter_by(id=notification.entity_id).first()
        if admin_message:
            properties["adminMessage"] = {
                "title": admin_message.title,
                "text": admin_message.text,
            }
    if notification.type == NotificationTypeEnum.FA_MODERATION_REMOVED and notification.message:
        properties["faRemoval"] = {"message": notification.message}
    if notification.type == NotificationTypeEnum.ASCENT_VIDEO_REMOVED and notification.message:
        properties["ascentVideoRemoval"] = {"message": notification.message}
    if notification.type in (
        NotificationTypeEnum.SUGGESTION_PUBLISHED,
        NotificationTypeEnum.SUGGESTION_REJECTED,
    ):
        review = {"message": notification.message}
        review["targetLink"] = published_suggestion_link(notification.entity_type, notification.entity_id)
        review["subject"] = suggestion_review_subject(notification.entity_type, notification.entity_id)
        properties["suggestionReview"] = review
    if notification.type == NotificationTypeEnum.USER_MENTION:
        _path, label = mention_target(notification.entity_type, notification.entity_id)
        if label:
            properties["subject"] = {"topicName": label}
    if notification.type == NotificationTypeEnum.TOPO_POINTS_WEEKLY and notification.message:
        try:
            properties["topoPointsWeek"] = json.loads(notification.message)
        except json.JSONDecodeError:
            properties["topoPointsWeek"] = None
    return {
        "id": str(notification.id),
        "type": notification.type.value,
        "timeCreated": notification.time_created,
        "actorId": str(notification.actor_id) if notification.actor_id else None,
        "actorName": actor_name,
        "entityType": notification.entity_type,
        "entityId": str(notification.entity_id) if notification.entity_id else None,
        "actionLink": _notification_action_link(notification),
        "isDismissed": notification.dismissed_at is not None,
        "properties": properties,
    }


def _release_note_item_keys_for_bundle(bundle_id) -> list[str]:
    rows = ReleaseNoteItem.query.filter(ReleaseNoteItem.bundle_id == bundle_id).all()
    if not rows:
        return []
    ordered = sorted(
        rows,
        key=lambda item: (release_note_type_display_rank(item.note_type), item.item_key),
    )
    return [row.item_key for row in ordered]


class GetNotifications(MethodView):
    @session_required()
    def get(self):
        user = User.find_by_email(get_session_identity())
        args = parser.parse(get_notifications_args, request, location="query")
        page = args["page"]
        per_page = min(args["per_page"], MAX_PER_PAGE)
        include_dismissed = args["include_dismissed"]
        query = Notification.query.filter(Notification.user_id == user.id)
        if not include_dismissed:
            query = query.filter(Notification.dismissed_at.is_(None))
        notifications = query.order_by(Notification.time_created.desc()).paginate(
            page=page,
            per_page=per_page,
            error_out=False,
        )
        payload = []
        for notification in notifications.items:
            if not should_show_notification_to_user(user, notification.type):
                continue
            payload.append(_serialize_notification(notification, user))

        return jsonify({"items": payload, "hasNext": notifications.has_next}), 200


class GetNotification(MethodView):
    @session_required()
    def get(self, notification_id):
        user = User.find_by_email(get_session_identity())
        notification = Notification.query.filter_by(id=notification_id, user_id=user.id).first()
        if not notification or not should_show_notification_to_user(user, notification.type):
            raise NotFound()
        return jsonify(_serialize_notification(notification, user)), 200


class GetNotificationsCount(MethodView):
    @session_required()
    def get(self):
        user = User.find_by_email(get_session_identity())
        count = sum(
            1
            for notification in Notification.query.filter(
                Notification.user_id == user.id,
                Notification.dismissed_at.is_(None),
            ).all()
            if should_show_notification_to_user(user, notification.type)
        )
        return jsonify({"count": count}), 200


class DismissNotification(MethodView):
    @session_required()
    def post(self, notification_id):
        user = User.find_by_email(get_session_identity())
        now_ts = text("CURRENT_TIMESTAMP")
        db.session.query(Notification).filter(
            Notification.user_id == user.id, Notification.id == notification_id
        ).update({"dismissed_at": now_ts, "delivered_at": now_ts}, synchronize_session=False)
        db.session.commit()
        return jsonify(None), 204


class DismissAllNotifications(MethodView):
    @session_required()
    def post(self):
        user = User.find_by_email(get_session_identity())
        now_ts = text("CURRENT_TIMESTAMP")
        db.session.query(Notification).filter(
            Notification.user_id == user.id, Notification.dismissed_at.is_(None)
        ).update({"dismissed_at": now_ts, "delivered_at": now_ts}, synchronize_session=False)
        db.session.commit()
        return jsonify(None), 204
