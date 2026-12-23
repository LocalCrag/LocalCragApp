from marshmallow import fields

from extensions import ma
from marshmallow_schemas.base_entity_schema import BaseEntitySchema
from marshmallow_schemas.file_schema import FileSchema
from util.suggestions import suggestions_enabled


class UserMinSchema(ma.SQLAlchemySchema):
    id = fields.String()
    slug = fields.String()
    firstname = fields.String()
    lastname = fields.String()


class UserMinWithAvatarSchema(UserMinSchema):
    avatar = ma.Nested(FileSchema)


class UserPublicSchema(ma.SQLAlchemySchema):
    """Fields safe to show on a public climber profile."""

    id = fields.String()
    slug = fields.String()
    firstname = fields.String()
    lastname = fields.String()
    avatar = ma.Nested(FileSchema)
    todoListPrivate = fields.Boolean(attribute="account_settings.todo_list_private")


class UserRoleSchema(UserPublicSchema):
    """Public profile fields plus the role flags. The answer to a role change."""

    superadmin = fields.Boolean()
    admin = fields.Boolean()
    moderator = fields.Boolean()
    member = fields.Boolean()


class UserSchema(BaseEntitySchema):
    email = fields.String()
    firstname = fields.String()
    lastname = fields.String()
    slug = fields.String()
    accountLanguage = fields.String(attribute="account_settings.language")
    accountColorScheme = fields.Function(lambda obj: obj.account_settings.color_scheme.value)
    todoListPrivate = fields.Boolean(attribute="account_settings.todo_list_private")
    superadmin = fields.Boolean()
    admin = fields.Boolean()
    moderator = fields.Boolean()
    member = fields.Boolean()
    suggestionsEnabled = fields.Method("get_suggestions_enabled")
    activated = fields.Boolean()
    activatedAt = fields.DateTime(attribute="activated_at")
    passwordChangedAt = fields.DateTime(attribute="password_changed_at")
    lastLoginAt = fields.DateTime(attribute="last_login_at")
    lastSeenAt = fields.DateTime(attribute="last_seen_at")
    hasPassword = fields.Method("get_has_password")
    totpEnabled = fields.Method("get_totp_enabled")
    emailTwoFactorEnabled = fields.Method("get_email_two_factor_enabled")
    avatar = ma.Nested(FileSchema)

    def get_suggestions_enabled(self, obj):
        return suggestions_enabled(obj)

    def get_has_password(self, obj):
        return obj.password is not None

    def get_totp_enabled(self, obj):
        return obj.totp_secret is not None

    def get_email_two_factor_enabled(self, obj):
        return bool(obj.email_two_factor_enabled)


class UserListSchema(UserSchema):
    ascentCount = fields.Integer(attribute="ascent_count")
    commentCount = fields.Integer(attribute="comment_count")
    galleryUploadCount = fields.Integer(attribute="gallery_upload_count")
    reactionCount = fields.Integer(attribute="reaction_count")


class PaginatedUsersSchema(ma.Schema):
    items = fields.List(fields.Nested(UserListSchema()))
    hasNext = fields.Boolean(attribute="has_next")
    total = fields.Integer()


user_min_schema = UserMinSchema(many=True)
paginated_users_schema = PaginatedUsersSchema()
user_schema = UserSchema()
user_public_schema = UserPublicSchema()
user_role_schema = UserRoleSchema()
user_min_with_avatar_schema = UserMinWithAvatarSchema()
