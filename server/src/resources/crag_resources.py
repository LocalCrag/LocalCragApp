from collections import Counter, defaultdict

from flask import jsonify, request
from flask.views import MethodView
from sqlalchemy import func, text
from webargs.flaskparser import parser

from error_handling.http_exceptions.bad_request import BadRequest
from extensions import db
from marshmallow_schemas.crag_schema import crag_schema, crags_schema
from marshmallow_schemas.search_schema import crags_search_schema
from models.area import Area
from models.ascent import Ascent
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
from util.propagating_boolean_attrs import update_crag_propagating_boolean_attr
from util.rules_emphasis import apply_rules_emphasis
from util.scheduled_closure import (
    apply_closable_configuration,
    finalize_closable_save,
)
from util.secret_service import SecretService
from util.security_util import check_secret_spot_permission
from util.topo_entity_counts import attach_crag_counts
from util.topo_grade_distributions import add_crag_grade_distributions
from util.validators import validate_order_payload
from webargs_schemas.crag_args import crag_args


class GetCrags(MethodView):

    def get(self):
        """
        Returns all crags.
        """
        crags: Crag = Crag.return_all(order_by=lambda: Crag.order_index.asc())
        attach_crag_counts(crags)
        SecretService.attach_secret_flags(crags)
        dumped_crags = crags_schema.dump(crags)
        add_crag_grade_distributions(dumped_crags)
        return jsonify(dumped_crags), 200


class FindCragsByName(MethodView):
    @session_required(moderator=True)
    def get(self):
        """
        Returns all crags whose name matches (case-insensitive, trimmed).
        Optionally excludes a crag by id via excludeId.
        """
        name = (request.args.get("name") or "").strip()
        if not name:
            return jsonify([]), 200
        exclude_id = (request.args.get("excludeId") or "").strip() or None
        query = Crag.query.filter(func.lower(Crag.name) == name.lower())
        if exclude_id:
            query = query.filter(Crag.id != exclude_id)
        matches = query.order_by(Crag.name.asc()).all()
        return jsonify(crags_search_schema.dump(matches)), 200


class GetCrag(MethodView):
    def get(self, crag_slug):
        """
        Returns a detailed crag.
        @param crag_slug: Slug of the crag to return.
        """
        crag: Crag = Crag.find_by_slug(slug=crag_slug)
        check_secret_spot_permission(crag)
        return crag_schema.dump(crag), 200


class CreateCrag(MethodView):
    @session_required(moderator=True)
    def post(self):
        """
        Create a crag.
        """
        crag_data = parser.parse(crag_args, request)
        created_by = User.find_by_email(get_session_identity())

        new_crag: Crag = Crag()
        require_condicaster_quota(new_crag, crag_data["condicasterCragId"])
        new_crag.name = crag_data["name"].strip()
        new_crag.description = sanitize_wysiwyg_html(crag_data["description"])
        new_crag.short_description = sanitize_wysiwyg_html(crag_data["shortDescription"])
        apply_rules_emphasis(
            new_crag, sanitize_wysiwyg_html(crag_data["rules"]), crag_data["rulesTitle"], is_create=True
        )
        new_crag.portrait_image_id = crag_data["portraitImage"]
        new_crag.secret = crag_data["secret"]
        new_crag.order_index = Crag.find_max_order_index() + 1
        new_crag.map_markers = create_or_update_markers(crag_data["mapMarkers"], new_crag)
        apply_condicaster_link(new_crag, crag_data["condicasterCragId"], crag_data.get("condicasterCragName"))

        apply_closable_configuration(new_crag, crag_data, "crag_id")
        db.session.commit()
        enqueue_condicaster_refresh(new_crag.condicaster_crag_id)
        finalize_closable_save(new_crag)

        HistoryItem.create_history_item(HistoryItemTypeEnum.CREATED, new_crag, created_by)

        return crag_schema.dump(new_crag), 201


