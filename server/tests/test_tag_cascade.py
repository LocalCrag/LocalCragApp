from extensions import db
from models.crag import Crag
from models.file import File
from models.gallery_image import GalleryImage, gallery_image_tags
from models.line import Line
from models.rock_explorer_feature import RockExplorerFeature
from models.tag import Tag


def _dangling_topo_tags():
    """Tags that point at a crag, sector, area or line that no longer exists."""
    return [tag for tag in Tag.query.all() if tag.object_type != "User" and tag.object is None]


def _gallery_items(client):
    rv = client.get("/api/gallery?per_page=100")
    assert rv.status_code == 200
    return rv.json["items"]


def test_deleting_a_line_deletes_its_tag_and_images_tagged_only_with_it(client, moderator_token):
    line_id = Line.find_by_slug("super-spreader").id
    tag_id = Tag.query.filter_by(object_type="Line", object_id=line_id).one().id
    image = GalleryImage.query.filter(GalleryImage.tags.any(Tag.id == tag_id)).one()
    image_id, file_id = image.id, image.file_id

    rv = client.delete("/api/lines/super-spreader", token=moderator_token)
    assert rv.status_code == 204

    db.session.expire_all()
    assert Tag.query.filter_by(object_type="Line", object_id=line_id).count() == 0
    assert db.session.execute(gallery_image_tags.select().where(gallery_image_tags.c.tag_id == tag_id)).all() == []
    # The line was the image's only tag. Without a tag no gallery lists it, so it is deleted too.
    assert GalleryImage.query.filter_by(id=image_id).count() == 0
    # The file row is left to the daily cleanup of unattached files.
    assert db.session.get(File, file_id) is not None

    items = _gallery_items(client)
    assert [item["id"] for item in items] != []
    assert str(image_id) not in [item["id"] for item in items]
    assert all(tag["object"] is not None for item in items for tag in item["tags"])


def test_deleting_a_line_keeps_images_that_have_another_tag(client, moderator_token):
    line = Line.find_by_slug("super-spreader")
    crag_tag = Tag.query.filter_by(object_type="Crag").first()
    image = GalleryImage.query.filter(GalleryImage.tags.any(Tag.object_id == line.id)).one()
    image.tags.append(crag_tag)
    db.session.commit()
    image_id = str(image.id)

    rv = client.delete("/api/lines/super-spreader", token=moderator_token)
    assert rv.status_code == 204

    item = next(item for item in _gallery_items(client) if item["id"] == image_id)
    assert [tag["objectType"] for tag in item["tags"]] == ["Crag"]
    assert item["tags"][0]["object"] is not None


def test_deleting_a_crag_deletes_the_tags_of_everything_below_it(client, admin_token):
    crag_id = Crag.find_by_slug("brione").id
    assert Tag.query.filter_by(object_type="Crag", object_id=crag_id).count() == 1

    rv = client.delete("/api/crags/brione", token=admin_token)
    assert rv.status_code == 204

    db.session.expire_all()
    assert Tag.query.filter_by(object_type="Crag", object_id=crag_id).count() == 0
    assert _dangling_topo_tags() == []
    assert all(tag["object"] is not None for item in _gallery_items(client) for tag in item["tags"])


def test_deleting_a_line_removes_it_from_rock_explorer_topo_links(client, moderator_token):
    line = Line.find_by_slug("super-spreader")
    feature = RockExplorerFeature()
    feature.title = "Linked feature"
    feature.geometry = {"type": "Point", "coordinates": [8.1, 50.2]}
    feature.topo_links = [Tag.query.filter_by(object_type="Line", object_id=line.id).one()]
    db.session.add(feature)
    db.session.commit()
    feature_id = feature.id

    rv = client.delete("/api/lines/super-spreader", token=moderator_token)
    assert rv.status_code == 204

    db.session.expire_all()
    assert db.session.get(RockExplorerFeature, feature_id).topo_links == []
