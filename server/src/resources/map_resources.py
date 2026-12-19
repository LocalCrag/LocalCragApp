import uuid
from typing import List

from flask import jsonify, request
from flask.views import MethodView
from sqlalchemy import and_, or_
from sqlalchemy.orm import joinedload

from error_handling.http_exceptions.bad_request import BadRequest
from extensions import db
from models.area import Area
from models.crag import Crag
from models.enums.map_marker_type_enum import (
    MapMarkerType,
    disabled_marker_types_area,
    disabled_marker_types_crag,
    disabled_marker_types_sector,
    disabled_marker_types_topo_image,
)
from models.map_marker import MapMarker
from models.sector import Sector
from models.topo_image import TopoImage
from util.html_inline_styles import sanitize_wysiwyg_html
from util.secret_service import SecretService
from util.suggestions import can_view_publication, optional_request_user


class GetMarkers(MethodView):

    def get(self):
        """
        Returns a list of map markers. The markers can be configured by query params.
        """
        query_params = request.args
        query = MapMarker.query

        # Show different types of markers based on the parent entity
        # For region (no query params): Show all crags
        # For crag: Show all sectors
        # For sector: Show all areas
        # For area: Show all topo images
        if "area-id" in query_params:
            query = query.filter(
                or_(
                    and_(
                        MapMarker.topo_image.has(area_id=query_params["area-id"]),
                        MapMarker.type == MapMarkerType.TOPO_IMAGE,
                    ),
                    and_(MapMarker.area_id == query_params["area-id"], MapMarker.type != MapMarkerType.AREA),
                )
            )
        elif "sector-id" in query_params:
            query = query.filter(
                or_(
                    and_(MapMarker.area.has(sector_id=query_params["sector-id"]), MapMarker.type == MapMarkerType.AREA),
                    and_(MapMarker.sector_id == query_params["sector-id"], MapMarker.type != MapMarkerType.SECTOR),
                )
            )
        elif "crag-id" in query_params:
            query = query.filter(
                or_(
                    and_(MapMarker.sector.has(crag_id=query_params["crag-id"]), MapMarker.type == MapMarkerType.SECTOR),
                    and_(MapMarker.crag_id == query_params["crag-id"], MapMarker.type != MapMarkerType.CRAG),
                )
            )
        else:
            query = query.filter(MapMarker.type == MapMarkerType.CRAG)
            query = query.join(Crag, MapMarker.crag_id == Crag.id)

        # Filter out secret spots if the user is not allowed to see them
        if not SecretService.can_view_secrets():
            query = query.filter(
                and_(
                    or_(MapMarker.crag.has(secret=False), MapMarker.crag_id.is_(None)),
                    or_(MapMarker.sector.has(secret=False), MapMarker.sector_id.is_(None)),
                    or_(MapMarker.area.has(secret=False), MapMarker.area_id.is_(None)),
                    # A topo image marker carries only the image. Its area decides.
                    or_(
                        MapMarker.topo_image.has(TopoImage.area.has(secret=False)),
                        MapMarker.topo_image_id.is_(None),
                    ),
                )
            )

        markers: List[MapMarker] = query.options(
            joinedload(MapMarker.crag),
            joinedload(MapMarker.sector).joinedload(Sector.crag),
            joinedload(MapMarker.area).joinedload(Area.sector).joinedload(Sector.crag),
            joinedload(MapMarker.topo_image).joinedload(TopoImage.area).joinedload(Area.sector).joinedload(Sector.crag),
        ).all()
        viewer = optional_request_user()

        # Convert markers to GeoJSON
        markers_geo_json = {"type": "FeatureCollection", "features": []}
        for marker in markers:
            if marker.topo_image is not None and not can_view_publication(marker.topo_image, viewer):
                continue
            marker_geo_json = {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [marker.lng, marker.lat]},
                "properties": {
                    "id": str(marker.id),
                    "name": marker.name,
                    "description": marker.description,
                    "type": marker.type.value,
                },
            }
            if marker.crag is not None:
                marker_geo_json["properties"]["crag"] = {
                    "id": marker.crag.id,
                    "slug": marker.crag.slug,
                    "name": marker.crag.name,
                    "description": marker.crag.description,
                }
                if marker.type == MapMarkerType.CRAG:
                    marker_geo_json["properties"]["name"] = marker.crag.name
                else:
                    marker_geo_json["properties"]["name"] = marker.name
            if marker.sector is not None:
                marker_geo_json["properties"]["sector"] = {
                    "id": marker.sector.id,
                    "slug": marker.sector.slug,
                    "name": marker.sector.name,
                    "description": marker.sector.description,
                    "crag": {
                        "slug": marker.sector.crag.slug,
                    },
                }
                if marker.type == MapMarkerType.SECTOR:
                    marker_geo_json["properties"]["name"] = marker.sector.name
                else:
                    marker_geo_json["properties"]["name"] = marker.name
            if marker.area is not None:
                marker_geo_json["properties"]["area"] = {
                    "id": marker.area.id,
                    "slug": marker.area.slug,
                    "name": marker.area.name,
                    "description": marker.area.description,
                    "sector": {
                        "slug": marker.area.sector.slug,
                        "crag": {
                            "slug": marker.area.sector.crag.slug,
                        },
                    },
                }
                if marker.type == MapMarkerType.AREA:
                    marker_geo_json["properties"]["name"] = marker.area.name
                else:
                    marker_geo_json["properties"]["name"] = marker.name
            if marker.topo_image is not None:
                marker_geo_json["properties"]["topoImage"] = {
                    "id": marker.topo_image.id,
                    "title": marker.topo_image.title,
                    "description": marker.topo_image.description,
                    "area": {
                        "slug": marker.topo_image.area.slug,
                        "sector": {
                            "slug": marker.topo_image.area.sector.slug,
                            "crag": {
                                "slug": marker.topo_image.area.sector.crag.slug,
                            },
                        },
                    },
                }
                marker_geo_json["properties"]["name"] = marker.topo_image.title
            markers_geo_json["features"].append(marker_geo_json)
        return jsonify(markers_geo_json), 200


