from flask import jsonify, request
from flask.views import MethodView
from sqlalchemy import select
from sqlalchemy.orm import joinedload
from sqlalchemy.sql import ColumnElement
from webargs.flaskparser import parser

from error_handling.http_exceptions.bad_request import BadRequest
from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from marshmallow_schemas.todo_schema import paginated_todos_schema, todo_schema
from messages.messages import ResponseMessage
from models.area import Area
from models.ascent import Ascent
from models.enums.line_type_enum import LineTypeEnum
from models.enums.publication_status_enum import PublicationStatusEnum
from models.instance_settings import InstanceSettings
from models.line import Line
from models.sector import Sector
from models.todo import Todo
from models.user import User
from util.auth_session import (
    get_session_identity,
    session_required,
)
from util.secret_service import SecretService
from util.security_util import check_secret_spot_permission
from util.suggestions import assert_can_view_publication
from webargs_schemas.todo_args import todo_args, todo_priority_args


def _requester() -> User | None:
    identity = get_session_identity()
    return User.find_by_email(identity) if identity else None


def resolve_todo_list_user() -> User:
    """
    Own list when no user_slug is given. Another user's list is readable when
    it is public, or when the requester is the owner.
    """
    user_slug = request.args.get("user_slug")
    requester = _requester()
    if user_slug:
        target = User.find_by_slug(user_slug)
        is_owner = requester is not None and requester.id == target.id
        if target.account_settings.todo_list_private and not is_owner:
            raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
        return target
    if requester is None:
        raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
    return requester


class CreateTodo(MethodView):
    @session_required()
    def post(self):
        todo_data = parser.parse(todo_args, request)
        created_by = User.find_by_email(get_session_identity())

        # Check if the line exists (raises 404 if not). Secret lines, hidden drafts and rejected lines
        # use the same 404 as line GET. Archived lines are visible, so they get their own message.
        line = Line.find_by_id(todo_data["line"])
        check_secret_spot_permission(line)
        assert_can_view_publication(line, created_by)
        if line.publication_status == PublicationStatusEnum.ARCHIVED:
            raise BadRequest("Archived lines cannot be added as todos.")
        if line.publication_status != PublicationStatusEnum.PUBLISHED:
            raise BadRequest("Draft lines cannot be added as todos.")

        if (
            db.session.query(Todo.line_id)
            .filter(Todo.created_by_id == created_by.id)
            .filter(Todo.line_id == todo_data["line"])
            .first()
        ):
            raise BadRequest("Cannot add a line as todo twice.")
        if (
            db.session.query(Ascent.line_id)
            .filter(Ascent.created_by_id == created_by.id)
            .filter(Ascent.line_id == todo_data["line"])
            .first()
        ):
            raise BadRequest("Cannot add a line as todo if already climbed.")

        todo: Todo = Todo()
        todo.line_id = todo_data["line"]
        todo.priority = todo_data["priority"]

        db.session.add(todo)
        db.session.commit()

        return todo_schema.dump(todo), 201


class GetTodos(MethodView):

    @session_required(optional=True)
    def get(self):
        instance_settings = InstanceSettings.return_it()
        user = resolve_todo_list_user()
        crag_id = request.args.get("crag_id")
        sector_id = request.args.get("sector_id")
        area_id = request.args.get("area_id")
        page = int(request.args.get("page"))
        per_page = request.args.get("per_page") or None
        if per_page is not None:
            per_page = int(per_page)
        order_by = request.args.get("order_by") or "time_created"
        order_direction = request.args.get("order_direction") or "desc"
        max_grade_value = request.args.get("max_grade") or None
        min_grade_value = request.args.get("min_grade") or None
        priority = request.args.get("priority") or None
        line_type = request.args.get("line_type", None, type=LineTypeEnum)
        grade_scale = request.args.get("grade_scale", None)

        if order_by not in ["grade_value", "time_created"] or order_direction not in ["asc", "desc"]:
            raise BadRequest("Invalid order by query parameters")

        if sum(x is None for x in [max_grade_value, min_grade_value]) == 1:
            raise BadRequest("When filtering for grades, a min and max grade is required.")

        query = select(Todo).join(Line).join(Area, Line.area_id == Area.id).options(joinedload(Todo.line))

        # Filter for user, crag, sector or area
        query = query.filter(
            Todo.created_by_id == user.id,
            Line.publication_status == PublicationStatusEnum.PUBLISHED,
        )
        if crag_id:
            query = query.join(Area.sector).filter(Sector.crag_id == crag_id)
        if sector_id:
            query = query.filter(Area.sector_id == sector_id)
        if area_id:
            query = query.filter(Line.area_id == area_id)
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

        # Filter by priority
        if priority:
            query = query.filter(Todo.priority == priority)

        # Filter secret spots
        if not SecretService.can_view_secrets():
            query = query.filter(Todo.line.has(secret=False))

        # Apply ordering
        order_col: ColumnElement
        if order_by == "time_created":
            order_col = Todo.time_created
        else:
            order_col = Line.user_grade_value if instance_settings.display_user_grades else Line.author_grade_value

        order_expr = order_col.asc() if order_direction == "asc" else order_col.desc()
        # Order by To-do.id as a tie-breaker to prevent duplicate entries in paginate
        query = query.order_by(order_expr, Todo.id)

        paginated_todos = db.paginate(query, page=page, per_page=per_page)

        return jsonify(paginated_todos_schema.dump(paginated_todos)), 200


class DeleteTodo(MethodView):
    @session_required()
    def delete(self, todo_id):
        user = User.find_by_email(get_session_identity())
        todo = Todo.query.filter(Todo.id == todo_id).filter(Todo.created_by_id == user.id).first()
        if not todo:
            raise BadRequest("Todo not found.")
        db.session.delete(todo)
        db.session.commit()
        return jsonify(None), 204


class UpdateTodoPriority(MethodView):
    @session_required()
    def put(self, todo_id):
        user = User.find_by_email(get_session_identity())
        todo = Todo.query.filter(Todo.id == todo_id).filter(Todo.created_by_id == user.id).first()
        if not todo:
            raise BadRequest("Todo not found.")
        todo_data = parser.parse(todo_priority_args, request)
        todo.priority = todo_data["priority"]
        db.session.commit()
        return todo_schema.dump(todo), 200


class GetIsTodo(MethodView):

    @session_required()
    def get(self):
        user = User.find_by_email(get_session_identity())
        crag_id = request.args.get("crag_id")
        sector_id = request.args.get("sector_id")
        area_id = request.args.get("area_id")
        line_ids = request.args.get("line_ids")
        if not (crag_id or sector_id or area_id or line_ids):
            raise BadRequest("Filter query params are not properly defined.")
        query = (
            db.session.query(Todo.line_id)
            .join(Line)
            .join(Area, Line.area_id == Area.id)
            .filter(Todo.created_by_id == user.id)
        )
        if crag_id:
            query = query.join(Area.sector).filter(Sector.crag_id == crag_id)
        if sector_id:
            query = query.filter(Area.sector_id == sector_id)
        if area_id:
            query = query.filter(Line.area_id == area_id)
        if line_ids:
            line_ids = line_ids.split(",")
            query = query.filter(Todo.line_id.in_(line_ids))
        todo_line_ids = [row[0] for row in query.all()]
        return jsonify(todo_line_ids), 200
