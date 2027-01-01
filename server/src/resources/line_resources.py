from flask import jsonify, request
from flask.views import MethodView
from sqlalchemy import and_, func, nullslast, or_, select
from sqlalchemy.orm import joinedload, selectinload
from webargs.flaskparser import parser

from error_handling.http_exceptions.bad_request import BadRequest
from error_handling.http_exceptions.not_found import NotFound
from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from marshmallow_schemas.line_schema import (
    line_schema,
    lines_schema,
    paginated_lines_schema,
)
from marshmallow_schemas.search_schema import line_search_schema, lines_search_schema
from marshmallow_schemas.video_schema import video_schema
from messages.messages import ResponseMessage
from models.area import Area
from models.ascent import Ascent
from models.crag import Crag
from models.enums.history_item_type_enum import HistoryItemTypeEnum
from models.enums.line_type_enum import LineTypeEnum
from models.enums.publication_status_enum import PublicationStatusEnum
from models.history_item import HistoryItem
from models.instance_settings import InstanceSettings
from models.line import Line
from models.line_path import LinePath
from models.sector import Sector
from models.topo_image import TopoImage
from models.user import User
from models.video import Video
from util.assumed_grade import normalize_assumed_grade_bounds
from util.auth_session import (
    get_current_user,
    get_session_identity,
    session_required,
    verify_session_in_request,
)
from util.closed_project import apply_closed_project_claim
from util.html_inline_styles import sanitize_wysiwyg_html
from util.line_list_query_args import parse_line_list_filters
from util.line_list_sql_filters import apply_get_lines_advanced_filters
from util.pagination import pagination_args
from util.propagating_boolean_attrs import (
    set_line_parents_false,
    update_line_propagating_boolean_attr,
)
from util.scheduled_closure import (
    apply_closable_configuration,
    finalize_closable_save,
    request_closure_materialization,
)
from util.secret_service import SecretService
from util.security_util import check_secret_spot_permission
from util.suggestions import (
    assert_ancestors_not_archived,
    assert_can_delete_publication,
    assert_can_view_publication,
    can_edit_publication,
    limit_suggestion_creation,
    notify_moderators_of_submission,
    optional_request_user,
    publication_visibility_clause,
    require_not_suggestion_banned,
    require_suggest_or_moderator,
)
from util.topo_entity_counts import attach_line_ascent_counts
from util.validators import cross_validate_grade
from util.videos import VideoValidationError, normalize_line_videos
from util.voting import update_grades_and_rating
from webargs_schemas.line_args import cross_validate_line_args, line_args
from webargs_schemas.move_args import move_line_args
from webargs_schemas.video_args import VideosArgsSchema


def _open_project_climbed_suggestion(project: Line) -> Line | None:
    """The one open draft that proposes a grade for this project."""
    if project is None or project.id is None:
        return None
    return (
        Line.query.filter(
            Line.fa_suggestion_for_project_id == project.id,
            Line.publication_status == PublicationStatusEnum.DRAFT,
        )
        .order_by(Line.time_created.desc())
        .first()
    )


def _project_update_target(area: Area, line_data, user: User) -> Line | None:
    """The published project a climbed-project suggestion will update."""
    fa_suggestion_for_project_id = line_data.get("faSuggestionForProject")
    if not fa_suggestion_for_project_id:
        return None
    if user.moderator:
        raise BadRequest("Edit the project directly.")
    target = Line.find_by_id(fa_suggestion_for_project_id)
    # The area is checked by the caller. A line can also be secret on its own.
    check_secret_spot_permission(target)
    if target.area_id != area.id or target.publication_status != PublicationStatusEnum.PUBLISHED:
        raise BadRequest("Only a published project in this area can be updated.")
    if target.author_grade_value >= 0:
        raise BadRequest("Only a project can be updated this way.")
    if line_data["authorGradeValue"] < 0:
        raise BadRequest("Propose a grade for the project.")
    if _open_project_climbed_suggestion(target) is not None:
        raise BadRequest("PROJECT_CLIMBED_ALREADY_SUGGESTED")
    return target


