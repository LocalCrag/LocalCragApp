import uuid

from sqlalchemy.dialects.postgresql import UUID

from extensions import db


class RatingControversyDismissal(db.Model):
    """A confirmed controversy that stays hidden while its recorded state still matches.

    For grade and rating, ``gap`` is the community value minus the author value.
    A null gap means the community star rating was missing. The row matches only
    while the current gap is still that value.

    For kind ``fa``, ``signature`` is the sorted ids of the climbers who logged a
    first ascent. The line stays hidden while that set of climbers is unchanged.

    For kind ``fa-date``, ``signature`` is the topo date plus each first-ascent
    log that predates it. The line stays hidden while that pair is unchanged.
    """

    __tablename__ = "rating_controversy_dismissals"

    id = db.Column(UUID(), default=lambda: uuid.uuid4(), primary_key=True)
    line_id = db.Column(UUID(), db.ForeignKey("lines.id", ondelete="CASCADE"), nullable=False)
    kind = db.Column(db.String(16), nullable=False)
    gap = db.Column(db.Integer, nullable=True)
    # Plain id list, not HTML. A Text column would be scanned as embedded HTML.
    signature = db.Column(db.String(4096), nullable=True)

    __table_args__ = (db.UniqueConstraint("line_id", "kind", name="uq_rating_controversy_dismissals_line_kind"),)
