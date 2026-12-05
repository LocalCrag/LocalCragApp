from sqlalchemy import Index, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.ext.associationproxy import association_proxy
from sqlalchemy.ext.hybrid import hybrid_property
from sqlalchemy.orm import joinedload

from extensions import db
from models.ascent import Ascent
from models.base_entity import BaseEntity
from models.enums.drying_enum import DryingEnum
from models.enums.line_type_enum import LineTypeEnum
from models.enums.publication_status_enum import (
    PublicationStatusEnum,
    publication_status_type,
)
from models.enums.searchable_item_type_enum import SearchableItemTypeEnum
from models.enums.starting_position_enum import StartingPositionEnum
from models.mixins.has_slug import HasSlug
from models.mixins.is_closable import IsClosable
from models.mixins.is_searchable import IsSearchable
from models.mixins.is_secret import IsSecret
from models.user import User
from util.topo_tab_counts import count_comments, count_gallery_images


class Line(HasSlug, IsSearchable, IsClosable, IsSecret, BaseEntity):
    """
    Model of a line in a sector. Can be a boulder or route.
    """

    __tablename__ = "lines"
    __table_args__ = (
        Index(
            "uq_lines_one_open_project_update",
            "fa_suggestion_for_project_id",
            unique=True,
            postgresql_where=text("publication_status = 'draft' AND fa_suggestion_for_project_id IS NOT NULL"),
        ),
    )

    searchable_type = SearchableItemTypeEnum.LINE
    name = db.Column(db.String(120), nullable=False)
    description = db.Column(db.Text, nullable=True)
    color = db.Column(db.String(7), nullable=True)
    grade_scale = db.Column(db.String(120), nullable=False)
    author_grade_value = db.Column(db.Integer, nullable=False)
    user_grade_value = db.Column(db.Integer, nullable=False)
    assumed_grade_min = db.Column(db.Integer, nullable=True)
    assumed_grade_max = db.Column(db.Integer, nullable=True)
    type = db.Column(db.Enum(LineTypeEnum), nullable=False)
    author_rating = db.Column(db.Integer, nullable=True)
    user_rating = db.Column(db.Integer, nullable=True)
    area_id = db.Column(UUID(), db.ForeignKey("areas.id"), nullable=False)
    fa_year = db.Column(db.Integer, nullable=True)
    fa_date = db.Column(db.Date, nullable=True)
    fa_name = db.Column(db.String(120), nullable=True)
    project_owner = db.Column(db.String(120), nullable=True)
    project_owner_user_id = db.Column(UUID(), db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    project_owner_user = db.relationship("User", foreign_keys=[project_owner_user_id], lazy="selectin")
    project_closed_since = db.Column(db.Date, nullable=True)
    routesetter = db.Column(db.String(120), nullable=True)
    set_date = db.Column(db.Date, nullable=True)
    bolter = db.Column(db.String(120), nullable=True)
    bolt_date = db.Column(db.Date, nullable=True)
    starting_position = db.Column(db.Enum(StartingPositionEnum), nullable=False)
    drying = db.Column(db.Enum(DryingEnum), nullable=True)
    publication_status = db.Column(
        publication_status_type,
        nullable=False,
        default=PublicationStatusEnum.PUBLISHED,
        server_default=PublicationStatusEnum.PUBLISHED.value,
    )
    # A draft that proposes the climbed grade, name, and first ascent of a project.
    fa_suggestion_for_project_id = db.Column(
        UUID(), db.ForeignKey("lines.id", ondelete="SET NULL"), nullable=True, index=True
    )
    fa_suggestion_for_project = db.relationship(
        "Line",
        remote_side="Line.id",
        foreign_keys=[fa_suggestion_for_project_id],
    )

    variant = db.Column(db.Boolean, nullable=False, default=False, server_default="false")
    eliminate = db.Column(db.Boolean, nullable=False, default=False)
    traverse = db.Column(db.Boolean, nullable=False, default=False)
    highball = db.Column(db.Boolean, nullable=False, default=False)
    lowball = db.Column(db.Boolean, nullable=False, default=False)
    no_topout = db.Column(db.Boolean, nullable=False, default=False)
    morpho = db.Column(db.Boolean, nullable=False, default=False, server_default="0")
    bad_dropzone = db.Column(db.Boolean, nullable=False, default=False)
    child_friendly = db.Column(db.Boolean, nullable=False, default=False)

    roof = db.Column(db.Boolean, nullable=False, default=False)
    slab = db.Column(db.Boolean, nullable=False, default=False)
    vertical = db.Column(db.Boolean, nullable=False, default=False)
    overhang = db.Column(db.Boolean, nullable=False, default=False)

    athletic = db.Column(db.Boolean, nullable=False, default=False)
    technical = db.Column(db.Boolean, nullable=False, default=False)
    endurance = db.Column(db.Boolean, nullable=False, default=False)
    cruxy = db.Column(db.Boolean, nullable=False, default=False)
    dyno = db.Column(db.Boolean, nullable=False, default=False)

    jugs = db.Column(db.Boolean, nullable=False, default=False)
    sloper = db.Column(db.Boolean, nullable=False, default=False)
    crimps = db.Column(db.Boolean, nullable=False, default=False)
    pockets = db.Column(db.Boolean, nullable=False, default=False)
    pinches = db.Column(db.Boolean, nullable=False, default=False)
    undercling = db.Column(db.Boolean, nullable=False, default=False, server_default="false")

    crack = db.Column(db.Boolean, nullable=False, default=False)
    dihedral = db.Column(db.Boolean, nullable=False, default=False)
    compression = db.Column(db.Boolean, nullable=False, default=False)
    arete = db.Column(db.Boolean, nullable=False, default=False)
    mantle = db.Column(db.Boolean, nullable=False, default=False)

    line_paths = db.relationship(
        "LinePath", cascade="all,delete", lazy="select", order_by="LinePath.order_index_for_line.asc()"
    )

    ascents = db.relationship("Ascent", cascade="all,delete", lazy="select", overlaps="line")
    videos = db.relationship(
        "Video",
        cascade="all, delete-orphan",
        order_by="Video.order_index",
        lazy="selectin",
        back_populates="line",
    )

    area_slug = association_proxy("area", "slug")
    sector_slug = association_proxy("area", "sector_slug")
    crag_slug = association_proxy("area", "crag_slug")

    # Needed for delete cascade
    todos = db.relationship("Todo", cascade="all,delete", lazy="select", overlaps="line")

    @hybrid_property
    def ascent_count(self):
        from util.entity_count_cache import get_cached_line_ascent_count

        cached = get_cached_line_ascent_count(self)
        if cached is not None:
            return cached
        return db.session.query(func.count(Ascent.id)).where(Ascent.line_id == self.id).scalar()

    @hybrid_property
    def comment_count(self):
        return count_comments("Line", self.id)

    @hybrid_property
    def image_count(self):
        return count_gallery_images("Line", self.id)

    @hybrid_property
    def task_count(self):
        from util.moderator_task_scope import count_open_moderator_tasks

        return count_open_moderator_tasks("Line", self.id)

    def should_be_searchable(self) -> bool:
        if self.publication_status != PublicationStatusEnum.PUBLISHED:
            return False
        return super().should_be_searchable()

    def get_fa_users(self):
        """FA climbers with ascent year/date, ordered by ascent_date then name.

        Each item is ``{"user": User, "year": int|None, "date": date|None}``.
        """
        if self.id is None:
            return []
        rows = (
            db.session.query(User, Ascent.year, Ascent.date)
            .join(Ascent, Ascent.created_by_id == User.id)
            .filter(Ascent.fa.is_(True), Ascent.line_id == self.id)
            .order_by(Ascent.ascent_date.asc(), User.lastname.asc(), User.firstname.asc())
            .all()
        )
        return [{"user": user, "year": year, "date": date} for user, year, date in rows]

    def ascent_video_groups(self):
        """Ascents on this line that include a video link, oldest created first."""
        if self.id is None:
            return []
        return (
            Ascent.query.options(joinedload(Ascent.created_by))
            .filter(Ascent.line_id == self.id, Ascent.video.has())
            .order_by(Ascent.time_created.asc(), Ascent.id.asc())
            .all()
        )
