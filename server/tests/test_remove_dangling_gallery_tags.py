"""The data migration that removes gallery tags of objects deleted before the cascade listeners existed."""

import uuid

import pytest
from sqlalchemy import func, select

from extensions import db
from migrations.util_scripts.remove_dangling_gallery_tags import (
    TAG_TARGET_TABLES,
    remove_dangling_gallery_tags,
)
from models.file import File
from models.gallery_image import GalleryImage, gallery_image_tags
from models.line import Line
from models.rock_explorer_feature import (
    RockExplorerFeature,
    rock_explorer_feature_tags,
)
from models.tag import Tag
from models.user import User
from webargs_schemas.tag_args import tag_args


def _tag(object_type, object_id=None):
    """A tag for the object. Without an id it points at an object that no longer exists."""
    tag = Tag()
    tag.object_type = object_type
    tag.object_id = object_id or uuid.uuid4()
    db.session.add(tag)
    return tag


def _valid_tag(object_type):
    return Tag.query.filter_by(object_type=object_type).first()


def _image(tags):
    image = GalleryImage()
    image.file_id = File.query.filter_by(original_filename="Hate it or love it.JPG").first().id
    image.tags = tags
    db.session.add(image)
    db.session.flush()
    return image.id


def _feature(title="Gallery feature"):
    feature = RockExplorerFeature()
    feature.title = title
    feature.geometry = {"type": "Point", "coordinates": [8.1, 50.2]}
    db.session.add(feature)
    db.session.flush()
    return feature


def _run():
    db.session.flush()
    counts = remove_dangling_gallery_tags(db.session.connection())
    db.session.expire_all()
    return counts


def _image_exists(image_id):
    return GalleryImage.query.filter_by(id=image_id).count() == 1


def _image_tag_types(image_id):
    return sorted(tag.object_type for tag in GalleryImage.query.filter_by(id=image_id).one().tags)


def _count(table):
    return db.session.execute(select(func.count()).select_from(table)).scalar_one()


def _removed(counts):
    return {name: count for name, count in counts.items() if count}


def test_every_tag_type_has_a_target_table(client):
    assert set(TAG_TARGET_TABLES) == set(tag_args["objectType"].validate.choices)


def test_nothing_is_removed_when_no_tag_dangles(client):
    tags_before = Tag.query.count()
    images_before = GalleryImage.query.count()
    links_before = _count(gallery_image_tags)
    assert tags_before > 0 and images_before > 0

    counts = _run()

    assert _removed(counts) == {}
    assert Tag.query.count() == tags_before
    assert GalleryImage.query.count() == images_before
    assert _count(gallery_image_tags) == links_before


@pytest.mark.parametrize("object_type", ["Line", "Area", "Sector", "Crag", "User"])
def test_dangling_tag_is_removed_with_images_tagged_only_with_it(client, object_type):
    tags_before = Tag.query.count()
    images_before = GalleryImage.query.count()
    tag = _tag(object_type)
    db.session.flush()
    tag_id = tag.id
    image_id = _image([tag])
    file_id = GalleryImage.query.filter_by(id=image_id).one().file_id

    counts = _run()

    assert _removed(counts) == {f"tags_{object_type}": 1, "gallery_image_tags": 1, "gallery_images_untagged": 1}
    assert db.session.get(Tag, tag_id) is None
    assert not _image_exists(image_id)
    # Everything that was valid before is still there.
    assert Tag.query.count() == tags_before
    assert GalleryImage.query.count() == images_before
    # The file row is left to the daily cleanup of unattached files.
    assert db.session.get(File, file_id) is not None


