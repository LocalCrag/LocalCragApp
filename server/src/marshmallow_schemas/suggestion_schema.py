from marshmallow import fields

from extensions import ma
from marshmallow_schemas.base_entity_schema import BaseEntityMinSchema
from marshmallow_schemas.line_path_schema import LinePathSchemaForLines
from marshmallow_schemas.topo_image_schema import TopoImageSchema
from marshmallow_schemas.user_schema import UserMinSchema


class SuggestionLineSchema(BaseEntityMinSchema):
    name = fields.String()
    slug = fields.String()
    color = fields.String()
    createdBy = fields.Nested(UserMinSchema, attribute="created_by", allow_none=True)
    linePaths = fields.Method("get_line_paths")
    faSuggestionForProject = fields.Method("get_fa_suggestion_for_project")
    cragSlug = fields.String(attribute="crag_slug")
    sectorSlug = fields.String(attribute="sector_slug")
    areaSlug = fields.String(attribute="area_slug")
    cragName = fields.String(attribute="area.sector.crag.name")
    sectorName = fields.String(attribute="area.sector.name")
    areaName = fields.String(attribute="area.name")

    def get_line_paths(self, line):
        """An FA suggestion has no drawing of its own, so show the project's."""
        source = line
        if line.fa_suggestion_for_project is not None and not line.line_paths:
            source = line.fa_suggestion_for_project
        return LinePathSchemaForLines(many=True).dump(source.line_paths)

    def get_fa_suggestion_for_project(self, line):
        target = line.fa_suggestion_for_project
        area = target.area if target is not None else None
        sector = area.sector if area is not None else None
        crag = sector.crag if sector is not None else None
        if target is None or crag is None:
            return None
        return {
            "name": target.name,
            "slug": target.slug,
            "cragSlug": crag.slug,
            "sectorSlug": sector.slug,
            "areaSlug": area.slug,
        }


class SuggestionTopoImageSchema(TopoImageSchema):
    createdBy = fields.Nested(UserMinSchema, attribute="created_by", allow_none=True)
    cragSlug = fields.String(attribute="area.sector.crag.slug")
    sectorSlug = fields.String(attribute="area.sector.slug")
    areaSlug = fields.String(attribute="area.slug")
    cragName = fields.String(attribute="area.sector.crag.name")
    sectorName = fields.String(attribute="area.sector.name")
    areaName = fields.String(attribute="area.name")


class SuggestionQueueSchema(ma.Schema):
    lines = fields.List(fields.Nested(SuggestionLineSchema))
    topoImages = fields.List(fields.Nested(SuggestionTopoImageSchema))


suggestion_queue_schema = SuggestionQueueSchema()
