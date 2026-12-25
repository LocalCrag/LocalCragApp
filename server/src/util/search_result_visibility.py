from error_handling.http_exceptions.unauthorized import Unauthorized
from util.rock_explorer import assert_can_view_feature
from util.secret_service import SecretService
from util.security_util import current_user_is_member
from util.suggestions import can_view_publication, optional_request_user

_PUBLISHABLE = {"Line", "Area", "Sector", "Crag"}


def search_result_visible(object_type: str, object_id) -> bool:
    """Whether the caller may see the entity as a search hit, mention or recent search.

    Applies the rules of the detail pages: secret spots, draft and rejected topo items, and Rock Explorer features.
    """
    if object_type == "RockExplorerFeature" and not _feature_visible(object_id):
        return False
    if object_type != "User" and not SecretService.can_view_secrets() and SecretService.is_secret(object_id):
        return False
    if object_type in _PUBLISHABLE and not _publication_visible(object_type, object_id):
        return False
    return True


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
