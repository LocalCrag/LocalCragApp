from collections import defaultdict

from flask import jsonify, request
from flask.views import MethodView
from sqlalchemy import Text, and_, cast, delete, func, literal_column, or_, select
from sqlalchemy.orm import selectinload

from error_handling.http_exceptions.bad_request import BadRequest
from extensions import db
from marshmallow_schemas.rating_controversy_schema import (
    rating_controversy_lines_schema,
)
from models.area import Area
from models.ascent import Ascent
from models.instance_settings import InstanceSettings
from models.line import Line
from models.rating_controversy_dismissal import RatingControversyDismissal
from models.sector import Sector
from models.user import User
from util.auth_session import session_required
from util.topo_entity_counts import attach_line_ascent_counts

_RESTART_CONFIRMATION = "RESTART"

_DEFAULT_PER_PAGE = 20
_MAX_PER_PAGE = 50
_MIN_ASCENT_OPTIONS = {1, 2, 3, 5, 10, 20, 50}


def _pagination():
    try:
        page = int(request.args.get("page") or 1)
        per_page = int(request.args.get("per_page") or _DEFAULT_PER_PAGE)
    except (TypeError, ValueError):
        raise BadRequest("Invalid pagination.")
    if page < 1 or per_page < 1:
        raise BadRequest("Invalid pagination.")
    return page, min(per_page, _MAX_PER_PAGE)


def _rating_differs():
    """Author stars disagree with the community. A missing author rating is not a controversy."""
    return and_(Line.author_rating.isnot(None), Line.author_rating.is_distinct_from(Line.user_rating))


def _min_ascents():
    raw = request.args.get("minAscents")
    if raw is None or raw == "":
        return 5
    try:
        value = int(raw)
    except (TypeError, ValueError):
        raise BadRequest("Invalid minAscents.")
    if value not in _MIN_ASCENT_OPTIONS:
        raise BadRequest("Invalid minAscents.")
    return value


def _kind(compare_grades: bool, compare_ratings: bool, compare_fa: bool):
    """Which controversy list to return. Grade is the default when it is available."""
    raw = (request.args.get("kind") or "").strip().lower()
    if raw not in ("", "grade", "rating", "fa"):
        raise BadRequest("Invalid kind.")
    available = {
        "grade": compare_grades,
        "rating": compare_ratings,
        "fa": compare_fa,
    }
    if raw:
        return raw if available[raw] else None
    for name in ("grade", "rating", "fa"):
        if available[name]:
            return name
    return None


def _fa_user_signature(user_ids) -> str:
    """Stable id of a shared-FA set. Text order matches the SQL aggregate."""
    return ",".join(sorted(str(user_id) for user_id in user_ids))


def _fa_signature_expr():
    """Sorted climber ids for the FA logs on the outer line, as one string."""
    return (
        select(
            func.string_agg(
                cast(Ascent.created_by_id, Text),
                literal_column("',' ORDER BY ascents.created_by_id::text COLLATE \"C\""),
            )
        )
        .where(Ascent.line_id == Line.id, Ascent.fa.is_(True))
        .scalar_subquery()
    )


def _fa_count_expr():
    return select(func.count(Ascent.id)).where(Ascent.line_id == Line.id, Ascent.fa.is_(True)).scalar_subquery()


def _fa_dismissal_still_matches(signature):
    """True while the accepted climber set is still the current FA set."""
    return (
        select(RatingControversyDismissal.id)
        .where(
            RatingControversyDismissal.line_id == Line.id,
            RatingControversyDismissal.kind == "fa",
            RatingControversyDismissal.signature == signature,
        )
        .exists()
    )


def _attach_fa_logs(lines):
    """Attach ``fa_logs`` dicts in the shape ``Line.get_fa_users`` returns."""
    if not lines:
        return
    line_ids = [line.id for line in lines]
    rows = db.session.execute(
        select(User, Ascent.year, Ascent.date, Ascent.line_id)
        .join(Ascent, Ascent.created_by_id == User.id)
        .where(Ascent.fa.is_(True), Ascent.line_id.in_(line_ids))
        .order_by(Ascent.ascent_date.asc(), User.lastname.asc(), User.firstname.asc(), User.id.asc())
    ).all()
    grouped = defaultdict(list)
    for user, year, date, line_id in rows:
        grouped[line_id].append({"user": user, "year": year, "date": date})
    for line in lines:
        line.fa_logs = grouped.get(line.id, [])


def _fa_acceptance(line: Line):
    """Gap stays empty. The signature is what a later list compares."""
    if InstanceSettings.return_it().gym_mode:
        raise BadRequest("First-ascent logs are not used in gym mode.")
    user_ids = [row["user"].id for row in line.get_fa_users()]
    if len(user_ids) < 2:
        raise BadRequest("This line does not have multiple first-ascent logs.")
    return None, _fa_user_signature(user_ids)


def _dismissal_still_matches(kind: str):
    """True while a stored dismissal still describes the current gap."""
    if kind == "grade":
        same_gap = RatingControversyDismissal.gap == (Line.user_grade_value - Line.author_grade_value)
    else:
        same_gap = or_(
            and_(Line.user_rating.is_(None), RatingControversyDismissal.gap.is_(None)),
            and_(
                Line.user_rating.isnot(None),
                RatingControversyDismissal.gap == (Line.user_rating - Line.author_rating),
            ),
        )
    return (
        select(RatingControversyDismissal.id)
        .where(
            RatingControversyDismissal.line_id == Line.id,
            RatingControversyDismissal.kind == kind,
            same_gap,
        )
        .exists()
    )


