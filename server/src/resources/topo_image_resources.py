from typing import List

from flask import jsonify, request
from flask.views import MethodView
from sqlalchemy import select, text
from sqlalchemy.orm import joinedload, selectinload
from webargs.flaskparser import parser

from error_handling.http_exceptions.bad_request import BadRequest
from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from marshmallow_schemas.search_schema import topo_image_search_schema
from marshmallow_schemas.topo_image_schema import topo_image_schema, topo_images_schema
from messages.messages import ResponseMessage
from models.area import Area
from models.enums.publication_status_enum import PublicationStatusEnum
from models.line import Line
from models.line_path import LinePath
from models.topo_image import TopoImage
from resources.map_resources import create_or_update_markers
from util.auth_session import (
    get_current_user,
    session_required,
)
from util.html_inline_styles import sanitize_wysiwyg_html
from util.propagating_boolean_attrs import update_line_propagating_boolean_attr
from util.scheduled_closure import request_closure_materialization
from util.secret_service import SecretService
from util.security_util import check_secret_spot_permission
from util.suggestions import (
    assert_ancestors_not_archived,
    assert_can_delete_publication,
    assert_can_view_publication,
    can_edit_publication,
    delete_topo_image,
    limit_suggestion_creation,
    line_path_listed,
    notify_moderators_of_submission,
    optional_request_user,
    publication_visibility_clause,
    replace_open_fa_suggestion_lines,
    require_not_suggestion_banned,
    require_suggest_or_moderator,
)
from util.validators import validate_order_payload
from webargs_schemas.move_args import move_topo_image_args
from webargs_schemas.topo_image_args import topo_image_args

# Archive pages stay small: each image includes its line paths.
DEFAULT_TOPO_IMAGE_PAGE_SIZE = 8
MAX_TOPO_IMAGE_PAGE_SIZE = 50
_TOPO_IMAGE_LOAD_OPTIONS = (
    joinedload(TopoImage.file),
    selectinload(TopoImage.line_paths).joinedload(LinePath.line),
    selectinload(TopoImage.map_markers),
)


def _dump_listed_topo_images(topo_images, viewer):
    """Serialize topo images and drop line paths the viewer should not see."""
    lines = [line_path.line for topo_image in topo_images for line_path in topo_image.line_paths]
    SecretService.attach_secret_flags(lines)
    include_secret = SecretService.can_view_secrets()
    payloads = topo_images_schema.dump(topo_images)
    for topo_image in payloads:
        replace_open_fa_suggestion_lines(topo_image.get("linePaths") or [], viewer)
    if not include_secret:
        for topo_image in payloads:
            topo_image["linePaths"] = [
                line_path for line_path in topo_image["linePaths"] if not line_path["line"]["secret"]
            ]
    for topo_image in payloads:
        topo_image["linePaths"] = [
            line_path
            for line_path in topo_image["linePaths"]
            if line_path_listed(topo_image.get("publicationStatus"), line_path["line"], viewer)
        ]
    return payloads


class AddTopoImage(MethodView):
    @session_required()
    def post(self, area_slug):
        """
        Adds a topo image to the area. Non-moderators create a draft when suggestions are enabled.
        """
        actor = get_current_user()
        require_suggest_or_moderator(actor)
        area = Area.find_by_slug(area_slug)
        check_secret_spot_permission(area)
        assert_ancestors_not_archived(area)
        area_id = area.id
        topo_image_data = parser.parse(topo_image_args, request)
        limit_suggestion_creation(actor)

        new_topo_image: TopoImage = TopoImage()
        new_topo_image.file_id = topo_image_data["image"]
        new_topo_image.title = topo_image_data["title"]
        new_topo_image.description = sanitize_wysiwyg_html(topo_image_data["description"])
        new_topo_image.area_id = area_id
        new_topo_image.order_index = TopoImage.find_max_order_index(area_id) + 1
        new_topo_image.publication_status = (
            PublicationStatusEnum.PUBLISHED if actor.moderator else PublicationStatusEnum.DRAFT
        )
        new_topo_image.map_markers = create_or_update_markers(topo_image_data["mapMarkers"], new_topo_image)

        db.session.add(new_topo_image)
        if new_topo_image.publication_status == PublicationStatusEnum.DRAFT:
            db.session.flush()
            notify_moderators_of_submission(actor, "topo_image", new_topo_image.id)
        db.session.commit()

        return topo_image_schema.dump(new_topo_image), 201


