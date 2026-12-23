from flask import jsonify, request
from flask.views import MethodView
from webargs.flaskparser import parser

from error_handling.http_exceptions.bad_request import BadRequest
from error_handling.http_exceptions.not_found import NotFound
from extensions import db
from marshmallow_schemas.reactions_schema import ReactionUserListSchema
from models.ascent import Ascent
from models.comment import Comment
from models.enums.notification_type_enum import NotificationTypeEnum
from models.enums.rock_explorer_feature_status_enum import RockExplorerFeatureStatusEnum
from models.notification import Notification
from models.reaction import Reaction
from models.user import User
from util.auth_session import (
    get_session_identity,
    session_required,
)
from util.notifications import create_notification_for_user
from util.rate_limit import limit_by_account
from util.reactions import get_reactions_by_user
from util.secret_service import SecretService
from util.suggestions import can_view_publication
from webargs_schemas.reaction_args import reaction_args

# New reactions per user. Removing and adding a reaction again counts each time, so a
# create/delete loop cannot run unbounded.
REACTION_CREATE_BUCKET = "reaction-create"
REACTION_CREATE_MAX = 120
REACTION_CREATE_WINDOW = 60 * 60


def _can_view_ascent(ascent: Ascent) -> bool:
    line = ascent.line
    return not (line is not None and line.secret and not SecretService.can_view_secrets())


def _can_view_comment_target(comment: Comment, user: User) -> bool:
    """Mirror the visibility checks that comment creation applies to the commented object."""
    obj_type = comment.object_type
    target = comment.object
    if target is None:
        return False
    if obj_type == "RockExplorerFeature":
        if not user.member:
            return False
        if target.status == RockExplorerFeatureStatusEnum.DRAFT and target.created_by_id != user.id:
            return False
    if getattr(target, "secret", False) and not SecretService.can_view_secrets():
        return False
    if obj_type == "Ascent" and not _can_view_ascent(target):
        return False
    if obj_type == "Line" and not can_view_publication(target, user):
        return False
    return True


def _resolve_target(target_type: str, target_id: str, user: User):
    """Resolve the target, or raise not found if it does not exist or the caller may not see it.

    A hidden target gets the same answer as a missing one, so its existence is not revealed.
    """

    if target_type == "ascent":
        ascent = Ascent.find_by_id(target_id)
        if not _can_view_ascent(ascent):
            raise NotFound()
        return ascent

    if target_type == "comment":
        comment = Comment.find_by_id(target_id)
        if comment.is_deleted or not _can_view_comment_target(comment, user):
            raise NotFound()
        return comment

    raise BadRequest("Unsupported target type")


def _has_open_reaction_notification(owner_id, actor_id, target_type: str, target_id) -> bool:
    """Whether the owner still has a reaction notification from this user for this target that they did not dismiss.

    Removing and adding a reaction again then does not notify the owner a second time.
    """
    return db.session.query(
        Notification.query.filter(
            Notification.user_id == owner_id,
            Notification.actor_id == actor_id,
            Notification.type == NotificationTypeEnum.REACTION,
            Notification.entity_type == target_type,
            Notification.entity_id == target_id,
            Notification.dismissed_at.is_(None),
        ).exists()
    ).scalar()


class CreateReaction(MethodView):
    @session_required()
    def post(self, target_type: str, target_id: str):
        data = parser.parse(reaction_args, request)
        emoji = data["emoji"]

        user: User = User.find_by_email(get_session_identity())

        target = _resolve_target(target_type, target_id, user)

        # Disallow reacting to own content
        if getattr(target, "created_by_id", None) == user.id:
            raise BadRequest("Cannot react to your own content.")

        # One-per-user-per-target: create only if missing
        existing = (
            Reaction.query.filter(Reaction.created_by_id == user.id)
            .filter(Reaction.target_type == target_type)
            .filter(Reaction.target_id == target.id)
            .first()
        )
        if existing:
            raise BadRequest("Reaction already exists for this target.")

        limit_by_account(REACTION_CREATE_BUCKET, str(user.id), REACTION_CREATE_MAX, REACTION_CREATE_WINDOW)

        reaction = Reaction()
        reaction.target_type = target_type
        reaction.target_id = target.id
        reaction.emoji = emoji

        db.session.add(reaction)

        target_owner_id = getattr(target, "created_by_id", None)
        target_owner = User.find_by_id(target_owner_id) if target_owner_id else None
        if (
            target_owner
            and target_owner.id != user.id
            and not _has_open_reaction_notification(target_owner.id, user.id, target_type, target.id)
        ):
            db.session.add(
                create_notification_for_user(
                    target_owner.id,
                    NotificationTypeEnum.REACTION,
                    actor_id=user.id,
                    entity_type=target_type,
                    entity_id=target.id,
                )
            )
        db.session.commit()

        reactions = get_reactions_by_user(target_type, [str(target.id)]).get(str(target.id), [])
        return jsonify(ReactionUserListSchema(many=True).dump(reactions)), 201


class UpdateReaction(MethodView):
    @session_required()
    def put(self, target_type: str, target_id: str):
        data = parser.parse(reaction_args, request)
        emoji = data["emoji"]

        user: User = User.find_by_email(get_session_identity())

        target = _resolve_target(target_type, target_id, user)

        # Disallow reacting to own content
        if getattr(target, "created_by_id", None) == user.id:
            raise BadRequest("Cannot react to your own content.")

        reaction = (
            Reaction.query.filter(Reaction.created_by_id == user.id)
            .filter(Reaction.target_type == target_type)
            .filter(Reaction.target_id == target.id)
            .first()
        )

        if not reaction:
            raise NotFound("Reaction does not exist.")

        reaction.emoji = emoji
        db.session.add(reaction)
        db.session.commit()

        reactions = get_reactions_by_user(target_type, [str(target.id)]).get(str(target.id), [])
        return jsonify(ReactionUserListSchema(many=True).dump(reactions)), 200


class DeleteReaction(MethodView):
    @session_required()
    def delete(self, target_type: str, target_id: str):
        user: User = User.find_by_email(get_session_identity())

        target = _resolve_target(target_type, target_id, user)

        reaction = (
            Reaction.query.filter(Reaction.created_by_id == user.id)
            .filter(Reaction.target_type == target_type)
            .filter(Reaction.target_id == target_id)
            .first()
        )

        if reaction:
            db.session.delete(reaction)
            db.session.commit()

        reactions = get_reactions_by_user(target_type, [str(target.id)]).get(str(target.id), [])
        return jsonify(ReactionUserListSchema(many=True).dump(reactions)), 200