def _current_gap(line: Line, kind: str):
    """Signed community-minus-author gap. Null means the community rating is missing."""
    if kind == "grade":
        if line.author_grade_value == line.user_grade_value:
            raise BadRequest("This grade is not a controversy.")
        return line.user_grade_value - line.author_grade_value
    if line.author_rating is None or line.author_rating == line.user_rating:
        raise BadRequest("This rating is not a controversy.")
    if line.user_rating is None:
        return None
    return line.user_rating - line.author_rating


def _controversy_payload(items, has_next, kind, compare_grades, compare_ratings, compare_fa):
    return jsonify(
        {
            "items": items,
            "hasNext": has_next,
            "kind": kind,
            "compareGrades": compare_grades,
            "compareRatings": compare_ratings,
            "compareFa": compare_fa,
        }
    )


class GetRatingControversies(MethodView):
    """
    Lines whose author grade or star rating disagrees with logged ascents,
    and lines with more than one first-ascent log.

    `kind` is `grade`, `rating`, or `fa`. Grade controversies are available when
    author grades are shown. Star controversies are available then too, because
    community grades and stars are still calculated, and also when author stars
    are shown. FA controversies are available outside gym mode.
    `minAscents` is 1, 2, 3, 5, 10, 20, or 50 and defaults to 5. It filters grade
    and rating lists only. When nothing can be compared, the list is empty.
    """

    @session_required(moderator=True)
    def get(self):
        settings = InstanceSettings.return_it()
        author_grades_shown = not bool(settings.display_user_grades)
        author_ratings_shown = not bool(settings.display_user_ratings)
        compare_grades = author_grades_shown
        # Community stars stay useful when the topo shows author grades.
        compare_ratings = author_ratings_shown or author_grades_shown
        compare_fa = not bool(settings.gym_mode)
        page, per_page = _pagination()
        min_ascents = _min_ascents()
        kind = _kind(compare_grades, compare_ratings, compare_fa)

        if kind is None:
            return _controversy_payload([], False, None, compare_grades, compare_ratings, compare_fa)

        if kind == "fa":
            fa_count = _fa_count_expr()
            query = (
                select(Line)
                .options(selectinload(Line.area).selectinload(Area.sector).selectinload(Sector.crag))
                .where(fa_count >= 2, ~_fa_dismissal_still_matches(_fa_signature_expr()))
                .order_by(fa_count.desc(), func.lower(Line.name).asc(), Line.id.asc())
            )
        else:
            if kind == "grade":
                differs = Line.author_grade_value != Line.user_grade_value
                gap = func.abs(Line.author_grade_value - Line.user_grade_value)
            else:
                differs = _rating_differs()
                gap = func.abs(func.coalesce(Line.author_rating, 0) - func.coalesce(Line.user_rating, 0))
            ascent_count = select(func.count(Ascent.id)).where(Ascent.line_id == Line.id).scalar_subquery()
            query = (
                select(Line)
                .options(selectinload(Line.area).selectinload(Area.sector).selectinload(Sector.crag))
                .where(differs, ascent_count >= min_ascents, ~_dismissal_still_matches(kind))
                .order_by(gap.desc(), ascent_count.desc(), func.lower(Line.name).asc(), Line.id.asc())
            )
        paginated = db.paginate(query, page=page, per_page=per_page)
        attach_line_ascent_counts(paginated.items)
        if kind == "fa":
            _attach_fa_logs(paginated.items)

        return _controversy_payload(
            rating_controversy_lines_schema.dump(paginated.items),
            paginated.has_next,
            kind,
            compare_grades,
            compare_ratings,
            compare_fa,
        )


class DismissRatingControversy(MethodView):
    """Remember the current gap so this controversy stays hidden until it changes."""

    @session_required(moderator=True)
    def post(self, line_id):
        body = request.get_json(silent=True) or {}
        kind = body.get("kind")
        if kind not in ("grade", "rating", "fa"):
            raise BadRequest("Invalid kind.")
        line = Line.find_by_id(line_id)
        if kind == "fa":
            gap, signature = _fa_acceptance(line)
        else:
            gap = _current_gap(line, kind)
            signature = None
        dismissal = db.session.execute(
            select(RatingControversyDismissal).where(
                RatingControversyDismissal.line_id == line.id,
                RatingControversyDismissal.kind == kind,
            )
        ).scalar_one_or_none()
        if dismissal is None:
            dismissal = RatingControversyDismissal(line_id=line.id, kind=kind, gap=gap, signature=signature)
            db.session.add(dismissal)
        else:
            dismissal.gap = gap
            dismissal.signature = signature
        db.session.commit()
        return jsonify({"dismissed": True, "kind": kind, "gap": gap})


class ResetRatingControversyDismissals(MethodView):
    """Drop every dismissal so ignored controversies show up again."""

    @session_required(admin=True)
    def post(self):
        body = request.get_json(silent=True) or {}
        if body.get("confirmation") != _RESTART_CONFIRMATION:
            raise BadRequest("Type RESTART to confirm.")
        db.session.execute(delete(RatingControversyDismissal))
        db.session.commit()
        return jsonify({"restarted": True})