class UpdateTopoImage(MethodView):
    @session_required()
    def put(self, image_id):
        topo_image_data = parser.parse(topo_image_args, request)
        topo_image: TopoImage = TopoImage.find_by_id(image_id)
        actor = get_current_user()
        check_secret_spot_permission(topo_image.area)
        if not can_edit_publication(actor, topo_image):
            raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
        # A barred account keeps its drafts but can no longer change them. Moderators are never barred.
        require_not_suggestion_banned(actor)

        topo_image.title = topo_image_data["title"]
        topo_image.description = sanitize_wysiwyg_html(topo_image_data["description"])
        topo_image.map_markers = create_or_update_markers(topo_image_data["mapMarkers"], topo_image)
        db.session.add(topo_image)
        db.session.commit()

        return topo_image_schema.dump(topo_image), 200


class MoveTopoImage(MethodView):
    @session_required(moderator=True)
    def put(self, image_id):
        """Move a topo image to a different area.

        - Moves the topo image to the target area (appends at end).
        - Moves all lines connected via line paths of this topo image to the target area.
        - Deletes any line paths for those moved lines that still belong to topo images in the *old* area.
        """
        payload = parser.parse(move_topo_image_args, request)
        target_area_id = payload["areaId"]

        topo_image: TopoImage = TopoImage.find_by_id(image_id)
        old_area_id = topo_image.area_id
        target_area_id = Area.find_by_id(target_area_id).id

        if target_area_id == old_area_id:
            return topo_image_schema.dump(topo_image), 200

        # Determine affected line ids (lines connected to this topo image)
        affected_line_ids = [lp.line_id for lp in topo_image.line_paths]

        # Close the ordering gap in old area
        db.session.execute(
            text(
                "UPDATE topo_images SET order_index=order_index - 1 "
                "WHERE order_index > :order_index AND area_id = :area_id"
            ),
            {"order_index": topo_image.order_index, "area_id": old_area_id},
        )

        # Move topo image (append to end in new area)
        topo_image.area_id = target_area_id
        topo_image.order_index = TopoImage.find_max_order_index(target_area_id) + 1
        db.session.add(topo_image)

        # Move connected lines to target area
        if affected_line_ids:
            Line.query.filter(Line.id.in_(affected_line_ids)).update(
                {Line.area_id: target_area_id},
                synchronize_session=False,
            )

            # If the target area is secret or closed, each moved line must match.
            target_area = Area.find_by_id(target_area_id)
            if target_area.secret or target_area.closed:
                moved_lines = Line.query.filter(Line.id.in_(affected_line_ids)).all()
                for line in moved_lines:
                    if target_area.secret and not line.secret:
                        update_line_propagating_boolean_attr(line, True, "secret")
                    if target_area.closed and not line.closed:
                        update_line_propagating_boolean_attr(line, True, "closed")

                    db.session.add(line)

            # Delete line paths for moved lines that still point to topo images in the old area
            # (i.e. the topo_image referenced by the line path still belongs to old_area_id).
            (
                db.session.query(LinePath)
                .filter(LinePath.line_id.in_(affected_line_ids))
                .filter(LinePath.topo_image.has(TopoImage.area_id == old_area_id))
                .delete(synchronize_session=False)
            )

        db.session.commit()
        # The closed flags depend on the parent chain, which has just changed.
        request_closure_materialization()
        return topo_image_search_schema.dump(topo_image), 200