def _apply_line_videos(line: Line, normalized) -> None:
    """Update a video row when the client sends its id. Anything else is a new row."""
    incoming = [Video.from_dict(item, index) for index, item in enumerate(normalized or [])]
    if video_schema.dump(line.videos, many=True) == video_schema.dump(incoming, many=True):
        return
    existing = {video.id: video for video in line.videos}
    seen = set()
    kept = []
    for index, fresh in enumerate(incoming):
        match = existing.get(fresh.id) if fresh.id and fresh.id not in seen else None
        if match is None:
            # An id that is not already on this line would collide or attach another row.
            fresh.id = None
            fresh.order_index = index
            kept.append(fresh)
            continue
        seen.add(match.id)
        match.order_index = index
        match.copy_content_from(fresh)
        kept.append(match)
    line.videos = kept


class MoveLine(MethodView):
    @session_required(moderator=True)
    def put(self, line_slug):
        """
        Move a line to a different area.
        """
        payload = parser.parse(move_line_args, request)
        target_area_id = payload["areaId"]

        line: Line = Line.find_by_slug(line_slug)
        old_area_id = line.area_id
        target_area_id = Area.find_by_id(target_area_id).id

        if target_area_id == old_area_id:
            return line_schema.dump(line), 200

        # Moving a line invalidates existing line paths (they belong to topo images of the old area).
        # Delete all LinePath entries for this line.
        LinePath.query.filter_by(line_id=line.id).delete(synchronize_session=False)

        line.area_id = target_area_id

        # Secret handling: a public line moved into a secret area becomes secret.
        target_area: Area = Area.find_by_id(target_area_id)
        if target_area.secret and not line.secret:
            update_line_propagating_boolean_attr(line, True, "secret")
        if target_area.closed and not line.closed:
            update_line_propagating_boolean_attr(line, True, "closed")

        db.session.add(line)
        db.session.commit()
        # The closed flags depend on the parent chain, which has just changed.
        request_closure_materialization()
        return line_search_schema.dump(line), 200


def _primary_topo_sort_subqueries():
    """
    Sort keys for the line's primary topo path (lowest order_index_for_line), matching client topo order.
    """
    topo_image_order = (
        select(TopoImage.order_index)
        .select_from(LinePath)
        .join(TopoImage, LinePath.topo_image_id == TopoImage.id)
        .where(LinePath.line_id == Line.id)
        .order_by(LinePath.order_index_for_line.asc())
        .limit(1)
        .correlate(Line)
        .scalar_subquery()
    )
    line_path_order = (
        select(LinePath.order_index)
        .where(LinePath.line_id == Line.id)
        .order_by(LinePath.order_index_for_line.asc())
        .limit(1)
        .correlate(Line)
        .scalar_subquery()
    )
    return topo_image_order, line_path_order


class GetLinesForLineEditor(MethodView):
    @session_required()
    def get(self, area_slug):
        """
        Returns all lines of an area which is needed for the line select in the line editor.
        """
        viewer = get_current_user()
        area = Area.find_by_slug(area_slug)
        check_secret_spot_permission(area)
        query = Line.query.filter(
            Line.area_id == area.id,
            publication_visibility_clause(Line, viewer, include_covered_projects=True),
        )
        query = SecretService.apply_line_filter(query)
        if viewer.moderator:
            query = query.filter(
                or_(
                    Line.publication_status != PublicationStatusEnum.DRAFT,
                    and_(Line.publication_status == PublicationStatusEnum.DRAFT, Line.created_by_id == viewer.id),
                )
            )
        else:
            query = query.filter(
                Line.publication_status == PublicationStatusEnum.DRAFT,
                Line.created_by_id == viewer.id,
            )
        lines = query.order_by(Line.name).all()
        return jsonify(lines_schema.dump(lines)), 200


class FindLinesByName(MethodView):
    @session_required(moderator=True)
    def get(self):
        """
        Returns all lines whose name matches (case-insensitive, trimmed).
        Optionally excludes a line by id via excludeId.
        """
        name = (request.args.get("name") or "").strip()
        if not name:
            return jsonify([]), 200
        exclude_id = (request.args.get("excludeId") or "").strip() or None
        query = Line.query.options(joinedload(Line.area).joinedload(Area.sector).joinedload(Sector.crag)).filter(
            func.lower(Line.name) == name.lower(),
            publication_visibility_clause(Line, get_current_user(), include_covered_projects=True),
        )
        if exclude_id:
            query = query.filter(Line.id != exclude_id)
        matches = query.order_by(Line.name.asc()).all()
        return jsonify(lines_search_schema.dump(matches)), 200


