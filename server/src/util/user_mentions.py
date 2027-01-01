"""Notify users when a saved text newly mentions them."""

from __future__ import annotations

import re
import uuid

from flask import has_request_context
from sqlalchemy import event
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import get_history

from models.enums.notification_type_enum import NotificationTypeEnum
from models.notification import Notification
from models.user import User
from util.notifications import create_notification_for_user
from util.rate_limit import take_from_account_budget

# Users one author may newly notify by mentions per hour, over all texts they save.
# Without it an account could reach many users by posting and editing comments, each
# with new mentions. Moderators, admins and the superadmin are exempt.
MENTION_NOTIFICATION_BUCKET = "mention-notify"
MENTION_NOTIFICATION_MAX = 30
MENTION_NOTIFICATION_WINDOW = 60 * 60

_BUTTON_TAG = re.compile(r"<button\b[^>]*>", re.IGNORECASE)
_ATTR = re.compile(r"""data-mention-(type|id)=["']([^"']+)["']""", re.IGNORECASE)


def user_mention_ids(html: str | None) -> set[uuid.UUID]:
    """User ids stored on mention buttons in HTML."""
    if not html:
        return set()
    found: set[uuid.UUID] = set()
    for tag in _BUTTON_TAG.findall(html):
        attrs = {name.lower(): value for name, value in _ATTR.findall(tag)}
        if attrs.get("type", "").lower() != "user":
            continue
        try:
            found.add(uuid.UUID(attrs["id"]))
        except (KeyError, ValueError):
            continue
    return found


def added_user_mention_ids(previous_html: list[str], current_html: list[str]) -> set[uuid.UUID]:
    """User ids present in the current texts and absent from the previous ones."""
    previous: set[uuid.UUID] = set()
    current: set[uuid.UUID] = set()
    for html in previous_html:
        previous |= user_mention_ids(html)
    for html in current_html:
        current |= user_mention_ids(html)
    return current - previous


def register_user_mention_listener() -> None:
    """Notify on flush for every session, including the session tests swap in."""
    if event.contains(Session, "before_flush", notify_user_mentions_before_flush):
        return
    event.listen(Session, "before_flush", notify_user_mentions_before_flush)


def notify_user_mentions_before_flush(session: Session, _flush_context, _instances) -> None:
    """Create one notification per user newly mentioned on an object in this flush.

    The previous HTML comes from SQLAlchemy's attribute history, so save methods
    do not keep their own copies. A user already mentioned in any text on the
    object is not notified again when another of its texts mentions them too.
    A user is notified at most once per object: removing a mention and adding
    it back in a later save does not notify them again.

    An author who used up the hourly budget (MENTION_NOTIFICATION_MAX) still saves
    the text, and the mentions past the budget create no notification. The save is
    not rejected, because this runs inside the flush of every save that holds rich
    text, where a failure would discard what the author wrote.

    A draft is hidden from most users, so their mentions in it create no notification
    when it is saved. When a moderator publishes the draft, every mention in it counts
    as new. The notifications then name the draft's author and use the author's budget.
    """
    if session.info.get("notifying_user_mentions"):
        return
    if not has_request_context():
        return
    from util.auth_session import get_current_user

    actor = get_current_user()
    if actor is None:
        return

    session.info["notifying_user_mentions"] = True
    try:
        _create_mention_notifications(session, actor)
    finally:
        session.info.pop("notifying_user_mentions", None)


def _create_mention_notifications(session: Session, actor) -> None:
    pending: list[tuple[object, str, set[uuid.UUID], object]] = []
    for obj in list(session.new) + list(session.dirty):
        entity_type, fields = _mention_columns(obj)
        if entity_type is None:
            continue
        previous, current = _html_before_and_after(obj, fields)
        author = actor
        if _is_being_published(obj):
            previous = []
            with session.no_autoflush:
                author = obj.created_by or actor
        added = added_user_mention_ids(previous, current)
        added.discard(author.id)
        if not added:
            continue
        if obj.id is None:
            obj.id = uuid.uuid4()
        pending.append((obj, entity_type, added, author))
    if not pending:
        return

    from util.notification_visibility import user_can_see_entity

    wanted = set().union(*(ids for _obj, _entity_type, ids, _author in pending))
    with session.no_autoflush:
        found = {user.id: user for user in session.query(User).filter(User.id.in_(wanted)).all()}
        # Skip recipients who may not see the mentioned text, e.g. a secret spot or a moderator task.
        visible = [
            (
                obj,
                entity_type,
                {user_id for user_id in ids if user_id in found and user_can_see_entity(found[user_id], obj)},
                author,
            )
            for obj, entity_type, ids, author in pending
        ]
    for obj, entity_type, ids, author in visible:
        ids = ids - _already_notified(session, entity_type, obj.id, ids)
        for user_id in _within_mention_budget(author, ids):
            session.add(
                create_notification_for_user(
                    user_id,
                    NotificationTypeEnum.USER_MENTION,
                    actor_id=author.id,
                    entity_type=entity_type,
                    entity_id=obj.id,
                )
            )


