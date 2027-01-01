from extensions import db
from models.file import File
from models.gallery_image import GalleryImage, gallery_image_tags
from models.line import Line
from models.rock_explorer_feature import RockExplorerFeature
from models.tag import Tag


def _feature(title="Gallery feature"):
    feature = RockExplorerFeature()
    feature.title = title
    feature.geometry = {"type": "Point", "coordinates": [8.1, 50.2]}
    db.session.add(feature)
    db.session.flush()
    return feature


def _tag(object_type, object_id):
    tag = Tag.query.filter_by(object_type=object_type, object_id=object_id).first()
    if tag is None:
        tag = Tag()
        tag.object_type = object_type
        tag.object_id = object_id
    return tag


def _image(tags):
    image = GalleryImage()
    image.file_id = File.query.filter_by(original_filename="Hate it or love it.JPG").first().id
    image.tags = tags
    db.session.add(image)
    db.session.commit()
    return image.id, image.file_id


def _image_exists(image_id):
    db.session.expire_all()
    return GalleryImage.query.filter_by(id=image_id).count() == 1


def _feature_tag_count(feature_id):
    return Tag.query.filter_by(object_type="RockExplorerFeature", object_id=feature_id).count()


def test_deleting_a_feature_deletes_its_tag_and_gallery_images(client, moderator_token):
    feature_id = _feature().id
    tag = _tag("RockExplorerFeature", feature_id)
    image_id, file_id = _image([tag])
    tag_id = tag.id

    rv = client.delete(f"/api/rock-explorer/features/{feature_id}", token=moderator_token)
    assert rv.status_code == 204

    assert not _image_exists(image_id)
    assert _feature_tag_count(feature_id) == 0
    assert db.session.execute(gallery_image_tags.select().where(gallery_image_tags.c.tag_id == tag_id)).all() == []
    # The file row is left to the daily cleanup of unattached files.
    assert db.session.get(File, file_id) is not None


def test_deleting_a_feature_keeps_images_another_feature_still_uses(client, moderator_token):
    """A cloned draft shares the gallery images of its source."""
    feature_id = _feature().id
    clone_id = _feature("Clone").id
    image_id, _ = _image([_tag("RockExplorerFeature", feature_id), _tag("RockExplorerFeature", clone_id)])

    rv = client.delete(f"/api/rock-explorer/features/{feature_id}", token=moderator_token)
    assert rv.status_code == 204

    assert _image_exists(image_id)
    assert _feature_tag_count(feature_id) == 0
    rv = client.get(
        f"/api/gallery?tag-object-type=RockExplorerFeature&tag-object-id={clone_id}",
        token=moderator_token,
    )
    assert [item["id"] for item in rv.json["items"]] == [str(image_id)]
    assert [tag["object"]["id"] for tag in rv.json["items"][0]["tags"]] == [str(clone_id)]


def test_deleting_a_feature_does_not_move_its_images_to_the_public_gallery(client, moderator_token):
    """An image that also carries a topo tag was hidden from the public while the feature existed."""
    feature_id = _feature().id
    line = Line.find_by_slug("super-spreader")
    image_id, _ = _image([_tag("RockExplorerFeature", feature_id), _tag("Line", line.id)])

    rv = client.delete(f"/api/rock-explorer/features/{feature_id}", token=moderator_token)
    assert rv.status_code == 204

    assert not _image_exists(image_id)
    assert Tag.query.filter_by(object_type="Line", object_id=line.id).count() == 1
    rv = client.get("/api/gallery?per_page=100")
    assert str(image_id) not in [item["id"] for item in rv.json["items"]]