class DeleteTopoImage(MethodView):
    @session_required()
    def delete(self, image_id):
        """
        Delete a topo image.
        @param image_id: ID of the topo image to delete.
        """
        image: TopoImage = TopoImage.find_by_id(image_id)
        assert_can_delete_publication(get_current_user(), image)

        delete_topo_image(image)
        query = text(
            "UPDATE topo_images SET order_index=order_index - 1 WHERE "
            "order_index > :order_index AND area_id = :area_id"
        )
        db.session.execute(query, {"order_index": image.order_index, "area_id": image.area_id})
        db.session.commit()

        return jsonify(None), 204


class GetTopoImages(MethodView):

    def get(self, area_slug):
        """
        Returns topo images of an area.

        Without ``page``, the response is the full list (the live wall). With ``page``,
        the response is ``{"items", "hasNext"}`` so a large archive can be loaded in chunks.
        """
        archived = request.args.get("archived", False, type=bool)  # default: hide archived topo images
        page = request.args.get("page", type=int)
        order_direction = request.args.get("order_direction") or "asc"
        if order_direction not in ("asc", "desc"):
            raise BadRequest("Invalid order by query parameters")

        area = Area.find_by_slug(area_slug)
        check_secret_spot_permission(area)
        area_id = area.id
        viewer = optional_request_user()
        status_filter = (
            TopoImage.publication_status == PublicationStatusEnum.ARCHIVED
            if archived
            else publication_visibility_clause(TopoImage, viewer)
        )

        if page is None:
            topo_images: List[TopoImage] = TopoImage.return_all(
                filter=lambda: [
                    status_filter,
                    TopoImage.area_id == area_id,
                ],
                order_by=lambda: TopoImage.order_index.asc(),
                options=_TOPO_IMAGE_LOAD_OPTIONS,
            )
            return jsonify(_dump_listed_topo_images(topo_images, viewer)), 200

        if page < 1:
            raise BadRequest("Invalid page")
        per_page = request.args.get("per_page", type=int) or DEFAULT_TOPO_IMAGE_PAGE_SIZE
        if per_page < 1 or per_page > MAX_TOPO_IMAGE_PAGE_SIZE:
            raise BadRequest("Invalid per_page")

        order_column = TopoImage.order_index.asc() if order_direction == "asc" else TopoImage.order_index.desc()
        query = (
            select(TopoImage)
            .where(status_filter, TopoImage.area_id == area_id)
            .options(*_TOPO_IMAGE_LOAD_OPTIONS)
            .order_by(order_column, TopoImage.id.asc())
        )
        paginated = db.paginate(query, page=page, per_page=per_page, error_out=False)
        return (
            jsonify(
                {
                    "items": _dump_listed_topo_images(paginated.items, viewer),
                    "hasNext": paginated.has_next,
                }
            ),
            200,
        )


class GetTopoImage(MethodView):
    def get(self, image_id):
        """
        Returns a detailed topo image.
        @param image_id: ID of the topo image to return.
        """
        topo_image: TopoImage = TopoImage.find_by_id(image_id)
        check_secret_spot_permission(topo_image.area)
        viewer = optional_request_user()
        assert_can_view_publication(topo_image, viewer)
        # Same filtering as the area list, including secret lines on a public area.
        return _dump_listed_topo_images([topo_image], viewer)[0], 200


class UpdateTopoImageOrder(MethodView):
    @session_required(moderator=True)
    def put(self, area_slug):
        """
        Changes the order index of topo images. Only works on unarchived topo images.
        """
        new_order = request.json
        area_id = Area.get_id_by_slug(area_slug)
        topo_images: List[TopoImage] = TopoImage.return_all(
            filter=lambda: [
                TopoImage.area_id == area_id,
                TopoImage.publication_status.in_([PublicationStatusEnum.PUBLISHED, PublicationStatusEnum.DRAFT]),
            ]
        )

        if not validate_order_payload(new_order, topo_images):
            raise BadRequest("New order doesn't match the requirements of the data to order.")

        for topo_image in topo_images:
            topo_image.order_index = new_order[str(topo_image.id)]
            db.session.add(topo_image)

        db.session.commit()

        return jsonify(None), 200