class UpdateCrag(MethodView):
    @session_required(moderator=True)
    def put(self, crag_slug):
        """
        Edit a crag.
        @param crag_slug: Slug of the crag to update.
        """
        crag_data = parser.parse(crag_args, request)
        crag: Crag = Crag.find_by_slug(crag_slug)
        require_condicaster_quota(crag, crag_data["condicasterCragId"])

        crag.name = crag_data["name"].strip()
        crag.description = sanitize_wysiwyg_html(crag_data["description"])
        crag.short_description = sanitize_wysiwyg_html(crag_data["shortDescription"])
        apply_rules_emphasis(crag, sanitize_wysiwyg_html(crag_data["rules"]), crag_data["rulesTitle"], is_create=False)
        crag.portrait_image_id = crag_data["portraitImage"]
        update_crag_propagating_boolean_attr(crag, crag_data["secret"], "secret")
        apply_closable_configuration(crag, crag_data, "crag_id")
        apply_condicaster_link(crag, crag_data["condicasterCragId"], crag_data.get("condicasterCragName"))

        crag.map_markers = create_or_update_markers(crag_data["mapMarkers"], crag)
        db.session.add(crag)
        db.session.commit()
        enqueue_condicaster_refresh(crag.condicaster_crag_id)
        finalize_closable_save(crag)

        return crag_schema.dump(crag), 200


class DeleteCrag(MethodView):
    @session_required(moderator=True)
    def delete(self, crag_slug):
        """
        Delete a crag.
        @param crag_slug: Slug of the crag to delete.
        """
        crag: Crag = Crag.find_by_slug(crag_slug)

        db.session.delete(crag)
        query = text("UPDATE crags SET order_index=order_index - 1 WHERE order_index > :order_index")
        db.session.execute(query, {"order_index": crag.order_index})
        db.session.commit()

        return jsonify(None), 204


class UpdateCragOrder(MethodView):
    @session_required(moderator=True)
    def put(self):
        """
        Changes the order index of crags.
        """
        new_order = request.json
        crags = Crag.return_all()

        if not validate_order_payload(new_order, crags):
            raise BadRequest("New order doesn't match the requirements of the data to order.")

        for crag in crags:
            crag.order_index = new_order[str(crag.id)]
            db.session.add(crag)

        db.session.commit()

        return jsonify(None), 200


class GetCragGrades(MethodView):

    def get(self, crag_slug):
        """
        Returns the grades of all lines of a crag.
        """
        instance_settings = InstanceSettings.return_it()
        crag: Crag = Crag.find_by_slug(crag_slug)
        check_secret_spot_permission(crag)
        crag_id = crag.id
        query = (
            db.session.query(
                Line.type,
                Line.grade_scale,
                Line.user_grade_value if instance_settings.display_user_grades else Line.author_grade_value,
            )
            .join(Area)
            .join(Sector)
            .filter(
                Sector.crag_id == crag_id,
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


class GetCragSeason(MethodView):

    def get(self, crag_slug):
        """
        Get the number of ascents for a crag for each month of the year.
        """
        crag: Crag = Crag.find_by_slug(crag_slug)
        check_secret_spot_permission(crag)

        # Query for all ascent dates for the crag. Secret lines stay out of the
        # public chart even when the crag itself is visible.
        query = (
            db.session.query(Ascent.date)
            .join(Line)
            .join(Area)
            .join(Sector)
            .filter(Ascent.date.isnot(None))
            .filter(Sector.crag_id == crag.id)
        )
        ascents = SecretService.apply_line_filter(query).all()

        # Initialize dictionary to store counts
        season_counts = {i: 0 for i in range(1, 13)}

        # Count ascents for each month
        for ascent in ascents:
            month = ascent.date.month
            if month in season_counts:
                season_counts[month] += 1

        # Normalize the counts to a percentage of the total ascents
        total_ascents = sum(season_counts.values())
        if total_ascents > 0:
            season_counts = {k: v / total_ascents for k, v in season_counts.items()}

        return season_counts
