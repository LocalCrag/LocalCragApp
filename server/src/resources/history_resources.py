from flask import jsonify
from flask.views import MethodView
from sqlalchemy import exists, or_, select

from extensions import db
from marshmallow_schemas.history_schema import paginated_history_schema
from models.area import Area
from models.crag import Crag
from models.history_item import HistoryItem
from models.line import Line
from models.sector import Sector
from util.pagination import pagination_args
from util.secret_service import SecretService


class GetHistory(MethodView):

    def get(self):
        """
        Returns all history items in a paginated manner.
        """
        page, per_page = pagination_args()

        query = select(HistoryItem)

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

        return jsonify(paginated_history_schema.dump(paginated_lines)), 200
