import datetime
from collections import defaultdict

from flask import jsonify, request
from flask.views import MethodView
from sqlalchemy import Text, and_, case, cast, delete, func, literal_column, or_, select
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
    if raw not in ("", "grade", "rating", "fa", "fa-date"):
        raise BadRequest("Invalid kind.")
    available = {
        "grade": compare_grades,
        "rating": compare_ratings,
        "fa": compare_fa,
        "fa-date": compare_fa,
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


def _date_text(column):
    return func.to_char(column, "YYYY-MM-DD")


def _early_fa_clause():
    """An FA log that is strictly earlier than the topo's manual FA date or year.

    A year-only log is earlier than an exact topo date only when its year is
    before that date. The same year is not earlier: January 1 is only a
    placeholder. A log in the same year as a year-only topo date is not earlier.
    """
    author_year = func.extract("year", Line.fa_date)
    log_year = case((Ascent.date.isnot(None), func.extract("year", Ascent.date)), else_=Ascent.year)
    before_exact_date = and_(Line.fa_date.isnot(None), Ascent.date.isnot(None), Ascent.date < Line.fa_date)
    year_before_author_date = and_(
        Line.fa_date.isnot(None),
        Ascent.date.is_(None),
        Ascent.year.isnot(None),
        Ascent.year < author_year,
    )
    before_author_year = and_(
        Line.fa_date.is_(None),
        Line.fa_year.isnot(None),
        log_year.isnot(None),
        log_year < Line.fa_year,
    )
    return and_(
        Ascent.line_id == Line.id,
        Ascent.fa.is_(True),
        or_(before_exact_date, year_before_author_date, before_author_year),
    )


def _fa_date_signature_expr():
    """Author date plus each earlier FA log, matching ``_fa_date_signature``."""
    author = case(
        (Line.fa_date.isnot(None), func.concat("d:", _date_text(Line.fa_date))),
        else_=func.concat("y:", cast(Line.fa_year, Text)),
    )
    logged = case(
        (Ascent.date.isnot(None), _date_text(Ascent.date)),
        else_=func.concat("y", cast(Ascent.year, Text)),
    )
    logs = (
        select(
            func.string_agg(
                func.concat(cast(Ascent.created_by_id, Text), ":", logged),
                literal_column("',' ORDER BY ascents.created_by_id::text COLLATE \"C\""),
            )
        )
        .where(_early_fa_clause())
        .scalar_subquery()
    )
    return func.concat(author, "|", logs)


def _fa_date_dismissal_still_matches(signature):
    """True while the accepted author date and earlier logs are unchanged."""
    return (
        select(RatingControversyDismissal.id)
        .where(
            RatingControversyDismissal.line_id == Line.id,
            RatingControversyDismissal.kind == "fa-date",
            RatingControversyDismissal.signature == signature,
        )
        .exists()
    )


def _as_date(value):
    if value is None:
        return None
    if isinstance(value, datetime.datetime):
        return value.date()
    if isinstance(value, datetime.date):
        return value
    return datetime.date.fromisoformat(str(value)[:10])


def _ascent_is_earlier(line: Line, year, date) -> bool:
    date = _as_date(date)
    author_date = _as_date(line.fa_date)
    if author_date is not None:
        if date is not None:
            return date < author_date
        return year is not None and year < author_date.year
    if line.fa_year is not None:
        log_year = date.year if date is not None else year
        return log_year is not None and log_year < line.fa_year
    return False


def _earliest_sort_key(year, date):
    if date is not None:
        return (date, 0)
    if year is not None:
        return (datetime.date(year, 1, 1), 1)
    return (datetime.date.max, 2)


def _fa_date_signature(line: Line) -> str:
    """Stable id of the topo date and the FA logs that predate it."""
    author_date = _as_date(line.fa_date)
    if author_date is not None:
        author = f"d:{author_date.isoformat()}"
    else:
        author = f"y:{line.fa_year}"
    tokens = []
    for row in line.get_fa_users():
        year, date = row["year"], _as_date(row["date"])
        if not _ascent_is_earlier(line, year, date):
            continue
        if date is not None:
            tokens.append(f"{row['user'].id}:{date.isoformat()}")
        else:
            tokens.append(f"{row['user'].id}:y{year}")
    return author + "|" + ",".join(sorted(tokens))


def _attach_earliest_fa(lines):
    """Remember the earliest FA log that predates the topo date. One value per line."""
    if not lines:
        return
    rows = db.session.execute(
        select(Ascent.year, Ascent.date, Ascent.line_id).where(
            Ascent.fa.is_(True),
            Ascent.line_id.in_([line.id for line in lines]),
        )
    ).all()
    grouped = defaultdict(list)
    for year, date, line_id in rows:
        grouped[line_id].append((year, date))
    for line in lines:
        earlier = [item for item in grouped.get(line.id, []) if _ascent_is_earlier(line, item[0], item[1])]
        if not earlier:
            line.earliest_fa = None
            continue
        year, date = min(earlier, key=lambda item: _earliest_sort_key(item[0], _as_date(item[1])))
        date = _as_date(date)
        line.earliest_fa = {"year": None if date else year, "date": date}


def _fa_date_acceptance(line: Line):
    """Gap stays empty. The signature is the topo date and the earlier logs."""
    if InstanceSettings.return_it().gym_mode:
        raise BadRequest("First-ascent logs are not used in gym mode.")
    if line.fa_date is None and line.fa_year is None:
        raise BadRequest("This line has no first-ascent date.")
    signature = _fa_date_signature(line)
    if signature.endswith("|"):
        raise BadRequest("No first-ascent log is earlier than the topo date.")
    return None, signature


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
    lines with more than one first-ascent log, and lines whose logged first
    ascent is earlier than the first-ascent date entered on the topo.

    `kind` is `grade`, `rating`, `fa`, or `fa-date`. Grade controversies are
    available when author grades are shown. Star controversies are available
    then too, because community grades and stars are still calculated, and also
    when author stars are shown. FA lists are available outside gym mode.
    `fa-date` returns each affected line once. `minAscents` is 1, 2, 3, 5, 10,
    20, or 50 and defaults to 5. It filters grade and rating lists only. When
    nothing can be compared, the list is empty.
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
        elif kind == "fa-date":
            earliest = select(func.min(Ascent.ascent_date)).where(_early_fa_clause()).scalar_subquery()
            query = (
                select(Line)
                .options(selectinload(Line.area).selectinload(Area.sector).selectinload(Sector.crag))
                .where(
                    select(Ascent.id).where(_early_fa_clause()).exists(),
                    ~_fa_date_dismissal_still_matches(_fa_date_signature_expr()),
                )
                .order_by(earliest.asc(), func.lower(Line.name).asc(), Line.id.asc())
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
        elif kind == "fa-date":
            _attach_earliest_fa(paginated.items)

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
        if kind not in ("grade", "rating", "fa", "fa-date"):
            raise BadRequest("Invalid kind.")
        line = Line.find_by_id(line_id)
        if kind == "fa":
            gap, signature = _fa_acceptance(line)
        elif kind == "fa-date":
            gap, signature = _fa_date_acceptance(line)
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
