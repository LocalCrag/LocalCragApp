"""Links and labels of moderator tasks, as shown in notifications and digest mails."""

import uuid

import pytest

from extensions import db
from models.area import Area
from models.crag import Crag
from models.line import Line
from models.moderator_task import ModeratorTask
from models.post import Post
from models.region import Region
from models.sector import Sector
from util.moderator_task_links import (
    moderator_task_list_link,
    moderator_task_target_label,
)


def _target(object_type: str):
    if object_type == "Region":
        return Region.return_it()
    if object_type == "Crag":
        return Crag.find_by_slug("brione")
    if object_type == "Sector":
        return Sector.find_by_slug("pampelmousse")
    if object_type == "Area":
        return Area.find_by_slug("shark-attack")
    if object_type == "Line":
        return Line.find_by_slug("the-vessel")
    if object_type == "Post":
        return Post.query.filter_by(title="My First Post").first()
    raise AssertionError(object_type)


def _task(target) -> ModeratorTask:
    task = ModeratorTask(title="Check the topo")
    task.object = target
    db.session.add(task)
    db.session.flush()
    return task


@pytest.mark.parametrize(
    "object_type, expected_link, expected_label",
    [
        ("Region", "/topo/moderator-tasks", "Ticino"),
        ("Crag", "/topo/brione/moderator-tasks", "Ticino › Brione"),
        ("Sector", "/topo/brione/pampelmousse/moderator-tasks", "Ticino › Brione › Pampelmousse"),
        (
            "Area",
            "/topo/brione/pampelmousse/shark-attack/moderator-tasks",
            "Ticino › Brione › Pampelmousse › Shark Attack",
        ),
        (
            "Line",
            "/topo/brione/pampelmousse/shark-attack/the-vessel/moderator-tasks",
            "Ticino › Brione › Pampelmousse › Shark Attack › The Vessel",
        ),
    ],
)
def test_link_and_label_per_target_type(object_type, expected_link, expected_label):
    task = _task(_target(object_type))
    assert task.object_type == object_type

    assert moderator_task_list_link(task) == expected_link
    assert moderator_task_target_label(task) == expected_label


@pytest.mark.parametrize(
    "object_type, expected_label",
    [
        ("Region", "Ticino"),
        ("Crag", "Brione"),
        ("Sector", "Brione › Pampelmousse"),
        ("Area", "Brione › Pampelmousse › Shark Attack"),
        ("Line", "Brione › Pampelmousse › Shark Attack › The Vessel"),
    ],
)
def test_label_leaves_out_a_missing_region_name(monkeypatch, object_type, expected_label):
    task = _task(_target(object_type))
    monkeypatch.setattr("util.moderator_task_links._region_name", lambda: None)

    assert moderator_task_target_label(task) == expected_label


def test_label_skips_an_empty_region_name():
    region = Region.return_it()
    region.name = ""
    db.session.flush()
    task = _task(_target("Crag"))

    assert moderator_task_target_label(task) == "Brione"


def test_unsupported_target_type_falls_back_to_the_region_list():
    task = _task(_target("Post"))
    assert task.object_type == "Post"

    assert moderator_task_list_link(task) == "/topo/moderator-tasks"
    assert moderator_task_target_label(task) == "Post"


@pytest.mark.parametrize("object_type", ["Crag", "Sector", "Area", "Line"])
def test_deleted_target_falls_back_to_the_region_list(object_type):
    task = ModeratorTask(title="Orphaned", object_type=object_type, object_id=uuid.uuid4())
    db.session.add(task)
    db.session.flush()
    assert task.object is None

    assert moderator_task_list_link(task) == "/topo/moderator-tasks"
    assert moderator_task_target_label(task) == object_type


def test_object_type_must_match_the_target_class():
    """A task whose stored type disagrees with the loaded object never builds a path from the wrong model."""
    task = _task(_target("Sector"))
    task.object_type = "Crag"

    assert moderator_task_list_link(task) == "/topo/moderator-tasks"
    assert moderator_task_target_label(task) == "Crag"