class GetLines(MethodView):

    def get(self):
        """
        Returns all lines in a paginated manner.
        """
        instance_settings = InstanceSettings.return_it()
        list_filters = parse_line_list_filters(request)

        crag_slug = request.args.get("crag_slug")
        sector_slug = request.args.get("sector_slug")
        area_slug = request.args.get("area_slug")
        page, per_page = pagination_args()
        order_by = request.args.get("order_by") or None
        order_direction = request.args.get("order_direction") or "asc"
        archived = request.args.get("archived", False, type=bool)  # default: hide archived lines

        if order_by not in [
            "grade_value",
            "name",
            "rating",
            "ascent_count",
            "time_created",
            "topo_position",
            None,
        ] or order_direction not in [
            "asc",
            "desc",
        ]:
            raise BadRequest("Invalid order by query parameters")

        # Filter for crag, sector or area. The archive view is the archived status; the default view hides it.
        viewer = optional_request_user()
        status_filter = (
            Line.publication_status == PublicationStatusEnum.ARCHIVED
            if archived
            else publication_visibility_clause(Line, viewer)
        )
        query = select(Line).filter(status_filter).join(Area).join(Sector).join(Crag)
        if crag_slug:
            query = query.filter(Crag.slug == crag_slug)
        if sector_slug:
            query = query.filter(Sector.slug == sector_slug)
        if area_slug:
            query = query.filter(Area.slug == area_slug)
        # Filter secret spots
        query = SecretService.apply_line_filter(query)

        user_for_filters = None
        if list_filters.climb_filter != "any":
            verify_session_in_request(optional=True)
            identity = get_session_identity()
            user_for_filters = User.find_by_email(identity) if identity else None

        query = apply_get_lines_advanced_filters(query, list_filters, instance_settings, user_for_filters)

        query = query.options(
            joinedload(Line.area).joinedload(Area.sector).joinedload(Sector.crag),
            selectinload(Line.line_paths).joinedload(LinePath.topo_image),
        )

        # Handle order
        if order_by and order_direction:
            if order_by == "topo_position":
                topo_image_order, line_path_order = _primary_topo_sort_subqueries()
                # UI asc/desc is inverted vs topo guide order (lower order_index = later in list).
                topo_sort_direction = "desc" if order_direction == "asc" else "asc"
                # Topo indices are scoped per area; parent order_index breaks ties across areas/sectors/crags.
                query = query.order_by(
                    nullslast(getattr(Crag.order_index, topo_sort_direction)()),
                    nullslast(getattr(Sector.order_index, topo_sort_direction)()),
                    nullslast(getattr(Area.order_index, topo_sort_direction)()),
                    nullslast(getattr(topo_image_order, topo_sort_direction)()),
                    nullslast(getattr(line_path_order, topo_sort_direction)()),
                    Line.id,
                )
            else:
                if order_by == "grade_value":
                    order_by = "user_grade_value" if instance_settings.display_user_grades else "author_grade_value"
                elif order_by == "rating":
                    order_by = "user_rating" if instance_settings.display_user_ratings else "author_rating"
                if order_by == "ascent_count":
                    order_attribute = select(func.count(Ascent.id)).where(Ascent.line_id == Line.id).scalar_subquery()
                else:
                    order_attribute = getattr(Line, order_by)
                if order_by == "name":
                    order_attribute = func.lower(order_attribute)
                # Order by Line.id as a tie-breaker to prevent duplicate entries in paginate
                query = query.order_by(nullslast(getattr(order_attribute, order_direction)()), Line.id)

        paginated_lines = db.paginate(query, page=page, per_page=per_page)
        attach_line_ascent_counts(paginated_lines.items)
        SecretService.attach_secret_flags(paginated_lines.items)

        return jsonify(paginated_lines_schema.dump(paginated_lines)), 200


class GetLine(MethodView):
    def get(self, line_slug):
        """
        Returns a detailed line.
        @param line_slug: Slug of the line to return.
        """
        line: Line = Line.find_by_slug(line_slug)
        check_secret_spot_permission(line)
        assert_can_view_publication(line)
        payload = line_schema.dump(line)
        viewer = optional_request_user()
        # An FA suggestion has no drawing of its own, so show the project's line paths.
        if line.publication_status == PublicationStatusEnum.DRAFT and line.fa_suggestion_for_project is not None:
            from marshmallow_schemas.line_path_schema import LinePathSchemaForLines

            payload["linePaths"] = LinePathSchemaForLines(many=True).dump(line.fa_suggestion_for_project.line_paths)
        pending = _open_project_climbed_suggestion(line)
        if pending is not None:
            may_see = viewer is not None and (viewer.moderator or pending.created_by_id == viewer.id)
            payload["pendingProjectClimbedSuggestion"] = {
                "slug": pending.slug if may_see else None,
                "own": viewer is not None and pending.created_by_id == viewer.id,
            }
        return payload, 200