def test_image_with_another_valid_tag_is_kept(client):
    member = User.find_by_email("member@localcrag.invalid.org")
    kept_by_crag = _image([_tag("Line"), _valid_tag("Crag")])
    kept_by_user = _image([_tag("Area"), _tag("User", member.id)])
    removed = _image([_tag("Line"), _tag("Sector"), _tag("User")])

    counts = _run()

    assert _removed(counts) == {
        "tags_Line": 2,
        "tags_Area": 1,
        "tags_Sector": 1,
        "tags_User": 1,
        "gallery_image_tags": 5,
        "gallery_images_untagged": 1,
    }
    assert _image_tag_types(kept_by_crag) == ["Crag"]
    assert _image_tag_types(kept_by_user) == ["User"]
    assert not _image_exists(removed)


def test_tag_without_object_id_is_removed(client):
    tag = _tag("Line")
    tag.object_id = None
    image_id = _image([tag])

    counts = _run()

    assert _removed(counts) == {"tags_Line": 1, "gallery_image_tags": 1, "gallery_images_untagged": 1}
    assert not _image_exists(image_id)


def test_untagged_image_without_a_dangling_tag_is_left_alone(client):
    """Only images that lose a tag here are looked at."""
    untagged = _image([])
    _image([_tag("Line")])

    counts = _run()

    assert counts["gallery_images_untagged"] == 1
    assert _image_exists(untagged)


def test_dangling_tag_is_removed_from_rock_explorer_topo_links(client):
    line = Line.find_by_slug("super-spreader")
    valid_tag = Tag.query.filter_by(object_type="Line", object_id=line.id).one()
    feature = _feature()
    feature.topo_links = [_tag("Line"), _tag("Crag"), valid_tag]
    feature_id = feature.id

    counts = _run()

    assert _removed(counts) == {"tags_Line": 1, "tags_Crag": 1, "rock_explorer_feature_tags": 2}
    feature = db.session.get(RockExplorerFeature, feature_id)
    assert [tag.id for tag in feature.topo_links] == [valid_tag.id]
    assert _count(rock_explorer_feature_tags) == 1


def test_images_of_a_deleted_rock_explorer_feature_are_removed_even_with_other_tags(client):
    """Without the feature tag a members-only image would turn up in the public galleries."""
    only_feature = _image([_tag("RockExplorerFeature")])
    with_line = _image([_tag("RockExplorerFeature"), _valid_tag("Line")])
    line_tags_before = Tag.query.filter_by(object_type="Line").count()

    counts = _run()

    assert _removed(counts) == {
        "tags_RockExplorerFeature": 2,
        # Two links to the dangling tags and the link of the deleted image to its line tag.
        "gallery_image_tags": 3,
        "gallery_images_rock_explorer": 2,
    }
    assert not _image_exists(only_feature)
    assert not _image_exists(with_line)
    assert Tag.query.filter_by(object_type="RockExplorerFeature").count() == 0
    # The line tag itself is valid and stays.
    assert Tag.query.filter_by(object_type="Line").count() == line_tags_before


def test_image_that_another_rock_explorer_feature_still_uses_is_kept(client):
    """A cloned draft shares the gallery images of its source."""
    clone = _feature("Clone")
    clone_tag = _tag("RockExplorerFeature", clone.id)
    shared = _image([_tag("RockExplorerFeature"), clone_tag])
    # Shared by two deleted features only: nothing uses it any more.
    dead = _image([_tag("RockExplorerFeature"), _tag("RockExplorerFeature")])
    clone_tag_id = clone_tag.id

    counts = _run()

    assert _removed(counts) == {
        "tags_RockExplorerFeature": 3,
        "gallery_image_tags": 3,
        "gallery_images_rock_explorer": 1,
    }
    assert _image_exists(shared)
    assert [tag.id for tag in GalleryImage.query.filter_by(id=shared).one().tags] == [clone_tag_id]
    assert not _image_exists(dead)


def test_second_run_removes_nothing(client):
    _image([_tag("Line"), _valid_tag("Crag")])
    _image([_tag("RockExplorerFeature")])
    assert _removed(_run()) != {}

    assert _removed(_run()) == {}
