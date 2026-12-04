"""Clear secret-spot markers on gym-mode instances.

Revision ID: a3c8e1b74d20
Revises: f1a8c3e27b40
Create Date: 2026-12-04

Gym mode does not use secret spots. Drop every row in secret_topo_entities
when the instance is already in gym mode.
"""

import sqlalchemy as sa
from alembic import op

revision = "a3c8e1b74d20"
down_revision = "f1a8c3e27b40"
branch_labels = None
depends_on = None


def _is_gym_mode(connection) -> bool:
    return bool(connection.execute(sa.text("SELECT gym_mode FROM instance_settings LIMIT 1")).scalar())


def upgrade():
    connection = op.get_bind()
    if _is_gym_mode(connection):
        connection.execute(sa.text("DELETE FROM secret_topo_entities"))


def downgrade():
    pass
