import uuid

from flask import jsonify
from flask.views import MethodView

from error_handling.http_exceptions.not_found import NotFound
from error_handling.http_exceptions.unauthorized import Unauthorized
from util.rock_explorer import assert_can_view_feature
from util.search_result_serialization import serialize_search_result
from util.secret_service import SecretService
from util.security_util import current_user_is_member
from util.suggestions import can_view_publication, optional_request_user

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
        if object_type == "RockExplorerFeature" and not _feature_visible(parsed_id):
            raise NotFound()
        if object_type != "User" and not SecretService.can_view_secrets() and SecretService.is_secret(parsed_id):
            raise NotFound()
        if object_type in _PUBLISHABLE and not _publication_visible(object_type, parsed_id):
            raise NotFound()
        serialized = serialize_search_result(object_type, parsed_id)
        if not serialized:
            raise NotFound()
        return jsonify(serialized), 200


_PUBLISHABLE = {"Line", "Area", "Sector", "Crag"}


def _publication_visible(object_type: str, object_id) -> bool:
    """Drafts only for their creator and moderators, rejected items for nobody, as on the detail pages."""
    from models.area import Area
    from models.crag import Crag
    from models.line import Line
    from models.sector import Sector

    model = {"Line": Line, "Area": Area, "Sector": Sector, "Crag": Crag}[object_type]
    entity = model.query.filter_by(id=object_id).first()
    return entity is not None and can_view_publication(entity, optional_request_user())


def _feature_visible(feature_id) -> bool:
    """Members see published features. A draft is visible only to its creator, as on the feature detail page."""
    from models.rock_explorer_feature import RockExplorerFeature

    if not current_user_is_member():
        return False
    feature = RockExplorerFeature.query.filter_by(id=feature_id).first()
    if feature is None:
        return False
    try:
        assert_can_view_feature(feature, optional_request_user())
    except Unauthorized:
        return False
    return True


def _parse_uuid(value: str):
    try:
        return uuid.UUID(str(value))
    except (ValueError, TypeError, AttributeError):
        return None
