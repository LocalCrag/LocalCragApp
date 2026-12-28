from models.enums.notification_type_enum import NotificationTypeEnum
from models.notification import Notification


def moderator_game_notifications_enabled() -> bool:
    from models.instance_settings import InstanceSettings

    settings = InstanceSettings.return_it()
    return bool(settings and settings.moderator_game_enabled)


def should_send_notification_mail(settings, notification_type: NotificationTypeEnum) -> bool:
    if not settings:
        return True
    if notification_type == NotificationTypeEnum.COMMENT_REPLY:
        return settings.comment_reply_mails_enabled
    if notification_type == NotificationTypeEnum.REACTION:
        return settings.reaction_notifications_enabled
    if notification_type in (
        NotificationTypeEnum.FA_MODERATION_REMOVED,
        NotificationTypeEnum.ASCENT_VIDEO_REMOVED,
    ):
        return settings.system_notifications_enabled
    if notification_type in (
        NotificationTypeEnum.SUGGESTION_PUBLISHED,
        NotificationTypeEnum.SUGGESTION_REJECTED,
    ):
        return settings.system_notifications_enabled
    if notification_type == NotificationTypeEnum.SUGGESTION_SUBMITTED:
        return settings.moderator_task_notifications_enabled
    if notification_type == NotificationTypeEnum.RELEASE_NOTES:
        # Never include release notes in notifications; they're always in-app only
        return False
    if notification_type in (
        NotificationTypeEnum.MODERATOR_TASK_COMPLETED,
        NotificationTypeEnum.MODERATOR_TASK_CREATED,
        NotificationTypeEnum.MODERATOR_TASK_CREATED_AND_ASSIGNED,
        NotificationTypeEnum.MODERATOR_TASK_ASSIGNED,
    ):
        return settings.moderator_task_notifications_enabled
    if notification_type == NotificationTypeEnum.ADMIN_MESSAGE:
        return settings.admin_message_notifications_enabled
    if notification_type == NotificationTypeEnum.TOPO_POINTS_WEEKLY:
        return settings.system_notifications_enabled and moderator_game_notifications_enabled()
    if notification_type == NotificationTypeEnum.USER_MENTION:
        return settings.mention_mails_enabled
    if notification_type == NotificationTypeEnum.COMMENT_CREATED:
        return True
    return True


def create_notification_for_user(
    user_id,
    notification_type: NotificationTypeEnum,
    *,
    actor_id=None,
    entity_type=None,
    entity_id=None,
    message=None,
):
    notification = Notification()
    notification.user_id = user_id
    notification.type = notification_type
    notification.actor_id = actor_id
    notification.entity_type = entity_type
    notification.entity_id = entity_id
    notification.message = message
    return notification