def _is_being_published(obj) -> bool:
    """Whether this flush turns a draft line or topo image into a published one."""
    if not hasattr(obj, "publication_status"):
        return False
    from models.enums.publication_status_enum import PublicationStatusEnum

    history = get_history(obj, "publication_status")
    return PublicationStatusEnum.PUBLISHED in history.added and PublicationStatusEnum.DRAFT in history.deleted


def _within_mention_budget(actor, user_ids: set[uuid.UUID]) -> list[uuid.UUID]:
    """The users the author may still notify this hour. Counts them against the author's budget."""
    ordered = sorted(user_ids, key=str)
    if actor.moderator or actor.admin or actor.superadmin:
        return ordered
    granted = take_from_account_budget(
        MENTION_NOTIFICATION_BUCKET,
        str(actor.id),
        len(ordered),
        MENTION_NOTIFICATION_MAX,
        MENTION_NOTIFICATION_WINDOW,
    )
    return ordered[:granted]


def _already_notified(session: Session, entity_type: str, entity_id, user_ids: set[uuid.UUID]) -> set[uuid.UUID]:
    """Users who already have a mention notification for this object."""
    if not user_ids:
        return set()
    with session.no_autoflush:
        rows = (
            session.query(Notification.user_id)
            .filter(
                Notification.type == NotificationTypeEnum.USER_MENTION,
                Notification.entity_type == entity_type,
                Notification.entity_id == entity_id,
                Notification.user_id.in_(user_ids),
            )
            .all()
        )
    return {_as_uuid(row.user_id) for row in rows}


def _as_uuid(value) -> uuid.UUID:
    return value if isinstance(value, uuid.UUID) else uuid.UUID(str(value))


def _html_before_and_after(obj, fields: tuple[str, ...]) -> tuple[list[str], list[str]]:
    previous: list[str] = []
    current: list[str] = []
    for name in fields:
        history = get_history(obj, name)
        previous.extend(_strings(history.deleted))
        previous.extend(_strings(history.unchanged))
        current.extend(_strings(history.added))
        current.extend(_strings(history.unchanged))
    return previous, current


def _strings(values) -> list[str]:
    return [value for value in values if isinstance(value, str)]


def _mention_columns(obj) -> tuple[str | None, tuple[str, ...]]:
    for model, entity_type, fields in _mention_fields():
        if isinstance(obj, model):
            return entity_type, fields
    return None, ()


def _mention_fields():
    from models.area import Area
    from models.comment import Comment
    from models.crag import Crag
    from models.line import Line
    from models.map_marker import MapMarker
    from models.menu_page import MenuPage
    from models.moderator_task import ModeratorTask
    from models.post import Post
    from models.region import Region
    from models.sector import Sector
    from models.topo_image import TopoImage

    return (
        (Comment, "comment", ("message",)),
        (Line, "line", ("description",)),
        (Area, "area", ("description", "short_description")),
        (Sector, "sector", ("description", "short_description", "rules")),
        (Crag, "crag", ("description", "short_description", "rules")),
        (Region, "region", ("description", "rules")),
        (Post, "post", ("text",)),
        (MenuPage, "menu_page", ("text",)),
        (TopoImage, "topo_image", ("description",)),
        (MapMarker, "map_marker", ("description",)),
        (ModeratorTask, "moderator_task", ("description",)),
    )


