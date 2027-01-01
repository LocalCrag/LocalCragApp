"""Convert stacked chart bracket colors of scales to hex.

Revision ID: c5e3a9d1f7b4
Revises: b7d4e2a9c6f1
Create Date: 2027-01-01

"""

import json
import logging

import sqlalchemy as sa
from alembic import op

from migrations.util_scripts.bracket_color_to_hex import bracket_color_to_hex

revision = "c5e3a9d1f7b4"
down_revision = "b7d4e2a9c6f1"
branch_labels = None
depends_on = None

logger = logging.getLogger("alembic.runtime.migration")


def upgrade():
    connection = op.get_bind()
    rows = connection.execute(sa.text("SELECT name, type::text AS type, grade_brackets FROM scales")).mappings()
    for row in rows.all():
        grade_brackets = row["grade_brackets"]
        if isinstance(grade_brackets, str):
            grade_brackets = json.loads(grade_brackets)
        if not _convert_bracket_colors(grade_brackets, f"{row['type']} scale '{row['name']}'"):
            continue
        connection.execute(
            sa.text("""
                UPDATE scales
                SET grade_brackets = CAST(:grade_brackets AS JSON)
                WHERE name = :name AND type::text = :type
                """),
            {"grade_brackets": json.dumps(grade_brackets), "name": row["name"], "type": row["type"]},
        )


def _convert_bracket_colors(grade_brackets, scale_label: str) -> bool:
    """Rewrite the colors in place. Returns whether one of them changed."""
    if not isinstance(grade_brackets, dict):
        return False
    brackets = grade_brackets.get("stackedChartBrackets")
    if not isinstance(brackets, list):
        return False
    changed = False
    for bracket in brackets:
        if not isinstance(bracket, dict) or "color" not in bracket:
            continue
        color = bracket["color"]
        hex_color = bracket_color_to_hex(color)
        if hex_color is None:
            logger.warning("Left the stacked chart bracket color %r of the %s unchanged.", color, scale_label)
        elif hex_color != color:
            bracket["color"] = hex_color
            changed = True
    return changed


def downgrade():
    pass
