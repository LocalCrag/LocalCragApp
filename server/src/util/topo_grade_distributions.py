"""Batch grade distributions for topo hierarchy list endpoints.

The crag, sector and area lists show a grade distribution per row. Fetching it
through ``/<entity>/<slug>/grades`` costs one request per row, so the list
endpoints add it to every dumped item instead, with one grouped query for the
whole list. The shape per item matches the single ``/grades`` endpoints.
"""

from sqlalchemy import func

from extensions import db
from models.area import Area
from models.enums.line_type_enum import LineTypeEnum
from models.enums.publication_status_enum import PublicationStatusEnum
from models.instance_settings import InstanceSettings
from models.line import Line
from models.sector import Sector
from util.secret_service import SecretService


def _add_grade_distributions(dumped_entities, parent_column, joins) -> None:
    """Set ``gradeDistribution`` on every dumped entity, grouped by ``parent_column``."""
    if not dumped_entities:
        return

    distributions = {
        entity["id"]: {
            LineTypeEnum.BOULDER.value: {},
            LineTypeEnum.SPORT.value: {},
            LineTypeEnum.TRAD.value: {},
        }
        for entity in dumped_entities
    }

    instance_settings = InstanceSettings.return_it()
    grade_column = Line.user_grade_value if instance_settings.display_user_grades else Line.author_grade_value
    query = db.session.query(parent_column, Line.type, Line.grade_scale, grade_column, func.count(Line.id)).select_from(
        Line
    )
    for target, on_clause in joins:
        query = query.join(target, on_clause)
    query = query.filter(
        parent_column.in_(list(distributions.keys())),
        Line.publication_status == PublicationStatusEnum.PUBLISHED,
    ).group_by(parent_column, Line.type, Line.grade_scale, grade_column)
    query = SecretService.apply_line_filter(query)

    for parent_id, line_type, grade_scale, grade_value, count in query.all():
        distributions[str(parent_id)][line_type.value].setdefault(grade_scale, {})[grade_value] = count

    for entity in dumped_entities:
        entity["gradeDistribution"] = distributions[entity["id"]]


def add_crag_grade_distributions(dumped_crags) -> None:
    """Add ``gradeDistribution`` to the dumped crags of a list response (1 query)."""
    _add_grade_distributions(
        dumped_crags,
        Sector.crag_id,
        [(Area, Line.area_id == Area.id), (Sector, Area.sector_id == Sector.id)],
    )


def add_sector_grade_distributions(dumped_sectors) -> None:
    """Add ``gradeDistribution`` to the dumped sectors of a list response (1 query)."""
    _add_grade_distributions(dumped_sectors, Area.sector_id, [(Area, Line.area_id == Area.id)])


def add_area_grade_distributions(dumped_areas) -> None:
    """Add ``gradeDistribution`` to the dumped areas of a list response (1 query)."""
    _add_grade_distributions(dumped_areas, Line.area_id, [])
