"""Who holds a closed project, and since when.

A closed project is the grade value -2 (``CLOSED_PROJECT``). The holder is a
user account when one is given, and a typed name otherwise. Open projects and
real grades do not keep a claim: the fields are cleared so a sent line does
not still look reserved.
"""

import datetime

from error_handling.http_exceptions.bad_request import BadRequest
from extensions import db
from models.user import User

CLOSED_PROJECT_GRADE_VALUE = -2


def apply_closed_project_claim(line, owner, closed_since: datetime.date | None, owner_user_id=None) -> None:
    """Store the claim on a closed project. Every other grade drops it."""
    if line.author_grade_value != CLOSED_PROJECT_GRADE_VALUE:
        line.project_owner = None
        line.project_owner_user_id = None
        line.project_closed_since = None
        return
    line.project_closed_since = closed_since
    if owner_user_id is None:
        name = owner.strip() if isinstance(owner, str) else None
        line.project_owner = name or None
        line.project_owner_user_id = None
        return
    user = db.session.get(User, owner_user_id)
    if user is None:
        raise BadRequest("Project owner user does not exist.")
    line.project_owner_user_id = user.id
    line.project_owner = None
