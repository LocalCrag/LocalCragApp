import datetime
import threading

from flask import current_app, jsonify, request
from flask.views import MethodView
from sqlalchemy import func, select
from sqlalchemy.orm import joinedload
from sqlalchemy.sql import ColumnElement
from webargs.flaskparser import parser

from error_handling.http_exceptions.bad_request import BadRequest
from error_handling.http_exceptions.not_found import NotFound
from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from marshmallow_schemas.ascent_schema import ascent_schema, paginated_ascents_schema
from marshmallow_schemas.video_schema import video_schema
from messages.messages import ResponseMessage
from models.area import Area
from models.ascent import Ascent
from models.comment import Comment
from models.enums.line_type_enum import LineTypeEnum
from models.enums.notification_type_enum import NotificationTypeEnum
from models.enums.publication_status_enum import PublicationStatusEnum
from models.instance_settings import InstanceSettings
from models.line import Line
from models.sector import Sector
from models.todo import Todo
from models.user import User
from models.video import Video
from util.auth_session import (
    get_session_identity,
    session_required,
)
from util.notifications import create_notification_for_user
from util.pagination import pagination_args
from util.reactions import get_reactions_by_user
from util.secret_service import SecretService
from util.security_util import check_secret_spot_permission
from util.suggestions import can_view_publication
from util.validators import cross_validate_grade
from util.videos import (
    VideoValidationError,
    moderate_ascent_video,
    normalize_ascent_video,
)
from util.voting import update_grades_and_rating
from webargs_schemas.ascent_args import (
    ascent_args,
    clear_ascent_fa_args,
    cross_validate_ascent_args,
    moderate_ascent_videos_args,
)


def _ascent_video_from_payload(ascent_data: dict):
    """The validated ascent video, or None when the payload clears it."""
    try:
        video = normalize_ascent_video(ascent_data.get("video"))
    except VideoValidationError as error:
        raise BadRequest(str(error)) from error
    if video is None:
        return None
    return Video.from_dict(video, 0)


def _apply_ascent_video(ascent: Ascent, video: Video | None) -> None:
    if video is None:
        ascent.video = None
        return
    current = ascent.video
    if current is not None and video.id == current.id:
        if video_schema.dump(current) == video_schema.dump(video):
            return
        current.copy_content_from(video)
        return
    video.id = None
    ascent.video = video


def _attach_ascent_comment_counts(ascents: list[Ascent]) -> None:
    """Sets transient `_comment_count` on each ascent (non-deleted comments, including replies)."""
    if not ascents:
        return
    ids = [a.id for a in ascents]
    rows = (
        db.session.query(Comment.object_id, func.count(Comment.id))
        .filter(
            Comment.object_type == "Ascent",
            Comment.object_id.in_(ids),
            Comment.is_deleted.is_(False),
        )
        .group_by(Comment.object_id)
        .all()
    )
    count_by_id = {oid: n for oid, n in rows}
    for ascent in ascents:
        ascent._comment_count = int(count_by_id.get(ascent.id, 0))


def _ctx_update_grades_and_rating(line_id: str):
    # We cannot import app in the top-level due to circular import issues
    from app import app

    with app.app_context():
        return update_grades_and_rating(line_id)


def _update_grades_and_rating_after_commit(line_id: str):
    """
    Recomputes the line's community grade and rating after an ascent changed.

    Runs on a background thread so the request does not wait for it. The tests turn this off
    (ASCENT_GRADE_UPDATE_IN_BACKGROUND): they run every test in one transaction on a single
    connection, and a second thread using that connection can hang the test run.
    """
    if current_app.config.get("ASCENT_GRADE_UPDATE_IN_BACKGROUND", True):
        threading.Thread(target=_ctx_update_grades_and_rating, args=(line_id,)).start()
    else:
        update_grades_and_rating(line_id)


