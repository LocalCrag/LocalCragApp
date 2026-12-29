"""Target links and subjects shown in the dialogs for accepted or rejected suggestions."""

import uuid

import pytest

from extensions import db
from models.enums.publication_status_enum import PublicationStatusEnum
from models.line import Line
from models.topo_image import TopoImage
from util.suggestions import published_suggestion_link, suggestion_review_subject

TOPO = "/topo/brione/pampelmousse/shark-attack"


def _line(status=PublicationStatusEnum.PUBLISHED) -> Line:
    line = Line.find_by_slug("super-spreader")
    line.publication_status = status
    db.session.flush()
    return line


def _image(status=PublicationStatusEnum.PUBLISHED) -> TopoImage:
    image = TopoImage.query.filter_by(order_index=0).first()
    image.publication_status = status
    db.session.flush()
    return image


def test_published_line_links_to_its_detail_page():
    line = _line()
    assert published_suggestion_link("line", line.id) == f"{TOPO}/super-spreader"


def test_published_topo_image_links_to_the_image_in_its_area():
    image = _image()
    assert published_suggestion_link("topo_image", image.id) == f"{TOPO}/topo-images#{image.id}"


@pytest.mark.parametrize(
    "status",
    [PublicationStatusEnum.DRAFT, PublicationStatusEnum.REJECTED, PublicationStatusEnum.ARCHIVED],
)
@pytest.mark.parametrize("entity_type", ["line", "topo_image"])
def test_unpublished_suggestion_has_no_link(entity_type, status):
    entity = _line(status) if entity_type == "line" else _image(status)
    assert published_suggestion_link(entity_type, entity.id) is None


@pytest.mark.parametrize(
    "entity_type, entity_id",
    [
        ("line", uuid.uuid4()),
        ("topo_image", uuid.uuid4()),
        ("area", None),
        ("crag", uuid.uuid4()),
        (None, uuid.uuid4()),
    ],
)
def test_missing_or_unsupported_entity_has_no_link(entity_type, entity_id):
    assert published_suggestion_link(entity_type, entity_id) is None


@pytest.mark.parametrize("entity_type", ["line", "topo_image"])
def test_suggestion_outside_a_complete_hierarchy_has_no_link(entity_type):
    entity = _line() if entity_type == "line" else _image()
    with db.session.no_autoflush:
        entity.area.sector = None
        assert published_suggestion_link(entity_type, entity.id) is None


def test_line_subject_carries_names_and_line_paths():
    line = _line(PublicationStatusEnum.DRAFT)
    line.color = "#ff0000"
    db.session.flush()

    subject = suggestion_review_subject("line", line.id)

    assert subject["kind"] == "line"
    assert subject["name"] == "Super-Spreader"
    assert subject["color"] == "#ff0000"
    assert (subject["cragName"], subject["sectorName"], subject["areaName"]) == (
        "Brione",
        "Pampelmousse",
        "Shark Attack",
    )
    assert len(subject["linePaths"]) == len(line.line_paths) == 2
    assert {path["topoImage"]["id"] for path in subject["linePaths"]} == {
        str(path.topo_image_id) for path in line.line_paths
    }


def test_topo_image_subject_shows_the_image_without_drawn_lines():
    image = _image(PublicationStatusEnum.REJECTED)
    image.title = "Left face"
    db.session.flush()
    assert image.line_paths, "sample image should have line paths that the subject leaves out"

    subject = suggestion_review_subject("topo_image", image.id)

    assert subject["kind"] == "topoImage"
    assert subject["title"] == "Left face"
    assert (subject["cragName"], subject["sectorName"], subject["areaName"]) == (
        "Brione",
        "Pampelmousse",
        "Shark Attack",
    )
    assert subject["image"]["id"] == str(image.id)
    assert subject["image"]["linePaths"] == []
    assert subject["image"]["tabuAreas"] == []


@pytest.mark.parametrize(
    "entity_type, entity_id",
    [
        ("line", uuid.uuid4()),
        ("topo_image", uuid.uuid4()),
        ("line", None),
        ("topo_image", None),
        ("area", uuid.uuid4()),
        (None, None),
    ],
)
def test_missing_or_unsupported_entity_has_no_subject(entity_type, entity_id):
    assert suggestion_review_subject(entity_type, entity_id) is None


@pytest.mark.parametrize("entity_type", ["line", "topo_image"])
def test_suggestion_without_an_area_has_no_subject(entity_type):
    entity = _line() if entity_type == "line" else _image()
    with db.session.no_autoflush:
        entity.area = None
        assert suggestion_review_subject(entity_type, entity.id) is None