class CreateLine(MethodView):
    @session_required()
    def post(self, area_slug):
        """
        Creates a line. Moderators publish immediately. Other accounts create a draft when suggestions are enabled.
        """
        area = Area.find_by_slug(area_slug)
        # Before anything else, so a secret area answers like a slug that does not exist.
        check_secret_spot_permission(area)
        line_data = parser.parse(line_args, request, validate=cross_validate_line_args)
        created_by = get_current_user()
        # A climbed project can be suggested even when other suggestions are turned off.
        # Gym mode has no suggestions at all, including that project update.
        settings = InstanceSettings.return_it()
        if (settings is not None and settings.gym_mode) or not line_data.get("faSuggestionForProject"):
            require_suggest_or_moderator(created_by)
        else:
            # The instance setting does not apply here, but a per-account ban still does.
            require_not_suggestion_banned(created_by)
        assert_ancestors_not_archived(area)

        if not cross_validate_grade(line_data["authorGradeValue"], line_data["gradeScale"], line_data["type"]):
            raise BadRequest("Grade scale, value and line type do not match.")

        project_update = _project_update_target(area, line_data, created_by)
        limit_suggestion_creation(created_by)
        new_line: Line = Line()

        new_line.name = line_data["name"].strip()
        new_line.description = sanitize_wysiwyg_html(line_data["description"])
        new_line.color = line_data.get("color", None)
        try:
            _apply_line_videos(new_line, normalize_line_videos(line_data["videos"], existing=None))
        except VideoValidationError as error:
            raise BadRequest(str(error)) from error
        new_line.type = line_data["type"]
        new_line.grade_scale = line_data["gradeScale"]
        new_line.author_grade_value = line_data["authorGradeValue"]
        new_line.user_grade_value = line_data["authorGradeValue"]
        new_line.assumed_grade_min, new_line.assumed_grade_max = normalize_assumed_grade_bounds(
            line_data["authorGradeValue"],
            line_data.get("assumedGradeMin"),
            line_data.get("assumedGradeMax"),
            line_data["gradeScale"],
            line_data["type"],
        )
        new_line.starting_position = line_data["startingPosition"]
        new_line.drying = line_data["drying"]
        new_line.author_rating = line_data["authorRating"]
        new_line.user_rating = line_data["authorRating"]

        if new_line.author_grade_value >= 0:
            new_line.fa_year = line_data["faYear"]
            new_line.fa_date = line_data["faDate"]
            new_line.fa_name = line_data["faName"]
        else:
            new_line.fa_year = None
            new_line.fa_name = None
            new_line.fa_date = None

        apply_closed_project_claim(
            new_line,
            line_data.get("projectOwner"),
            line_data.get("projectClosedSince"),
            line_data.get("projectOwnerUserId"),
        )

        new_line.routesetter = line_data["routesetter"]
        new_line.set_date = line_data["setDate"]

        if new_line.type == LineTypeEnum.SPORT:
            new_line.bolter = line_data["bolter"]
            new_line.bolt_date = line_data["boltDate"]
        else:
            new_line.bolter = None
            new_line.bolt_date = None

        new_line.variant = line_data["variant"]
        new_line.eliminate = line_data["eliminate"]
        new_line.traverse = line_data["traverse"]
        new_line.highball = line_data["highball"]
        new_line.morpho = line_data["morpho"]
        new_line.lowball = line_data["lowball"]
        new_line.no_topout = line_data["noTopout"]
        new_line.bad_dropzone = line_data["badDropzone"]
        new_line.child_friendly = line_data["childFriendly"]

        new_line.roof = line_data["roof"]
        new_line.slab = line_data["slab"]
        new_line.vertical = line_data["vertical"]
        new_line.overhang = line_data["overhang"]

        new_line.athletic = line_data["athletic"]
        new_line.technical = line_data["technical"]
        new_line.endurance = line_data["endurance"]
        new_line.cruxy = line_data["cruxy"]
        new_line.dyno = line_data["dyno"]

        new_line.jugs = line_data["jugs"]
        new_line.sloper = line_data["sloper"]
        new_line.crimps = line_data["crimps"]
        new_line.pockets = line_data["pockets"]
        new_line.pinches = line_data["pinches"]
        new_line.undercling = line_data["undercling"]

        new_line.crack = line_data["crack"]
        new_line.dihedral = line_data["dihedral"]
        new_line.compression = line_data["compression"]
        new_line.arete = line_data["arete"]
        new_line.mantle = line_data["mantle"]

        new_line.area_id = area.id
        new_line.fa_suggestion_for_project_id = project_update.id if project_update is not None else None
        new_line.publication_status = (
            PublicationStatusEnum.PUBLISHED if created_by.moderator else PublicationStatusEnum.DRAFT
        )
        db.session.add(new_line)
        # A suggestion inherits the area's secret flag and must not clear it on the area, sector, or crag.
        if created_by.moderator:
            new_line.secret = line_data["secret"]
            apply_closable_configuration(new_line, line_data, "line_id")
            if not new_line.secret:
                set_line_parents_false(new_line, "secret")
        else:
            new_line.secret = bool(area.secret)
        if new_line.publication_status == PublicationStatusEnum.DRAFT:
            db.session.flush()
            notify_moderators_of_submission(created_by, "line", new_line.id)
            db.session.commit()
            finalize_closable_save(new_line)
        else:
            db.session.commit()
            finalize_closable_save(new_line)
            HistoryItem.create_history_item(HistoryItemTypeEnum.CREATED, new_line, created_by)

        return line_schema.dump(new_line), 201