class GetAscents(MethodView):

    def get(self):
        instance_settings = InstanceSettings.return_it()
        user_id = request.args.get("user_id")
        crag_id = request.args.get("crag_id")
        sector_id = request.args.get("sector_id")
        area_id = request.args.get("area_id")
        line_id = request.args.get("line_id")
        page, per_page = pagination_args()
        order_by = request.args.get("order_by") or "time_created"
        order_direction = request.args.get("order_direction") or "desc"
        max_grade_value = request.args.get("max_grade") or None
        min_grade_value = request.args.get("min_grade") or None
        line_type = request.args.get("line_type", None, type=LineTypeEnum)
        grade_scale = request.args.get("grade_scale", None)
        filter_flash = request.args.get("flash", False, type=bool)
        filter_fa = request.args.get("fa", False, type=bool)
        filter_with_kneepad = request.args.get("with_kneepad", False, type=bool)

        if order_by not in ["time_created", "ascent_date", "grade_value"] or order_direction not in ["asc", "desc"]:
            raise BadRequest("Invalid order by query parameters")

        if sum(x is None for x in [max_grade_value, min_grade_value]) == 1:
            raise BadRequest("When filtering for grades, a min and max grade is required.")

        query = (
            select(Ascent)
            .join(Line)
            .join(Area, Line.area_id == Area.id)
            .options(joinedload(Ascent.line))
            .options(joinedload(Ascent.line).joinedload(Line.area).joinedload(Area.sector).joinedload(Sector.crag))
        )

        # Filter for user, crag, sector, area or line
        if crag_id:
            query = query.join(Area.sector).filter(Sector.crag_id == crag_id)
        if sector_id:
            query = query.filter(Area.sector_id == sector_id)
        if area_id:
            query = query.filter(Line.area_id == area_id)
        if user_id:
            query = query.filter(Ascent.created_by_id == user_id)
        if line_id:
            query = query.filter(Ascent.line_id == line_id)
        if line_type:
            query = query.filter(Line.type == line_type)
        if grade_scale:
            query = query.filter(Line.grade_scale == grade_scale)

        # Filter by grades
        if min_grade_value and max_grade_value:
            min_grade = int(min_grade_value)
            max_grade = int(max_grade_value)
            if instance_settings.display_user_grades:
                query = query.filter(Line.user_grade_value <= max_grade, Line.user_grade_value >= min_grade)
            else:
                query = query.filter(Line.author_grade_value <= max_grade, Line.author_grade_value >= min_grade)

        if filter_flash:
            query = query.filter(Ascent.flash.is_(True))
        if filter_fa:
            query = query.filter(Ascent.fa.is_(True))
        if filter_with_kneepad:
            query = query.filter(Ascent.with_kneepad.is_(True))

        # Filter secret spots
        if not SecretService.can_view_secrets():
            query = query.filter(Ascent.line.has(secret=False))
        # Apply ordering
        order_col: ColumnElement
        if order_by in {"time_created", "ascent_date"}:
            order_col = getattr(Ascent, order_by)
        else:
            order_col = Line.user_grade_value if instance_settings.display_user_grades else Line.author_grade_value

        order_expr = order_col.asc() if order_direction == "asc" else order_col.desc()

        # Order by Ascent.id as a tie-breaker to prevent duplicate entries in paginate
        query = query.order_by(order_expr, Ascent.id)

        paginated_ascents = db.paginate(query, page=page, per_page=per_page)

        # Attach reactions (generic reactions currently used for ascents)
        ascent_ids = [str(a.id) for a in paginated_ascents.items]
        reactions_by_user = get_reactions_by_user("ascent", ascent_ids)
        for ascent in paginated_ascents.items:
            ascent.reactions_by_user = reactions_by_user.get(str(ascent.id), [])
        _attach_ascent_comment_counts(paginated_ascents.items)

        return jsonify(paginated_ascents_schema.dump(paginated_ascents)), 200


class GetTicks(MethodView):

    def get(self):
        user_id = request.args.get("user_id")
        crag_id = request.args.get("crag_id")
        sector_id = request.args.get("sector_id")
        area_id = request.args.get("area_id")
        line_ids = request.args.get("line_ids")
        if not user_id or not (crag_id or sector_id or area_id or line_ids):
            raise BadRequest("Filter query params are not properly defined.")
        query = (
            db.session.query(Ascent.line_id)
            .join(Line)
            .join(Area, Line.area_id == Area.id)
            .filter(Ascent.created_by_id == user_id)
        )
        if crag_id:
            query = query.join(Area.sector).filter(Sector.crag_id == crag_id)
        if sector_id:
            query = query.filter(Area.sector_id == sector_id)
        if area_id:
            query = query.filter(Line.area_id == area_id)
        if line_ids:
            line_ids = line_ids.split(",")
            query = query.filter(Ascent.line_id.in_(line_ids))
        # Secret lines stay out, like everywhere else lines are listed for visitors.
        query = SecretService.apply_line_filter(query)
        ticked_line_ids = [row[0] for row in query.all()]
        return jsonify(ticked_line_ids), 200


