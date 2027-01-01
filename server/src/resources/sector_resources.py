from collections import Counter, defaultdict
from typing import List

from flask import jsonify, request
from flask.views import MethodView
from sqlalchemy import func, text
from sqlalchemy.orm import joinedload
from webargs.flaskparser import parser

from error_handling.http_exceptions.bad_request import BadRequest
from extensions import db
from marshmallow_schemas.search_schema import (
    sector_search_schema,
    sectors_search_schema,
)
from marshmallow_schemas.sector_schema import sector_schema, sectors_schema
from models.area import Area
from models.crag import Crag
from models.enums.history_item_type_enum import HistoryItemTypeEnum
from models.enums.line_type_enum import LineTypeEnum
from models.enums.publication_status_enum import PublicationStatusEnum
from models.history_item import HistoryItem
from models.instance_settings import InstanceSettings
from models.line import Line
from models.sector import Sector
from models.user import User
from resources.map_resources import create_or_update_markers
from util.auth_session import (
    get_session_identity,
    session_required,
)
from util.condicaster import (
    apply_condicaster_link,
    enqueue_condicaster_refresh,
    require_condicaster_quota,
)
from util.html_inline_styles import sanitize_wysiwyg_html
from util.propagating_boolean_attrs import (
    set_sector_parents_false,
    update_sector_propagating_boolean_attr,
)
from util.rules_emphasis import apply_rules_emphasis
from util.scheduled_closure import (
    apply_closable_configuration,
    finalize_closable_save,
    request_closure_materialization,
)
from util.secret_service import SecretService
from util.security_util import check_secret_spot_permission
from util.topo_entity_counts import attach_sector_counts
from util.topo_grade_distributions import add_sector_grade_distributions
from util.validators import validate_order_payload
from webargs_schemas.move_args import move_sector_args
from webargs_schemas.sector_args import sector_args


class MoveSector(MethodView):
    @session_required(moderator=True)
    def put(self, sector_slug):
        """
        Move a sector to a different crag.
        """
        payload = parser.parse(move_sector_args, request)
        target_crag_id = payload["cragId"]

        sector: Sector = Sector.find_by_slug(sector_slug)
        old_crag_id = sector.crag_id
        target_crag_id = Crag.find_by_id(target_crag_id).id

        if target_crag_id == old_crag_id:
            return sector_schema.dump(sector), 200

        # Close the gap in the old crag order
        db.session.execute(
            text(
                "UPDATE sectors SET order_index=order_index - 1 "
                "WHERE order_index > :order_index AND crag_id = :crag_id"
            ),
            {"order_index": sector.order_index, "crag_id": old_crag_id},
        )

        # Append to the end in the new crag
        sector.crag_id = target_crag_id
        sector.order_index = Sector.find_max_order_index(target_crag_id) + 1

        # If the target crag is secret or closed, propagate to the moved sector and descendants.
        target_crag: Crag = Crag.find_by_id(target_crag_id)
        if target_crag.secret and not sector.secret:
            update_sector_propagating_boolean_attr(sector, True, "secret")
        if target_crag.closed and not sector.closed:
            update_sector_propagating_boolean_attr(sector, True, "closed")

        db.session.add(sector)
        db.session.commit()
        # The closed flags depend on the parent chain, which has just changed.
        request_closure_materialization()

        return sector_search_schema.dump(sector), 200


class GetSectors(MethodView):

    def get(self, crag_slug):
        """
        Returns all sectors of a crag.
        """
        crag: Crag = Crag.find_by_slug(crag_slug)
        check_secret_spot_permission(crag)
        crag_id = crag.id
        sectors: Sector = Sector.return_all(
            filter=lambda: Sector.crag_id == crag_id, order_by=lambda: Sector.order_index.asc()
        )
        attach_sector_counts(sectors)
        SecretService.attach_secret_flags(sectors)
        dumped_sectors = sectors_schema.dump(sectors)
        add_sector_grade_distributions(dumped_sectors)
        return jsonify(dumped_sectors), 200


class FindSectorsByName(MethodView):
    @session_required(moderator=True)
    def get(self):
        """
        Returns all sectors whose name matches (case-insensitive, trimmed).
        Optionally excludes a sector by id via excludeId.
        """
        name = (request.args.get("name") or "").strip()
        if not name:
            return jsonify([]), 200
        exclude_id = (request.args.get("excludeId") or "").strip() or None
        query = Sector.query.options(joinedload(Sector.crag)).filter(func.lower(Sector.name) == name.lower())
        if exclude_id:
            query = query.filter(Sector.id != exclude_id)
        matches = query.order_by(Sector.name.asc()).all()
        return jsonify(sectors_search_schema.dump(matches)), 200


class GetSector(MethodView):
    def get(self, sector_slug):
        """
        Returns a detailed sector.
        @param sector_slug: Slug of the sector to return.
        """
        sector: Sector = Sector.find_by_slug(sector_slug)
        check_secret_spot_permission(sector)
        return sector_schema.dump(sector), 200