class UpdateLine(MethodView):
    @session_required()
    def put(self, line_slug):
        """
        Edit a line.
        @param line_slug: Slug of the line to update.
        """
        line_data = parser.parse(line_args, request, validate=cross_validate_line_args)
        line: Line = Line.find_by_slug(line_slug)
        actor = get_current_user()
        check_secret_spot_permission(line)
        if not can_edit_publication(actor, line):
            raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
        # A barred account keeps its drafts but can no longer change them. Moderators are never barred.
        require_not_suggestion_banned(actor)

        if not cross_validate_grade(line_data["authorGradeValue"], line_data["gradeScale"], line_data["type"]):
            raise BadRequest("Grade scale, value and line type do not match.")

        line.name = line_data["name"].strip()
        line.description = sanitize_wysiwyg_html(line_data["description"])
        line.color = line_data.get("color", None)
        try:
            _apply_line_videos(
                line,
                normalize_line_videos(line_data["videos"], existing=video_schema.dump(line.videos, many=True)),
            )
        except VideoValidationError as error:
            raise BadRequest(str(error)) from error
        line.type = line_data["type"]
        line.grade_scale = line_data["gradeScale"]
        old_author_grade_value = line.author_grade_value
        line.author_grade_value = line_data["authorGradeValue"]
        line.assumed_grade_min, line.assumed_grade_max = normalize_assumed_grade_bounds(
            line_data["authorGradeValue"],
            line_data.get("assumedGradeMin"),
            line_data.get("assumedGradeMax"),
            line_data["gradeScale"],
            line_data["type"],
        )
        line.type = line_data["type"]
        line.starting_position = line_data["startingPosition"]
        line.drying = line_data["drying"]
        line.author_rating = line_data["authorRating"]
        if actor.moderator:
            update_line_propagating_boolean_attr(line, line_data["secret"], "secret")
            apply_closable_configuration(line, line_data, "line_id")

        if line.author_grade_value >= 0:
            line.fa_year = line_data["faYear"]
            line.fa_name = line_data["faName"]
            line.fa_date = line_data["faDate"]
        else:
            line.fa_year = None
            line.fa_name = None
            line.fa_date = None
            if line.ascent_count > 0:
                raise BadRequest("Cannot change a line to a project if it has been ticked!")

        apply_closed_project_claim(
            line,
            line_data.get("projectOwner"),
            line_data.get("projectClosedSince"),
            line_data.get("projectOwnerUserId"),
        )

        line.routesetter = line_data["routesetter"]
        line.set_date = line_data["setDate"]

        if line.type == LineTypeEnum.SPORT:
            line.bolter = line_data["bolter"]
            line.bolt_date = line_data["boltDate"]
        else:
            line.bolter = None
            line.bolt_date = None

        line.variant = line_data["variant"]
        line.eliminate = line_data["eliminate"]
        line.traverse = line_data["traverse"]
        line.highball = line_data["highball"]
        line.lowball = line_data["lowball"]
        line.morpho = line_data["morpho"]
        line.no_topout = line_data["noTopout"]
        line.bad_dropzone = line_data["badDropzone"]
        line.child_friendly = line_data["childFriendly"]

        line.roof = line_data["roof"]
        line.slab = line_data["slab"]
        line.vertical = line_data["vertical"]
        line.overhang = line_data["overhang"]

        line.athletic = line_data["athletic"]
        line.technical = line_data["technical"]
        line.endurance = line_data["endurance"]
        line.cruxy = line_data["cruxy"]
        line.dyno = line_data["dyno"]

        line.jugs = line_data["jugs"]
        line.sloper = line_data["sloper"]
        line.crimps = line_data["crimps"]
        line.pockets = line_data["pockets"]
        line.pinches = line_data["pinches"]
        line.undercling = line_data["undercling"]

        line.crack = line_data["crack"]
        line.dihedral = line_data["dihedral"]
        line.compression = line_data["compression"]
        line.arete = line_data["arete"]
        line.mantle = line_data["mantle"]

        db.session.add(line)
        db.session.commit()
        if actor.moderator:
            finalize_closable_save(line)
        # The community grade and rating follow the author values until ascents vote on them.
        update_grades_and_rating(str(line.id))
        # The history item commits the session, so it is written only after every validation has passed.
        if line.publication_status == PublicationStatusEnum.PUBLISHED:
            HistoryItem.create_history_item(
                HistoryItemTypeEnum.UPDATED,
                line,
                actor,
                old_value=old_author_grade_value,
                new_value=line.author_grade_value,
                property_name="grade_value",
            )

        return line_schema.dump(line), 200