class CreateAscent(MethodView):
    @session_required()
    def post(self):
        ascent_data = parser.parse(ascent_args, request, validate=cross_validate_ascent_args)
        created_by = User.find_by_email(get_session_identity())

        line: Line = Line.find_by_id(ascent_data["line"])
        check_secret_spot_permission(line)
        if line.publication_status not in (PublicationStatusEnum.PUBLISHED, PublicationStatusEnum.ARCHIVED):
            if not can_view_publication(line, created_by):
                raise NotFound()
            raise BadRequest("Draft lines cannot be ticked.")
        if line.author_grade_value < 0:
            raise BadRequest("Projects cannot be ticked.")
        if ascent_data["gradeValue"] < 0:
            raise BadRequest("Cannot propose project status.")
        if not cross_validate_grade(ascent_data["gradeValue"], line.grade_scale, line.type):
            raise BadRequest("Grade scale, name and line type do not match.")
        if (
            db.session.query(Ascent.line_id)
            .filter(Ascent.created_by_id == created_by.id)
            .filter(Ascent.line_id == ascent_data["line"])
            .first()
        ):
            raise BadRequest("Cannot log a line twice.")

        ascent: Ascent = Ascent()
        ascent.line_id = ascent_data["line"]
        ascent.flash = ascent_data["flash"]
        # First ascents don't apply to gym mode, so force the FA flag false
        if InstanceSettings.return_it().gym_mode:
            ascent.fa = False
        else:
            ascent.fa = ascent_data["fa"]
        ascent.soft = ascent_data["soft"]
        ascent.hard = ascent_data["hard"]
        ascent.with_kneepad = ascent_data["withKneepad"]
        ascent.grade_value = ascent_data["gradeValue"]
        ascent.rating = ascent_data["rating"]
        ascent.comment = ascent_data["comment"]
        ascent.year = ascent_data["year"]
        ascent.date = ascent_data["date"]
        _apply_ascent_video(ascent, _ascent_video_from_payload(ascent_data) if "video" in ascent_data else None)

        # Set ascent date for ordering
        if ascent.date:
            ascent.ascent_date = ascent.date
        else:
            ascent.ascent_date = datetime.datetime.strptime(str(ascent.year), "%Y").date()

        # Delete To-do if it exists
        todo = Todo.query.filter(Todo.line_id == ascent.line_id).filter(Todo.created_by_id == created_by.id).first()
        if todo:
            db.session.delete(todo)

        db.session.add(line)
        db.session.add(ascent)
        db.session.commit()

        _update_grades_and_rating_after_commit(line.id)

        return ascent_schema.dump(ascent), 201


