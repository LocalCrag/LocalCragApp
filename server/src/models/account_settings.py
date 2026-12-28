import uuid

from sqlalchemy.dialects.postgresql import UUID

from extensions import db
from models.enums.color_scheme_enum import ColorSchemeEnum
from models.enums.notification_digest_frequency_enum import (
    NotificationDigestFrequencyEnum,
)


class AccountSettings(db.Model):
    __tablename__ = "account_settings"

    id = db.Column(UUID(), default=lambda u: uuid.uuid4(), unique=True, primary_key=True)
    user_id = db.Column(
        UUID(), db.ForeignKey("users.id", name="fk_account_settings_user_id"), nullable=False, unique=True
    )
    # Whether the user wants to receive emails when someone replies to their comment
    comment_reply_mails_enabled = db.Column(db.Boolean, nullable=False, default=True, server_default="true")
    # Whether the user wants to receive emails when someone mentions them. The in-app notification is always created.
    mention_mails_enabled = db.Column(db.Boolean, nullable=False, default=True, server_default="true")
    # Whether reactions on own content should create notifications
    reaction_notifications_enabled = db.Column(db.Boolean, nullable=False, default=False, server_default="false")
    # Whether system notifications should create notifications (e.g. moderator FA removals)
    system_notifications_enabled = db.Column(db.Boolean, nullable=False, default=True, server_default="true")
    # Whether moderator task events should create notifications
    moderator_task_notifications_enabled = db.Column(db.Boolean, nullable=False, default=True, server_default="true")
    # Whether admin broadcast messages should create notifications
    admin_message_notifications_enabled = db.Column(db.Boolean, nullable=False, default=True, server_default="true")
    # Digest schedule for email delivery ("daily", "weekly")
    notification_digest_frequency = db.Column(
        db.Enum(
            NotificationDigestFrequencyEnum,
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
            name="notificationdigestfrequencyenum",
        ),
        nullable=False,
        default=NotificationDigestFrequencyEnum.DAILY,
        server_default=NotificationDigestFrequencyEnum.DAILY.value,
    )
    # Preferred language for the account
    language = db.Column(db.String(10), nullable=False, default="en", server_default="en")
    # UI color scheme preference ("light", "dark", "system")
    color_scheme = db.Column(
        db.Enum(
            ColorSchemeEnum,
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
            name="colorschemeenum",
        ),
        nullable=False,
        default=ColorSchemeEnum.SYSTEM,
        server_default=ColorSchemeEnum.SYSTEM.value,
    )
    # Omit this user from public rankings and from competition-rank assignment.
    exclude_from_rankings = db.Column(db.Boolean, nullable=False, default=False, server_default="false")
    # Only the owner can view the to-do list.
    todo_list_private = db.Column(db.Boolean, nullable=False, default=False, server_default="false")
    user = db.relationship("User", back_populates="account_settings")
