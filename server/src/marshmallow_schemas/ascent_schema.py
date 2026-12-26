from marshmallow import fields

from extensions import ma
from marshmallow_schemas.area_schema import AscentAndTodoAreaSchema
from marshmallow_schemas.base_entity_schema import BaseEntitySchema
from marshmallow_schemas.crag_schema import AscentAndTodoCragSchema
from marshmallow_schemas.line_schema import AscentAndTodoLineSchema
from marshmallow_schemas.reactions_schema import ReactionUserListSchema
from marshmallow_schemas.sector_schema import AscentAndTodoSectorSchema
from marshmallow_schemas.video_schema import VideoSchema
from util.auth_session import get_current_user


class AscentSchema(BaseEntitySchema):
    flash = fields.Boolean()
    fa = fields.Boolean()
    soft = fields.Boolean()
    hard = fields.Boolean()
    withKneepad = fields.Boolean(attribute="with_kneepad")
    gradeValue = fields.Integer(attribute="grade_value")
    rating = fields.Integer()
    comment = fields.String()
    video = fields.Nested(VideoSchema, allow_none=True)
    year = fields.Integer()
    date = fields.Date()
    line = fields.Nested(AscentAndTodoLineSchema())
    crag = fields.Nested(AscentAndTodoCragSchema())
    sector = fields.Nested(AscentAndTodoSectorSchema())
    area = fields.Nested(AscentAndTodoAreaSchema())
    reactions = fields.Method(serialize="get_reactions")
    commentCount = fields.Method(serialize="get_comment_count")
    # Set for the ascent's owner only, so the edit form can lock what a moderator removed.
    faRemovedByModerator = fields.Method(serialize="get_fa_removed_by_moderator")
    videoRemovedByModerator = fields.Method(serialize="get_video_removed_by_moderator")

    def get_reactions(self, obj):
        # Set by GetAscents resource (fallback to empty list)
        return ReactionUserListSchema(many=True).dump(getattr(obj, "reactions_by_user", []) or [])

    def get_comment_count(self, obj):
        return int(getattr(obj, "_comment_count", 0))

    @staticmethod
    def _viewer_is_owner(obj):
        user = get_current_user()
        return user is not None and getattr(obj, "created_by_id", None) == user.id

    def get_fa_removed_by_moderator(self, obj):
        return bool(getattr(obj, "fa_removed_by_moderator", False)) and self._viewer_is_owner(obj)

    def get_video_removed_by_moderator(self, obj):
        return bool(getattr(obj, "video_removed_by_moderator", False)) and self._viewer_is_owner(obj)


class PaginatedAscentsSchema(ma.SQLAlchemySchema):
    items = fields.List(fields.Nested(AscentSchema()))
    hasNext = fields.Boolean(attribute="has_next")


ascent_schema = AscentSchema()
paginated_ascents_schema = PaginatedAscentsSchema()
ascents_schema = AscentSchema(many=True)