class UpdateAscent(MethodView):
    @session_required()
    def put(self, ascent_id):
        ascent_data = parser.parse(ascent_args, request, validate=cross_validate_ascent_args)
        ascent: Ascent = Ascent.find_by_id(ascent_id)

        if not ascent.created_by.email == get_session_identity():
            raise Unauthorized("Ascents can only be edited by users themselves.")

        line: Line = Line.find_by_id(ascent.line_id)
        if ascent_data["gradeValue"] < 0:
            raise BadRequest("Cannot propose project status.")
        if not cross_validate_grade(ascent_data["gradeValue"], line.grade_scale, line.type):
            raise BadRequest("Grade scale, name and line type do not match.")
        # First ascents don't apply to gym mode, so force the FA flag false
        fa = False if InstanceSettings.return_it().gym_mode else ascent_data["fa"]
        video_in_payload = "video" in ascent_data
        video = _ascent_video_from_payload(ascent_data) if video_in_payload else None
        # What a moderator removed stays removed: the owner cannot put it back.
        if fa and not ascent.fa and ascent.fa_removed_by_moderator:
            raise BadRequest(ResponseMessage.ASCENT_FA_REMOVED_BY_MODERATOR.value)
        if video is not None and ascent.video is None and ascent.video_removed_by_moderator:
            raise BadRequest(ResponseMessage.ASCENT_VIDEO_REMOVED_BY_MODERATOR.value)
        ascent.flash = ascent_data["flash"]
        ascent.fa = fa
        ascent.soft = ascent_data["soft"]
        ascent.hard = ascent_data["hard"]
        ascent.with_kneepad = ascent_data["withKneepad"]
        ascent.grade_value = ascent_data["gradeValue"]
        ascent.rating = ascent_data["rating"]
        ascent.comment = ascent_data["comment"]
        ascent.year = ascent_data["year"]
        ascent.date = ascent_data["date"]
        if video_in_payload:
            _apply_ascent_video(ascent, video)

        # Set ascent date for ordering
        if ascent.date:
            ascent.ascent_date = ascent.date
        else:
            ascent.ascent_date = datetime.datetime.strptime(str(ascent.year), "%Y").date()

        db.session.add(ascent)
        db.session.commit()

        _update_grades_and_rating_after_commit(line.id)

        return ascent_schema.dump(ascent), 201


class UpdateAscentVideos(MethodView):
    @session_required(moderator=True)
    def put(self, ascent_id):
        """Remove an ascent video or set the timestamp where the send starts."""
        moderator = User.find_by_email(get_session_identity())
        ascent: Ascent = Ascent.find_by_id(ascent_id)
        payload = parser.parse(moderate_ascent_videos_args, request)
        had_video = ascent.video is not None
        current = video_schema.dump(ascent.video) if had_video else None
        try:
            video = moderate_ascent_video(current, payload.get("video"))
        except VideoValidationError as error:
            raise BadRequest(str(error)) from error
        if video is not None:
            video["id"] = ascent.video.id
        _apply_ascent_video(ascent, Video.from_dict(video, 0) if video else None)
        db.session.add(ascent)
        if had_video and video is None:
            message = (payload.get("message") or "").strip() or None
            owner = User.find_by_id(ascent.created_by_id) if ascent.created_by_id else None
            if owner and owner.id != moderator.id:
                ascent.video_removed_by_moderator = True
                db.session.add(
                    create_notification_for_user(
                        owner.id,
                        NotificationTypeEnum.ASCENT_VIDEO_REMOVED,
                        actor_id=moderator.id,
                        entity_type="ascent",
                        entity_id=ascent.id,
                        message=message,
                    )
                )
        db.session.commit()
        return ascent_schema.dump(ascent), 200


class ClearAscentFa(MethodView):
    @session_required(moderator=True)
    def post(self, ascent_id):
        moderator = User.find_by_email(get_session_identity())
        ascent: Ascent = Ascent.find_by_id(ascent_id)
        data = parser.parse(clear_ascent_fa_args, request)
        message = (data.get("message") or "").strip() or None
        if ascent.fa:
            ascent.fa = False
            db.session.add(ascent)

            owner = User.find_by_id(ascent.created_by_id) if ascent.created_by_id else None
            if owner and owner.id != moderator.id:
                ascent.fa_removed_by_moderator = True
                db.session.add(
                    create_notification_for_user(
                        owner.id,
                        NotificationTypeEnum.FA_MODERATION_REMOVED,
                        actor_id=moderator.id,
                        entity_type="ascent",
                        entity_id=ascent.id,
                        message=message,
                    )
                )
            db.session.commit()
        return ascent_schema.dump(ascent), 200


class DeleteAscent(MethodView):
    @session_required()
    def delete(self, ascent_id):
        ascent: Ascent = Ascent.find_by_id(ascent_id)
        line_id = ascent.line_id

        if not ascent.created_by.email == get_session_identity():
            raise Unauthorized("Ascents can only be deleted by users themselves.")

        db.session.delete(ascent)
        db.session.commit()

        _update_grades_and_rating_after_commit(line_id)

        return jsonify(None), 204
