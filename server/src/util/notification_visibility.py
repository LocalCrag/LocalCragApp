"""Whether a notification recipient may see the entity a notification points at.

Notifications store only an entity type and id. Before a notification is created
for a mention, and again whenever one is shown or mailed, the recipient's current
roles are checked against that entity: secret topo spots need secret access,
moderator tasks need a moderator, rock explorer features need a member (drafts their
creator), and draft or rejected topo entities follow the publication rules of their
detail pages.
"""

from __future__ import annotations

from extensions import db
from util.secret_spots_auth import user_can_view_secrets


def user_can_see_entity_ref(user, entity_type: str | None, entity_id) -> bool:
    """Like :func:`user_can_see_entity` for a stored ``(entity_type, entity_id)`` pair.

    Entities that no longer exist, and types without visibility rules, count as visible:
    there is nothing left to reveal, and the rest of the payload is built from the
    entity itself.
    """
    if not entity_type or entity_id is None:
        return True
    entity = _load_entity(entity_type, entity_id)
    if entity is None:
        return True
    return user_can_see_entity(user, entity)


def user_can_see_notification(user, notification) -> bool:
    """Whether ``user`` may see the entity ``notification`` names or links to.

    A suggestion review goes to the suggestion's author. The author keeps seeing their own
    line or topo image after a rejection, which hides it from everyone else, so the review
    message reaches them. Secret spots still need secret access.
    """
    from models.enums.notification_type_enum import NotificationTypeEnum

    if notification.type in (NotificationTypeEnum.SUGGESTION_PUBLISHED, NotificationTypeEnum.SUGGESTION_REJECTED):
        entity = _load_entity(notification.entity_type, notification.entity_id)
        if _is_own_publication(user, entity):
            return user_can_view_secrets(user) or not _is_secret_topo_entity(entity)
    return user_can_see_entity_ref(user, notification.entity_type, notification.entity_id)


def user_can_see_entity(user, entity) -> bool:
    """Whether ``user`` may see ``entity`` (a comment, topo entity, map marker or moderator task)."""
    from models.ascent import Ascent
    from models.comment import Comment
    from models.map_marker import MapMarker
    from models.moderator_task import ModeratorTask
    from models.rock_explorer_feature import RockExplorerFeature
    from util.rock_explorer import can_view_feature

    if entity is None:
        return True
    if user is None:
        return False
    if isinstance(entity, ModeratorTask):
        return bool(user.moderator or user.admin)
    if isinstance(entity, Comment):
        return user_can_see_entity(user, entity.object)
    if isinstance(entity, RockExplorerFeature):
        return can_view_feature(entity, user)
    if not _publication_visible(user, entity):
        return False
    if isinstance(entity, Ascent) and not _publication_visible(user, _related(entity, "line", "Line", "line_id")):
        return False
    if isinstance(entity, MapMarker) and not _publication_visible(
        user, _related(entity, "topo_image", "TopoImage", "topo_image_id")
    ):
        return False
    if user_can_view_secrets(user):
        return True
    if isinstance(entity, Ascent):
        return not _is_secret_line(_related(entity, "line", "Line", "line_id"))
    if isinstance(entity, MapMarker):
        return not _is_secret_map_marker(entity)
    return not _is_secret_topo_entity(entity)


def _publication_visible(user, entity) -> bool:
    """Drafts only for their creator and moderators, rejected entities for nobody, as on the detail pages."""
    if entity is None or not hasattr(entity, "publication_status"):
        return True
    if entity.publication_status is None:
        # Not flushed yet: the column default (published) applies on insert.
        return True
    from util.suggestions import can_view_publication

    return can_view_publication(entity, user)


def _is_own_publication(user, entity) -> bool:
    return (
        user is not None
        and entity is not None
        and hasattr(entity, "publication_status")
        and entity.created_by_id is not None
        and entity.created_by_id == user.id
    )


def _load_entity(entity_type: str | None, entity_id):
    if not entity_type or entity_id is None:
        return None
    model = _entity_models().get(entity_type)
    if model is None:
        return None
    return _get_by_id(model, entity_id)


def _get_by_id(model, entity_id):
    """Look up by ``id`` instead of the primary key, which is composite for TopoImage (area_id, file_id, id)."""
    with db.session.no_autoflush:
        return model.query.filter_by(id=entity_id).first()


def _entity_models() -> dict:
    from models.area import Area
    from models.ascent import Ascent
    from models.comment import Comment
    from models.crag import Crag
    from models.line import Line
    from models.map_marker import MapMarker
    from models.moderator_task import ModeratorTask
    from models.sector import Sector
    from models.topo_image import TopoImage

    return {
        "comment": Comment,
        "ascent": Ascent,
        "line": Line,
        "area": Area,
        "sector": Sector,
        "crag": Crag,
        "topo_image": TopoImage,
        "map_marker": MapMarker,
        "moderator_task": ModeratorTask,
    }


def _related(entity, relationship: str, model_name: str, fk: str):
    """Parent through the relationship, or by foreign key on objects not flushed yet."""
    if entity is None:
        return None
    value = getattr(entity, relationship, None)
    if value is not None:
        return value
    parent_id = getattr(entity, fk, None)
    if parent_id is None:
        return None
    from models.area import Area
    from models.crag import Crag
    from models.line import Line
    from models.sector import Sector
    from models.topo_image import TopoImage

    models = {"Line": Line, "Area": Area, "Sector": Sector, "Crag": Crag, "TopoImage": TopoImage}
    return _get_by_id(models[model_name], parent_id)


def _secret(entity) -> bool:
    return bool(entity is not None and getattr(entity, "secret", False))


def _is_secret_crag(crag) -> bool:
    return _secret(crag)


def _is_secret_sector(sector) -> bool:
    return _secret(sector) or _is_secret_crag(_related(sector, "crag", "Crag", "crag_id"))


def _is_secret_area(area) -> bool:
    return _secret(area) or _is_secret_sector(_related(area, "sector", "Sector", "sector_id"))


def _is_secret_line(line) -> bool:
    return _secret(line) or _is_secret_area(_related(line, "area", "Area", "area_id"))


def _is_secret_topo_image(image) -> bool:
    return _is_secret_area(_related(image, "area", "Area", "area_id"))


def _is_secret_map_marker(marker) -> bool:
    return (
        _is_secret_crag(_related(marker, "crag", "Crag", "crag_id"))
        or _is_secret_sector(_related(marker, "sector", "Sector", "sector_id"))
        or _is_secret_area(_related(marker, "area", "Area", "area_id"))
        or _is_secret_topo_image(_related(marker, "topo_image", "TopoImage", "topo_image_id"))
    )


def _is_secret_topo_entity(entity) -> bool:
    from models.area import Area
    from models.crag import Crag
    from models.line import Line
    from models.sector import Sector
    from models.topo_image import TopoImage

    if isinstance(entity, Line):
        return _is_secret_line(entity)
    if isinstance(entity, TopoImage):
        return _is_secret_topo_image(entity)
    if isinstance(entity, Area):
        return _is_secret_area(entity)
    if isinstance(entity, Sector):
        return _is_secret_sector(entity)
    if isinstance(entity, Crag):
        return _is_secret_crag(entity)
    return False
