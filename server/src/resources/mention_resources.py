import uuid

from flask import jsonify
from flask.views import MethodView

from error_handling.http_exceptions.not_found import NotFound
from util.rock_explorer import can_use_rock_explorer
from util.search_result_serialization import serialize_search_result
from util.secret_service import SecretService

_TYPE_TO_OBJECT = {
    "line": "Line",
    "area": "Area",
    "sector": "Sector",
    "crag": "Crag",
    "user": "User",
    "rock_explorer_feature": "RockExplorerFeature",
}


class GetMention(MethodView):
    """Return one mentioned entity in the same shape as a search hit.

    The client builds the address with the searchable router-link helpers.
    A missing or hidden entity is a 404.
    """

    def get(self, mention_type, mention_id):
        object_type = _TYPE_TO_OBJECT.get((mention_type or "").strip().lower())
        parsed_id = _parse_uuid(mention_id)
        if object_type is None or parsed_id is None:
            raise NotFound()
        if object_type == "RockExplorerFeature" and not can_use_rock_explorer():
            raise NotFound()
        if object_type != "User" and not SecretService.can_view_secrets() and SecretService.is_secret(parsed_id):
            raise NotFound()
        serialized = serialize_search_result(object_type, parsed_id)
        if not serialized:
            raise NotFound()
        return jsonify(serialized), 200


def _parse_uuid(value: str):
    try:
        return uuid.UUID(str(value))
    except (ValueError, TypeError, AttributeError):
        return None