class CreateSector(MethodView):
    @session_required(moderator=True)
    def post(self, crag_slug):
        """
        Create a sector.
        """
        crag_id = Crag.get_id_by_slug(crag_slug)
        sector_data = parser.parse(sector_args, request)
        created_by = User.find_by_email(get_session_identity())

        new_sector: Sector = Sector()
        require_condicaster_quota(new_sector, sector_data["condicasterCragId"])
        new_sector.name = sector_data["name"].strip()
        new_sector.description = sanitize_wysiwyg_html(sector_data["description"])
        new_sector.short_description = sanitize_wysiwyg_html(sector_data["shortDescription"])
        new_sector.portrait_image_id = sector_data["portraitImage"]
        apply_rules_emphasis(
            new_sector, sanitize_wysiwyg_html(sector_data["rules"]), sector_data["rulesTitle"], is_create=True
        )
        new_sector.crag_id = crag_id
        new_sector.order_index = Sector.find_max_order_index(crag_id) + 1
        new_sector.secret = sector_data["secret"]
        new_sector.map_markers = create_or_update_markers(sector_data["mapMarkers"], new_sector)
        apply_condicaster_link(new_sector, sector_data["condicasterCragId"], sector_data.get("condicasterCragName"))

        apply_closable_configuration(new_sector, sector_data, "sector_id")
        if not new_sector.secret:
            set_sector_parents_false(new_sector, "secret")
        db.session.commit()
        enqueue_condicaster_refresh(new_sector.condicaster_crag_id)
        finalize_closable_save(new_sector)

        HistoryItem.create_history_item(HistoryItemTypeEnum.CREATED, new_sector, created_by)

        return sector_schema.dump(new_sector), 201


class UpdateSector(MethodView):
    @session_required(moderator=True)
    def put(self, sector_slug):
        """
        Edit a sector.
        @param sector_slug: Slug of the sector to update.
        """
        sector_data = parser.parse(sector_args, request)
        sector: Sector = Sector.find_by_slug(sector_slug)
        require_condicaster_quota(sector, sector_data["condicasterCragId"])

        sector.name = sector_data["name"].strip()
        sector.description = sanitize_wysiwyg_html(sector_data["description"])
        sector.short_description = sanitize_wysiwyg_html(sector_data["shortDescription"])
        sector.portrait_image_id = sector_data["portraitImage"]
        apply_rules_emphasis(
            sector, sanitize_wysiwyg_html(sector_data["rules"]), sector_data["rulesTitle"], is_create=False
        )
        update_sector_propagating_boolean_attr(sector, sector_data["secret"], "secret")
        apply_closable_configuration(sector, sector_data, "sector_id")
        apply_condicaster_link(sector, sector_data["condicasterCragId"], sector_data.get("condicasterCragName"))

        sector.map_markers = create_or_update_markers(sector_data["mapMarkers"], sector)
        db.session.add(sector)
        db.session.commit()
        enqueue_condicaster_refresh(sector.condicaster_crag_id)
        finalize_closable_save(sector)

        return sector_schema.dump(sector), 200


class DeleteSector(MethodView):
    @session_required(moderator=True)
    def delete(self, sector_slug):
        """
        Delete a sector.
        @param sector_slug: Slug of the sector to delete.
        """
        sector: Sector = Sector.find_by_slug(sector_slug)

        db.session.delete(sector)
        query = text(
            "UPDATE sectors SET order_index=order_index - 1 WHERE order_index > :order_index AND crag_id = :crag_id"
        )
        db.session.execute(query, {"order_index": sector.order_index, "crag_id": sector.crag_id})
        db.session.commit()

        return jsonify(None), 204


class UpdateSectorOrder(MethodView):
    @session_required(moderator=True)
    def put(self, crag_slug):
        """
        Changes the order index of sectors.
        """
        new_order = request.json
        crag_id = Crag.get_id_by_slug(crag_slug)
        sectors: List[Sector] = Sector.return_all(filter=lambda: Sector.crag_id == crag_id)

        if not validate_order_payload(new_order, sectors):
            raise BadRequest("New order doesn't match the requirements of the data to order.")

        for sector in sectors:
            sector.order_index = new_order[str(sector.id)]
            db.session.add(sector)

        db.session.commit()

        return jsonify(None), 200


class GetSectorGrades(MethodView):

    def get(self, sector_slug):
        """
        Returns the grades of all lines of a sector.
        """
        instance_settings = InstanceSettings.return_it()
        sector: Sector = Sector.find_by_slug(sector_slug)
        check_secret_spot_permission(sector)
        sector_id = sector.id
        query = (
            db.session.query(
                Line.type,
                Line.grade_scale,
                Line.user_grade_value if instance_settings.display_user_grades else Line.author_grade_value,
            )
            .join(Area)
            .filter(
                Area.sector_id == sector_id,
                Line.publication_status == PublicationStatusEnum.PUBLISHED,
            )
        )
        query = SecretService.apply_line_filter(query)
        result = query.all()

        response_data = {
            LineTypeEnum.BOULDER.value: defaultdict(Counter),
            LineTypeEnum.SPORT.value: defaultdict(Counter),
            LineTypeEnum.TRAD.value: defaultdict(Counter),
        }
        for lineType, gradeScale, gradeValue in result:
            response_data[lineType.value][gradeScale].update({gradeValue: 1})

        return jsonify(response_data), 200