def _marker_id_key(value) -> str | None:
    """Return a canonical marker id, or None when the value is empty or not a UUID."""
    if value is None or value == "":
        return None
    try:
        return str(uuid.UUID(str(value)))
    except (ValueError, TypeError, AttributeError):
        return None


def create_or_update_markers(markers_json: List[dict], parent_entity) -> List[MapMarker]:
    """
    Creates or updates a list of map markers. Markers that are no longer in the list are deleted.
    """
    # Topo images can only have one marker
    if isinstance(parent_entity, TopoImage) and len(markers_json) > 1:
        raise BadRequest("Topo images can only have one map marker.")

    # Areas can only have one AREA type map marker
    if isinstance(parent_entity, Area):
        area_markers_count = sum(1 for marker in markers_json if marker["type"] == MapMarkerType.AREA)
        if area_markers_count > 1:
            raise BadRequest("Areas can only have one AREA type map marker.")

    # Sectors can only have one SECTOR type map marker
    if isinstance(parent_entity, Sector):
        sector_markers_count = sum(1 for marker in markers_json if marker["type"] == MapMarkerType.SECTOR)
        if sector_markers_count > 1:
            raise BadRequest("Sectors can only have one SECTOR type map marker.")

    # Crags can only have one CRAG type map marker
    if isinstance(parent_entity, Crag):
        crag_markers_count = sum(1 for marker in markers_json if marker["type"] == MapMarkerType.CRAG)
        if crag_markers_count > 1:
            raise BadRequest("Crags can only have one CRAG type map marker.")

    # A client id may only update a pin already on this crag, sector, area, or topo image.
    # Loading MapMarker by id alone would let a suggestion move another spot's pin.
    current_markers: List[MapMarker] = list(parent_entity.map_markers)
    owned_markers = {}
    for marker in current_markers:
        marker_key = _marker_id_key(marker.id)
        if marker_key is not None:
            owned_markers[marker_key] = marker

    markers_to_save = []
    for marker_json in markers_json:
        validate_marker_type(marker_json, parent_entity)
        supplied_id = marker_json.get("id")
        if supplied_id:
            marker = owned_markers.get(_marker_id_key(supplied_id))
            if marker is None:
                raise BadRequest("Map marker does not belong to this spot.")
        else:
            marker = MapMarker()
        markers_to_save.append((marker, marker_json))

    new_markers = []
    for marker, marker_json in markers_to_save:
        marker.lat = marker_json["lat"]
        marker.lng = marker_json["lng"]
        marker.name = marker_json["name"]
        marker.description = sanitize_wysiwyg_html(marker_json["description"])
        marker.type = marker_json["type"]
        new_markers.append(marker)
        db.session.add(marker)

    # Identify the map markers that are no longer in the updated list
    new_marker_ids = {marker.id for marker in new_markers}
    markers_to_delete = [marker for marker in current_markers if marker.id not in new_marker_ids]

    # Delete the map markers that are no longer connected to the entity
    for marker in markers_to_delete:
        db.session.delete(marker)

    return new_markers


def validate_marker_type(marker_json: dict, parent_entity):
    """
    Validates the type of a map marker based on the parent entity.
    """
    if isinstance(parent_entity, Crag) and marker_json["type"] in disabled_marker_types_crag:
        raise BadRequest(f"Map marker type '{marker_json['type'].value}' is not allowed for crags.")
    if isinstance(parent_entity, Sector) and marker_json["type"] in disabled_marker_types_sector:
        raise BadRequest(f"Map marker type '{marker_json['type'].value}' is not allowed for sectors.")
    if isinstance(parent_entity, Area) and marker_json["type"] in disabled_marker_types_area:
        raise BadRequest(f"Map marker type '{marker_json['type'].value}' is not allowed for areas.")
    if isinstance(parent_entity, TopoImage) and marker_json["type"] in disabled_marker_types_topo_image:
        raise BadRequest(f"Map marker type '{marker_json['type'].value}' is not allowed for topo images.")
