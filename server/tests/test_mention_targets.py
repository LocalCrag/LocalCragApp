"""Paths and labels of the texts that contain a user mention (``util.user_mentions.mention_target``)."""

import uuid

import pytest

from extensions import db
from models.area import Area
from models.ascent import Ascent
from models.comment import Comment
from models.crag import Crag
from models.enums.map_marker_type_enum import MapMarkerType
from models.line import Line
from models.map_marker import MapMarker
from models.menu_page import MenuPage
from models.moderator_task import ModeratorTask
from models.post import Post
from models.region import Region
from models.sector import Sector
from models.topo_image import TopoImage
from models.user import User
from util.user_mentions import mention_target

TOPO = "/topo/brione/pampelmousse/shark-attack"


def _comment_on(target) -> Comment:
    comment = Comment(message="<p>Look at this</p>")
    comment.object = target
    comment.created_by_id = User.find_by_email("member@localcrag.invalid.org").id
    db.session.add(comment)
    db.session.flush()
    return comment


def _feature(title: str):
    from models.rock_explorer_feature import RockExplorerFeature

    feature = RockExplorerFeature()
    feature.title = title
    feature.geometry = {"type": "Point", "coordinates": [8.1, 50.2]}
    db.session.add(feature)
    db.session.flush()
    return feature


def _first_topo_image() -> TopoImage:
    return TopoImage.query.filter_by(order_index=0).first()


def _marker(name=None, **target) -> MapMarker:
    marker = MapMarker(type=MapMarkerType.OTHER, lat=46.2, lng=8.8, name=name, **target)
    db.session.add(marker)
    db.session.flush()
    return marker


@pytest.mark.parametrize(
    "entity_type, slug_or_title, expected_path, expected_label",
    [
        ("line", "the-vessel", f"{TOPO}/the-vessel", "The Vessel"),
        ("area", "shark-attack", TOPO, "Shark Attack"),
        ("sector", "pampelmousse", "/topo/brione/pampelmousse", "Pampelmousse"),
        ("crag", "brione", "/topo/brione", "Brione"),
    ],
)
def test_topo_entities_link_to_their_detail_page(entity_type, slug_or_title, expected_path, expected_label):
    model = {"line": Line, "area": Area, "sector": Sector, "crag": Crag}[entity_type]
    entity_id = model.get_id_by_slug(slug_or_title)

    assert mention_target(entity_type, entity_id) == (expected_path, expected_label)


def test_region_links_to_the_topo_root():
    assert mention_target("region", Region.return_it().id) == ("/topo", "Ticino")


def test_post_links_to_the_news_article():
    post = Post.query.filter_by(title="My First Post").first()
    assert mention_target("post", post.id) == (f"/news/{post.slug}", "My First Post")


def test_menu_page_links_to_the_page():
    page = MenuPage.query.filter_by(title="Legal Notice").first()
    assert mention_target("menu_page", page.id) == ("/pages/legal-notice", "Legal Notice")


def test_topo_image_without_title_is_labelled_by_its_area():
    image = _first_topo_image()
    image.title = None
    db.session.flush()

    assert mention_target("topo_image", image.id) == (f"{TOPO}/topo-images#{image.id}", "Shark Attack")


def test_topo_image_with_title_is_labelled_by_its_title():
    image = _first_topo_image()
    image.title = "Left face"
    db.session.flush()

    assert mention_target("topo_image", image.id) == (f"{TOPO}/topo-images#{image.id}", "Left face")


def test_moderator_task_links_to_the_task_list_of_its_target():
    task = ModeratorTask(title="Fix the grade")
    task.object = Line.find_by_slug("the-vessel")
    db.session.add(task)
    db.session.flush()

    assert mention_target("moderator_task", task.id) == (f"{TOPO}/the-vessel/moderator-tasks", "Fix the grade")


