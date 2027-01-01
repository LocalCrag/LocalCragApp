from sqlalchemy.orm import joinedload

from marshmallow_schemas.search_schema import (
    area_search_schema,
    crag_search_schema,
    line_search_schema,
    rock_explorer_feature_search_schema,
    sector_search_schema,
    user_search_schema,
)
from models.area import Area
from models.crag import Crag
from models.line import Line
from models.rock_explorer_feature import RockExplorerFeature
from models.sector import Sector
from models.user import User

_SEARCHABLE_TYPE_TO_OBJECT_TYPE = {
    "CRAG": "Crag",
    "SECTOR": "Sector",
    "AREA": "Area",
    "LINE": "Line",
    "USER": "User",
    "ROCK_EXPLORER_FEATURE": "RockExplorerFeature",
}


def searchable_type_to_object_type(type_value: str) -> str | None:
    return _SEARCHABLE_TYPE_TO_OBJECT_TYPE.get(type_value)


def _loaders():
    """Per object type: model, result type, schema and the parents its schema reads."""
    return {
        "Crag": (Crag, "CRAG", crag_search_schema, ()),
        "Sector": (Sector, "SECTOR", sector_search_schema, (joinedload(Sector.crag),)),
        "Area": (Area, "AREA", area_search_schema, (joinedload(Area.sector).joinedload(Sector.crag),)),
        "Line": (
            Line,
            "LINE",
            line_search_schema,
            (joinedload(Line.area).joinedload(Area.sector).joinedload(Sector.crag),),
        ),
        "User": (User, "USER", user_search_schema, (joinedload(User.avatar),)),
        "RockExplorerFeature": (
            RockExplorerFeature,
            "ROCK_EXPLORER_FEATURE",
            rock_explorer_feature_search_schema,
            (),
        ),
    }


def serialize_search_results(results) -> list:
    """Serialize `(object_type, object_id)` pairs in the given order, leaving out objects that no longer exist.

    Each object type is loaded with one query that also fetches the parents, so the
    number of statements does not grow with the number of results.
    """
    loaders = _loaders()
    ids_by_type: dict[str, list] = {}
    for object_type, object_id in results:
        if object_type in loaders:
            ids_by_type.setdefault(object_type, []).append(object_id)
    serialized = {}
    for object_type, ids in ids_by_type.items():
        model, result_type, schema, options = loaders[object_type]
        for obj in model.query.filter(model.id.in_(ids)).options(*options).all():
            serialized[(object_type, str(obj.id))] = {"type": result_type, "item": schema.dump(obj)}
    ordered = (serialized.get((object_type, str(object_id))) for object_type, object_id in results)
    return [item for item in ordered if item is not None]


def serialize_search_result(object_type: str, object_id):
    serialized = serialize_search_results([(object_type, object_id)])
    return serialized[0] if serialized else None