def _editable_line(line_slug) -> Line:
    line: Line = Line.find_by_slug(line_slug)
    check_secret_spot_permission(line)
    actor = get_current_user()
    if not can_edit_publication(actor, line):
        raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
    # A barred account keeps its drafts but can no longer change them. Moderators are never barred.
    require_not_suggestion_banned(actor)
    return line


def _line_video(line: Line, video_id: str) -> Video:
    video = next((item for item in line.videos if str(item.id) == video_id), None)
    if video is None:
        raise NotFound()
    return video


def _normalized_line_video(line: Line, payload: dict) -> dict:
    existing = video_schema.dump(line.videos, many=True)
    try:
        return normalize_line_videos([payload], existing=existing)[0]
    except VideoValidationError as error:
        raise BadRequest(str(error)) from error


def _copy_video_fields(video: Video, data: dict) -> None:
    """Write a normalized video onto the existing row so its id stays put."""
    video.copy_content_from(Video.from_dict(data, video.order_index or 0))


class AddLineVideo(MethodView):
    @session_required()
    def post(self, line_slug):
        """Append one line video. The rest of the line is left as it is."""
        line = _editable_line(line_slug)
        payload = parser.parse(VideosArgsSchema(), request)
        normalized = _normalized_line_video(line, payload)
        normalized.pop("id", None)
        # Assign the collection so file-link sync sees the change, and keep the
        # existing Video rows instead of rebuilding them.
        next_index = max((video.order_index or 0 for video in line.videos), default=-1) + 1
        line.videos = [*line.videos, Video.from_dict(normalized, next_index)]
        db.session.add(line)
        db.session.commit()
        return line_schema.dump(line), 201


class LineVideoDetail(MethodView):
    @session_required()
    def put(self, line_slug, video_id):
        """Replace one line video. The other videos and the rest of the line stay."""
        line = _editable_line(line_slug)
        video = _line_video(line, video_id)
        payload = parser.parse(VideosArgsSchema(), request)
        _copy_video_fields(video, _normalized_line_video(line, payload))
        db.session.add(line)
        db.session.commit()
        return line_schema.dump(line), 200

    @session_required()
    def delete(self, line_slug, video_id):
        """Remove one line video. The other videos and the rest of the line stay."""
        line = _editable_line(line_slug)
        video = _line_video(line, video_id)
        line.videos = [item for item in line.videos if item.id != video.id]
        db.session.add(line)
        db.session.commit()
        return line_schema.dump(line), 200


class DeleteLine(MethodView):
    @session_required()
    def delete(self, line_slug):
        """
        Delete a line.
        @param line_slug: Slug of the line to delete.
        """
        line: Line = Line.find_by_slug(line_slug)
        check_secret_spot_permission(line)
        assert_can_delete_publication(get_current_user(), line)

        db.session.delete(line)
        db.session.commit()

        return jsonify(None), 204