@pytest.mark.parametrize(
    "target_kind, expected_path, fallback_label",
    [
        ("crag", "/topo/brione", "Brione"),
        ("sector", "/topo/brione/pampelmousse", "Pampelmousse"),
        ("area", TOPO, "Shark Attack"),
        ("topo_image", None, "Shark Attack"),
    ],
)
@pytest.mark.parametrize("name", [None, "Parking spot"])
def test_map_marker_links_to_the_page_it_belongs_to(target_kind, expected_path, fallback_label, name):
    if target_kind == "topo_image":
        image = _first_topo_image()
        image.title = None
        marker = _marker(name, topo_image_id=image.id)
        expected_path = f"{TOPO}/topo-images#{image.id}"
    else:
        model = {"crag": Crag, "sector": Sector, "area": Area}[target_kind]
        slug = {"crag": "brione", "sector": "pampelmousse", "area": "shark-attack"}[target_kind]
        marker = _marker(name, **{f"{target_kind}_id": model.get_id_by_slug(slug)})

    assert mention_target("map_marker", marker.id) == (expected_path, name or fallback_label)


def test_map_marker_prefers_the_area_over_broader_targets():
    marker = _marker(
        None,
        crag_id=Crag.get_id_by_slug("chironico"),
        area_id=Area.get_id_by_slug("shark-attack"),
    )
    assert mention_target("map_marker", marker.id) == (TOPO, "Shark Attack")


def test_map_marker_without_a_target_has_no_path():
    marker = _marker("Lonely marker")
    assert mention_target("map_marker", marker.id) == (None, "Lonely marker")


def _comment_cases():
    return [
        ("line", lambda: Line.find_by_slug("the-vessel"), f"{TOPO}/the-vessel/comments#{{id}}", "The Vessel"),
        ("area", lambda: Area.find_by_slug("shark-attack"), f"{TOPO}/comments#{{id}}", "Shark Attack"),
        (
            "sector",
            lambda: Sector.find_by_slug("pampelmousse"),
            "/topo/brione/pampelmousse/comments#{id}",
            "Pampelmousse",
        ),
        ("crag", lambda: Crag.find_by_slug("brione"), "/topo/brione/comments#{id}", "Brione"),
        ("region", Region.return_it, "/topo/comments#{id}", "Ticino"),
        (
            "post",
            lambda: Post.query.filter_by(title="My First Post").first(),
            "/news/my-first-post#{id}",
            "My First Post",
        ),
        (
            "ascent",
            lambda: Ascent.query.filter_by(line_id=Line.get_id_by_slug("super-spreader")).first(),
            f"{TOPO}/super-spreader/ascents?ascent={{object_id}}#{{id}}",
            "Super-Spreader",
        ),
        (
            "rock_explorer_feature",
            lambda: _feature("Boulder Field"),
            "/rock-explorer/{object_id}?tab=comments#{id}",
            "Boulder Field",
        ),
    ]


@pytest.mark.parametrize(
    "target_factory, path_template, expected_label",
    [case[1:] for case in _comment_cases()],
    ids=[case[0] for case in _comment_cases()],
)
def test_comment_links_to_the_conversation(target_factory, path_template, expected_label):
    target = target_factory()
    comment = _comment_on(target)

    path, label = mention_target("comment", comment.id)

    assert path == path_template.format(id=comment.id, object_id=target.id)
    assert label == expected_label


def test_comment_on_a_deleted_object_has_neither_path_nor_label():
    comment = Comment(message="<p>Orphan</p>", object_type="Line", object_id=uuid.uuid4())
    db.session.add(comment)
    db.session.flush()

    assert mention_target("comment", comment.id) == (None, None)


@pytest.mark.parametrize(
    "entity_type",
    [
        "comment",
        "line",
        "area",
        "sector",
        "crag",
        "region",
        "post",
        "menu_page",
        "topo_image",
        "map_marker",
        "moderator_task",
    ],
)
def test_missing_entity_has_neither_path_nor_label(entity_type):
    assert mention_target(entity_type, uuid.uuid4()) == (None, None)


@pytest.mark.parametrize(
    "entity_type, entity_id",
    [
        (None, uuid.uuid4()),
        ("", uuid.uuid4()),
        ("line", None),
        ("ascent", uuid.uuid4()),
        ("unknown", uuid.uuid4()),
    ],
)
def test_unsupported_or_incomplete_reference_has_no_target(entity_type, entity_id):
    assert mention_target(entity_type, entity_id) == (None, None)
