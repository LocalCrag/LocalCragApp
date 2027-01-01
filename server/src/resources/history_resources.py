from flask import jsonify
from flask.views import MethodView
from sqlalchemy import exists, or_, select
from sqlalchemy.orm import joinedload, selectinload

from extensions import db
from marshmallow_schemas.history_schema import paginated_history_schema
from models.area import Area
from models.crag import Crag
from models.history_item import HistoryItem
from models.line import Line
from models.sector import Sector
from models.user import User
from util.pagination import pagination_args
from util.secret_service import SecretService


def _object_loaders():
    """Per object type: model and the parents the history schema reads."""
    return {
        "Crag": (Crag, ()),
        "Sector": (Sector, (joinedload(Sector.crag),)),
        "Area": (Area, (joinedload(Area.sector).joinedload(Sector.crag),)),
        "Line": (Line, (joinedload(Line.area).joinedload(Area.sector).joinedload(Sector.crag),)),
    }


def _load_history_objects(history_items) -> list:
    """Load the objects of the given history items with one query per object type.

    `HistoryItem.object` is a generic relationship that fetches its target by primary key, one item at a
    time. Loading the targets and their parents up front puts them into the session, so that lookup is
    answered without a query. The caller has to keep the returned list alive while it serializes.
    """
    ids_by_type: dict[str, set] = {}
    for history_item in history_items:
        if history_item.object_id is not None:
            ids_by_type.setdefault(history_item.object_type, set()).add(history_item.object_id)
    loaders = _object_loaders()
    loaded = []
    for object_type, ids in ids_by_type.items():
        if object_type in loaders:
            model, options = loaders[object_type]
            loaded.extend(db.session.scalars(select(model).filter(model.id.in_(ids)).options(*options)).all())
    return loaded


class GetHistory(MethodView):

    def get(self):
        """
        Returns all history items in a paginated manner.
        """
        page, per_page = pagination_args()

        query = select(HistoryItem).options(selectinload(HistoryItem.created_by).joinedload(User.avatar))

        # Filter secret spots. An item is only shown if its object exists and is not secret. A secret parent
        # propagates its flag to all children, so checking the object itself is enough.
        if not SecretService.can_view_secrets():
            query = query.filter(
                or_(
                    *[
                        (HistoryItem.object_type == model.__name__)
                        & exists().where(model.id == HistoryItem.object_id, model.secret.is_(False))
                        for model in (Line, Area, Sector, Crag)
                    ]
                )
            )

        # Handle order
        query = query.order_by(HistoryItem.time_created.desc())

        # Paginate
        paginated_lines = db.paginate(query, page=page, per_page=per_page)

        # Keep the loaded objects referenced until the page is serialized, the session only holds them weakly
        history_objects = _load_history_objects(paginated_lines.items)
        response = paginated_history_schema.dump(paginated_lines)
        del history_objects

        return jsonify(response), 200