def mention_target(entity_type: str | None, entity_id) -> tuple[str | None, str | None]:
    """Relative frontend path and a short label for the text that contains the mention."""
    if not entity_type or entity_id is None:
        return None, None
    if entity_type == "comment":
        return _comment_target(entity_id)
    if entity_type == "line":
        return _line_target(entity_id)
    if entity_type == "area":
        return _area_target(entity_id)
    if entity_type == "sector":
        return _sector_target(entity_id)
    if entity_type == "crag":
        return _crag_target(entity_id)
    if entity_type == "region":
        from models.region import Region

        region = Region.query.filter_by(id=entity_id).first()
        if region is None:
            return None, None
        return "/topo", region.name
    if entity_type == "post":
        from models.post import Post

        post = Post.query.filter_by(id=entity_id).first()
        if post is None:
            return None, None
        return f"/news/{post.slug}", post.title
    if entity_type == "menu_page":
        from models.menu_page import MenuPage

        page = MenuPage.query.filter_by(id=entity_id).first()
        if page is None:
            return None, None
        return f"/pages/{page.slug}", page.title
    if entity_type == "topo_image":
        return _topo_image_target(entity_id)
    if entity_type == "map_marker":
        return _map_marker_target(entity_id)
    if entity_type == "moderator_task":
        from models.moderator_task import ModeratorTask
        from util.moderator_task_links import moderator_task_list_link

        task = ModeratorTask.query.filter_by(id=entity_id).first()
        if task is None:
            return None, None
        return moderator_task_list_link(task), task.title
    return None, None


def _comment_target(entity_id):
    from flask import current_app

    from models.ascent import Ascent
    from models.comment import Comment
    from util.email_helpers import build_comment_action_link

    comment = Comment.query.filter_by(id=entity_id).first()
    if comment is None:
        return None, None
    host = current_app.config["FRONTEND_HOST"].rstrip("/")
    absolute = build_comment_action_link(comment)
    path = absolute.removeprefix(host) if absolute.startswith(host) else None
    obj = comment.object
    label = None
    if isinstance(obj, Ascent) and obj.line is not None:
        label = obj.line.name
    elif obj is not None and getattr(obj, "title", None):
        label = obj.title
    elif obj is not None and getattr(obj, "name", None):
        label = obj.name
    return path or None, label


def _line_target(entity_id):
    from models.line import Line

    line = Line.query.filter_by(id=entity_id).first()
    area = line.area if line is not None else None
    sector = area.sector if area is not None else None
    crag = sector.crag if sector is not None else None
    if line is None or area is None or sector is None or crag is None:
        return None, line.name if line is not None else None
    return (
        f"/topo/{crag.slug}/{sector.slug}/{area.slug}/{line.slug}",
        line.name,
    )


def _area_target(entity_id):
    from models.area import Area

    area = Area.query.filter_by(id=entity_id).first()
    sector = area.sector if area is not None else None
    crag = sector.crag if sector is not None else None
    if area is None or sector is None or crag is None:
        return None, area.name if area is not None else None
    return f"/topo/{crag.slug}/{sector.slug}/{area.slug}", area.name


def _sector_target(entity_id):
    from models.sector import Sector

    sector = Sector.query.filter_by(id=entity_id).first()
    crag = sector.crag if sector is not None else None
    if sector is None or crag is None:
        return None, sector.name if sector is not None else None
    return f"/topo/{crag.slug}/{sector.slug}", sector.name


def _crag_target(entity_id):
    from models.crag import Crag

    crag = Crag.query.filter_by(id=entity_id).first()
    if crag is None:
        return None, None
    return f"/topo/{crag.slug}", crag.name


def _topo_image_target(entity_id):
    from models.topo_image import TopoImage

    image = TopoImage.query.filter_by(id=entity_id).first()
    area = image.area if image is not None else None
    sector = area.sector if area is not None else None
    crag = sector.crag if sector is not None else None
    if image is None or area is None or sector is None or crag is None:
        return None, image.title if image is not None else None
    return (
        f"/topo/{crag.slug}/{sector.slug}/{area.slug}/topo-images#{image.id}",
        image.title or area.name,
    )


def _map_marker_target(entity_id):
    from models.map_marker import MapMarker

    marker = MapMarker.query.filter_by(id=entity_id).first()
    if marker is None:
        return None, None
    label = marker.name
    if marker.area_id:
        path, area_label = _area_target(marker.area_id)
        return path, label or area_label
    if marker.sector_id:
        path, sector_label = _sector_target(marker.sector_id)
        return path, label or sector_label
    if marker.crag_id:
        path, crag_label = _crag_target(marker.crag_id)
        return path, label or crag_label
    if marker.topo_image_id:
        path, image_label = _topo_image_target(marker.topo_image_id)
        return path, label or image_label
    return None, label
