from sqlalchemy import or_, select, union_all

from error_handling.http_exceptions.not_found import NotFound
from extensions import db
from models.area import Area
from models.crag import Crag
from models.enums.publication_status_enum import PublicationStatusEnum
from models.enums.rock_explorer_feature_status_enum import RockExplorerFeatureStatusEnum
from models.line import Line
from models.sector import Sector
from models.tag import Tag
from util.generic_relationships import check_object_exists
from util.secret_service import SecretService

TOPO_TAG_MODELS = {"Line": Line, "Area": Area, "Sector": Sector, "Crag": Crag}
ROCK_EXPLORER_TAG_TYPE = "RockExplorerFeature"


def can_tag_object(object_type, object_id) -> bool:
    """
    Whether the requesting user may tag the object.

    Crags, sectors, areas and lines must be visible to the user: secret spots need secret access and
    unpublished content follows the publication rules. Other types only need to exist.
    """
    model = TOPO_TAG_MODELS.get(object_type)
    if model is None:
        return check_object_exists(object_type, object_id)
    entity = db.session.get(model, object_id)
    if entity is None:
        return False
    if entity.secret and not SecretService.can_view_secrets():
        return False
    from util.suggestions import can_view_publication, optional_request_user

    return can_view_publication(entity, optional_request_user())


def tag_target_visible(tag, user) -> bool:
    """
    Whether a tag's target may be shown to the user.

    Topo drafts are shown to their creator and to moderators. Rejected targets are hidden from everyone.
    Rock explorer features are shown to members, and a rock explorer draft to its creator only.
    Tags of other types, and tags whose target is gone, are not filtered here.
    """
    if tag.object_type == ROCK_EXPLORER_TAG_TYPE:
        if tag.object is None:
            return True
        from util.rock_explorer import can_view_feature

        return can_view_feature(tag.object, user)
    if tag.object_type not in TOPO_TAG_MODELS or tag.object is None:
        return True
    from util.suggestions import can_view_publication

    return can_view_publication(tag.object, user)


def hidden_tag_ids_subquery(user):
    """Select the ids of tags whose target fails :func:`tag_target_visible` for the user."""
    from models.rock_explorer_feature import RockExplorerFeature
    from util.suggestions import publication_visibility_clause

    feature_hidden = [Tag.object_type == ROCK_EXPLORER_TAG_TYPE]
    if user is not None and user.member:
        feature_hidden.append(RockExplorerFeature.status == RockExplorerFeatureStatusEnum.DRAFT)
        feature_hidden.append(RockExplorerFeature.created_by_id != user.id)
    selects = [select(Tag.id).join(RockExplorerFeature, Tag.object_id == RockExplorerFeature.id).where(*feature_hidden)]
    for object_type, model in TOPO_TAG_MODELS.items():
        visible = or_(
            publication_visibility_clause(model, user, include_covered_projects=True),
            model.publication_status == PublicationStatusEnum.ARCHIVED,
        )
        selects.append(
            select(Tag.id).join(model, Tag.object_id == model.id).where(Tag.object_type == object_type, ~visible)
        )
    return select(union_all(*selects).subquery().c.id)


def set_tags(owner, tag_data, *, attribute: str = "tags", allowed_types: set[str] | None = None) -> None:
    """
    Replace an owner's tag collection (M2M to Tag) from [{objectType, objectId}, ...].

    Tags are find-or-created by (object_type, object_id), matching gallery write semantics.
    Targets that are new to the owner must be visible to the requesting user. A hidden target
    answers like a missing one.
    """
    current = {(tag.object_type, str(tag.object_id)) for tag in getattr(owner, attribute) or []}
    tags = []
    seen = set()
    for item in tag_data or []:
        object_type = item.get("objectType")
        object_id = item.get("objectId")
        if not object_type or not object_id:
            continue
        if allowed_types is not None and object_type not in allowed_types:
            continue
        key = (object_type, str(object_id))
        if key in seen:
            continue
        seen.add(key)
        if key not in current and not can_tag_object(object_type, object_id):
            raise NotFound(f"{object_type} with id {object_id} does not exist.")
        tag = Tag.query.filter_by(object_type=object_type, object_id=object_id).first()
        if not tag:
            tag = Tag()
            tag.object_type = object_type
            tag.object_id = object_id
        tags.append(tag)
    setattr(owner, attribute, tags)
