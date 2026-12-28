from extensions import db
from models.area import Area
from models.crag import Crag
from models.file import File
from models.gallery_image import GalleryImage
from models.secret_topo_entity import SecretTopoEntity
from models.user import User
from tests.gallery_files import MEMBER, USER, own_file
from tests.test_suggestions import _create_draft_line
from util.propagating_boolean_attrs import update_crag_propagating_boolean_attr


def _gallery_put_payload(tags, description=None, lat=None, lng=None):
    return {
        "tags": tags,
        "description": description,
        "lat": lat,
        "lng": lng,
    }


def _secret_line_payload():
    return {
        "name": "Gallery Secret Line",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 20,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 5,
        "faYear": 2016,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "FRENCH",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "morpho": True,
        "variant": False,
        "lowball": True,
        "noTopout": True,
        "badDropzone": True,
        "childFriendly": True,
        "roof": True,
        "slab": True,
        "vertical": True,
        "overhang": True,
        "athletic": True,
        "technical": True,
        "endurance": True,
        "cruxy": True,
        "dyno": True,
        "jugs": True,
        "sloper": True,
        "crimps": True,
        "pockets": True,
        "pinches": True,
        "undercling": True,
        "crack": True,
        "dihedral": True,
        "compression": True,
        "arete": True,
        "mantle": True,
        "secret": True,
        "closureSchedules": [],
    }


def test_secret_gallery_images_excluded_from_global_listing(client, moderator_token, member_token):
    rv = client.get("/api/gallery")
    assert rv.status_code == 200
    public_count = len(rv.json["items"])

    line_data = _secret_line_payload()
    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    line_id = rv.json["id"]
    assert db.session.get(SecretTopoEntity, line_id) is not None

    file_id = own_file("Hate it or love it.JPG", MEMBER)
    rv = client.post(
        "/api/gallery",
        token=member_token,
        json={"fileId": file_id, "tags": [{"objectType": "Line", "objectId": line_id}]},
    )
    assert rv.status_code == 201
    secret_image_id = rv.json["id"]

    rv = client.get("/api/gallery")
    assert rv.status_code == 200
    anonymous_ids = {item["id"] for item in rv.json["items"]}
    assert secret_image_id not in anonymous_ids
    assert len(rv.json["items"]) == public_count

    rv = client.get("/api/gallery", token=member_token)
    assert rv.status_code == 200
    member_ids = {item["id"] for item in rv.json["items"]}
    assert secret_image_id in member_ids


def test_secret_gallery_images_tagged_to_secret_area_are_hidden(client, moderator_token, member_token):
    secret_area = Area.find_by_slug("shark-attack")
    secret_area.secret = True
    db.session.commit()
    assert db.session.get(SecretTopoEntity, secret_area.id) is not None

    rv = client.get("/api/gallery")
    assert rv.status_code == 200
    public_count = len(rv.json["items"])

    file_id = own_file("Hate it or love it.JPG", MEMBER)
    rv = client.post(
        "/api/gallery",
        token=member_token,
        json={"fileId": file_id, "tags": [{"objectType": "Area", "objectId": str(secret_area.id)}]},
    )
    assert rv.status_code == 201
    secret_image_id = rv.json["id"]

    rv = client.get("/api/gallery")
    assert rv.status_code == 200
    assert secret_image_id not in {item["id"] for item in rv.json["items"]}
    assert len(rv.json["items"]) == public_count

    rv = client.get("/api/gallery", token=member_token)
    assert rv.status_code == 200
    assert secret_image_id in {item["id"] for item in rv.json["items"]}


def test_successful_create_gallery_image(client, user_token):
    image_id = own_file("Love it or leave it.JPG", USER)
    user = User.query.filter_by(email="user@localcrag.invalid.org").first()
    post_data = {"fileId": image_id, "tags": [{"objectType": "User", "objectId": user.id}]}

    rv = client.post("/api/gallery", token=user_token, json=post_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["image"]["id"] == str(image_id)
    assert res.get("createdBy") is not None
    assert "avatar" in res["createdBy"]
    assert res["tags"][0]["objectType"] == "User"
    assert res["tags"][0]["object"]["id"] == str(user.id)
    assert res["id"] is not None
    expected_id = res["id"]

    # Check, that the image is now shown in the user's gallery
    rv = client.get(f"/api/gallery?page=1&tag-object-type=User&tag-object-slug={user.slug}")
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 1
    assert res["items"][0]["id"] == expected_id

    # Check, that the image is not shown in the line gallery of e.g. superspreader
    rv = client.get("/api/gallery?page=1&tag-object-type=Line&tag-object-slug=super-spreader")
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 1
    assert res["items"][0]["id"] != expected_id

    # Check, that the main gallery shows the image
    rv = client.get("/api/gallery")
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 3
    all_ids = [r["id"] for r in res["items"]]
    assert expected_id in all_ids


def test_try_creating_gallery_image_with_invalid_object_type(client, user_token):
    image_id = File.query.filter_by(original_filename="Love it or leave it.JPG").first().id
    post_data = {"fileId": image_id, "tags": [{"objectType": "Invalid", "objectId": image_id}]}  # some valid uuid..

    rv = client.post("/api/gallery", token=user_token, json=post_data)
    assert rv.status_code == 400


def test_try_creating_gallery_image_with_invalid_object_id(client, user_token):
    image_id = own_file("Love it or leave it.JPG", USER)
    post_data = {
        "fileId": image_id,
        "tags": [{"objectType": "User", "objectId": image_id}],  # Valid UUID, but not belonging to a user
    }

    rv = client.post("/api/gallery", token=user_token, json=post_data)
    assert rv.status_code == 404


def test_get_gallery_images(client):
    rv = client.get("/api/gallery")
    assert rv.status_code == 200
    res = rv.json
    assert len(res) == 2


def test_get_gallery_images_for_line(client):
    rv = client.get("/api/gallery?page=1&tag-object-type=Line&tag-object-slug=super-spreader")
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 1
    assert res["items"][0].get("createdBy") is not None
    assert "avatar" in res["items"][0]["createdBy"]
    assert res["items"][0]["tags"][0]["objectType"] == "Line"

    rv = client.get("/api/gallery?page=1&tag-object-type=Line&tag-object-slug=the-vessel")
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 0


def test_get_gallery_images_for_crag(client):
    rv = client.get("/api/gallery?page=1&tag-object-type=Crag&tag-object-slug=brione")
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 2
    all_object_types = [
        r["tags"][0]["objectType"] for r in res["items"]
    ]  # Both have only 1 tag, so we can just take the first
    assert "Crag" in all_object_types
    assert "Line" in all_object_types


def test_delete_gallery_image_with_moderator(client, moderator_token):
    image_id = GalleryImage.query.first().id
    rv = client.delete(f"/api/gallery/{image_id}", token=moderator_token)
    assert rv.status_code == 204


def test_delete_moderators_gallery_image_with_user(client, user_token):
    gallery_images = GalleryImage.query.all()
    moderator_gallery_image = [gi for gi in gallery_images if gi.tags[0].object_type == "Crag"][0]
    rv = client.delete(f"/api/gallery/{moderator_gallery_image.id}", token=user_token)
    assert rv.status_code == 401


def test_delete_users_gallery_image_with_user(client, user_token):
    gallery_images = GalleryImage.query.all()
    user_gallery_image = [gi for gi in gallery_images if gi.tags[0].object_type == "Line"][0]
    rv = client.delete(f"/api/gallery/{user_gallery_image.id}", token=user_token)
    assert rv.status_code == 204


def test_update_own_gallery_image(client, moderator_token):
    gallery_images = GalleryImage.query.all()
    user_gallery_image = [gi for gi in gallery_images if gi.tags[0].object_type == "Crag"][0]
    user = User.query.filter_by(email="user@localcrag.invalid.org").first()
    put_data = _gallery_put_payload([{"objectType": "User", "objectId": user.id}])
    rv = client.put(f"/api/gallery/{user_gallery_image.id}", token=moderator_token, json=put_data)
    assert rv.status_code == 200
    res = rv.json
    assert res["tags"][0]["objectType"] == "User"
    assert len(res["tags"]) == 1


def test_update_moderator_gallery_image_with_user(client, user_token):
    gallery_images = GalleryImage.query.all()
    moderator_gallery_image = [gi for gi in gallery_images if gi.tags[0].object_type == "Crag"][0]
    user = User.query.filter_by(email="user@localcrag.invalid.org").first()
    put_data = _gallery_put_payload([{"objectType": "User", "objectId": user.id}])
    rv = client.put(f"/api/gallery/{moderator_gallery_image.id}", token=user_token, json=put_data)
    assert rv.status_code == 401


def test_update_users_gallery_image_with_moderator(client, moderator_token):
    gallery_images = GalleryImage.query.all()
    user_gallery_image = [gi for gi in gallery_images if gi.tags[0].object_type == "Line"][0]
    user = User.query.filter_by(email="user@localcrag.invalid.org").first()
    put_data = _gallery_put_payload([{"objectType": "User", "objectId": user.id}])
    rv = client.put(f"/api/gallery/{user_gallery_image.id}", token=moderator_token, json=put_data)
    assert rv.status_code == 200
    res = rv.json
    assert res["tags"][0]["objectType"] == "User"
    assert len(res["tags"]) == 1


# --- Rock explorer gallery access-control tests ------------------------------------------------


def _create_rock_explorer_feature():
    from extensions import db
    from models.rock_explorer_feature import RockExplorerFeature

    feature = RockExplorerFeature()
    feature.title = "Gallery feature"
    feature.geometry = {"type": "Point", "coordinates": [8.1, 50.2]}
    db.session.add(feature)
    db.session.commit()
    return feature


def _file_id(owner=None):
    if owner:
        return own_file("Hate it or love it.JPG", owner)
    return File.query.filter_by(original_filename="Hate it or love it.JPG").first().id


def test_rock_explorer_moderator_can_create_gallery_image_for_feature(client, member_token, moderator_token):
    feature = _create_rock_explorer_feature()

    rv = client.post(
        "/api/gallery",
        token=moderator_token,
        json={"fileId": _file_id(), "tags": [{"objectType": "RockExplorerFeature", "objectId": str(feature.id)}]},
    )
    assert rv.status_code == 201
    assert rv.json["tags"][0]["objectType"] == "RockExplorerFeature"
    assert rv.json["tags"][0]["object"]["id"] == str(feature.id)
    assert rv.json["tags"][0]["object"]["title"] == feature.title


def test_rock_explorer_published_feature_images_need_a_moderator(client, member_token, moderator_token):
    feature = _create_rock_explorer_feature()
    feature_tag = {"objectType": "RockExplorerFeature", "objectId": str(feature.id)}

    rv = client.post("/api/gallery", token=member_token, json={"fileId": _file_id(MEMBER), "tags": [feature_tag]})
    assert rv.status_code == 401

    created = client.post("/api/gallery", token=member_token, json={"fileId": _file_id(MEMBER), "tags": []})
    assert created.status_code == 201
    rv = client.put(f"/api/gallery/{created.json['id']}", token=member_token, json=_gallery_put_payload([feature_tag]))
    assert rv.status_code == 401

    rv = client.post("/api/gallery", token=moderator_token, json={"fileId": _file_id(), "tags": [feature_tag]})
    assert rv.status_code == 201
    image_id = rv.json["id"]
    rv = client.put(f"/api/gallery/{image_id}", token=moderator_token, json=_gallery_put_payload([feature_tag], "New"))
    assert rv.status_code == 200


def test_rock_explorer_gating_does_not_block_regular_uploads(client, user_token):
    user = User.query.filter_by(email="user@localcrag.invalid.org").first()

    rv = client.post(
        "/api/gallery",
        token=user_token,
        json={"fileId": _file_id(USER), "tags": [{"objectType": "User", "objectId": str(user.id)}]},
    )
    assert rv.status_code == 201


def test_rock_explorer_member_can_list_images_by_tag_object_id(client, member_token, moderator_token):
    feature = _create_rock_explorer_feature()

    rv = client.post(
        "/api/gallery",
        token=moderator_token,
        json={"fileId": _file_id(), "tags": [{"objectType": "RockExplorerFeature", "objectId": str(feature.id)}]},
    )
    assert rv.status_code == 201
    image_id = rv.json["id"]

    rv = client.get(
        f"/api/gallery?page=1&tag-object-type=RockExplorerFeature&tag-object-id={feature.id}",
        token=member_token,
    )
    assert rv.status_code == 200
    assert [item["id"] for item in rv.json["items"]] == [image_id]


def test_rock_explorer_anonymous_and_non_member_cannot_list_images_by_tag(client, user_token):
    feature = _create_rock_explorer_feature()

    url_feature = f"/api/gallery?page=1&tag-object-type=RockExplorerFeature&tag-object-id={feature.id}"
    rv = client.get(url_feature)
    assert rv.status_code == 401
    rv = client.get(url_feature, token=user_token)
    assert rv.status_code == 401


def test_rock_explorer_tag_listing_requires_tag_object_id(client, member_token):
    rv = client.get("/api/gallery?page=1&tag-object-type=RockExplorerFeature", token=member_token)
    assert rv.status_code == 400


def test_rock_explorer_images_excluded_from_unfiltered_gallery(client, member_token, user_token, moderator_token):
    """Region gallery never lists rock explorer images (issue #1246), including for members."""
    feature = _create_rock_explorer_feature()

    rv = client.get("/api/gallery")
    assert rv.status_code == 200
    baseline_count = len(rv.json["items"])

    rv = client.post(
        "/api/gallery",
        token=moderator_token,
        json={"fileId": _file_id(), "tags": [{"objectType": "RockExplorerFeature", "objectId": str(feature.id)}]},
    )
    assert rv.status_code == 201
    new_image_id = rv.json["id"]

    for token in (None, user_token, member_token):
        rv = client.get("/api/gallery", token=token) if token else client.get("/api/gallery")
        assert rv.status_code == 200
        assert len(rv.json["items"]) == baseline_count
        assert new_image_id not in {item["id"] for item in rv.json["items"]}

    rv = client.get(
        f"/api/gallery?page=1&tag-object-type=RockExplorerFeature&tag-object-id={feature.id}",
        token=member_token,
    )
    assert rv.status_code == 200
    assert new_image_id in {item["id"] for item in rv.json["items"]}


def test_update_gallery_image_gps_coordinates(client, member_token, moderator_token):
    feature = _create_rock_explorer_feature()
    feature_tag = {"objectType": "RockExplorerFeature", "objectId": str(feature.id)}

    rv = client.post(
        "/api/gallery",
        token=moderator_token,
        json={
            "fileId": _file_id(),
            "tags": [feature_tag],
        },
    )
    assert rv.status_code == 201
    image_id = rv.json["id"]
    assert rv.json["lat"] is None
    assert rv.json["lng"] is None
    assert "exifLat" not in rv.json["image"]
    assert "lng" not in rv.json["image"]

    stored_file = File.query.filter_by(id=_file_id()).first()
    stored_file.exif_lat = 51.5
    stored_file.exif_lng = 7.4
    db.session.add(stored_file)
    db.session.commit()
    hidden = client.post(
        "/api/gallery",
        token=moderator_token,
        json={"fileId": _file_id(), "tags": [feature_tag]},
    )
    assert hidden.status_code == 201
    assert hidden.json["lat"] is None
    assert hidden.json["lng"] is None

    rv = client.put(
        f"/api/gallery/{image_id}",
        token=moderator_token,
        json=_gallery_put_payload([feature_tag], lat=50.123456, lng=8.654321),
    )
    assert rv.status_code == 200
    assert rv.json["lat"] == 50.123456
    assert rv.json["lng"] == 8.654321

    image = GalleryImage.query.filter_by(id=image_id).first()
    assert image.lat == 50.123456
    assert image.lng == 8.654321
    # A published location is the gallery image's coordinates, not camera GPS on the file.
    assert image.file.exif_lat == 51.5
    assert image.file.exif_lng == 7.4

    rv = client.put(
        f"/api/gallery/{image_id}",
        token=moderator_token,
        json=_gallery_put_payload([feature_tag], lat=None, lng=None),
    )
    assert rv.status_code == 200
    assert rv.json["lat"] is None
    assert rv.json["lng"] is None

    rv = client.put(
        f"/api/gallery/{image_id}",
        token=moderator_token,
        json=_gallery_put_payload([feature_tag], lat=50.1, lng=None),
    )
    assert rv.status_code == 400


def _gallery_file_id(owner=None):
    if owner:
        return str(own_file("Love it or leave it.JPG", owner))
    return str(File.query.filter_by(original_filename="Love it or leave it.JPG").first().id)


def test_gallery_tags_need_secret_access(client, user_token, member_token):
    crag = Crag.find_by_slug("brione")
    update_crag_propagating_boolean_attr(crag, True, "secret")
    db.session.commit()
    post_data = {"fileId": _gallery_file_id(USER), "tags": [{"objectType": "Crag", "objectId": str(crag.id)}]}

    rv = client.post("/api/gallery", token=user_token, json=post_data)
    assert rv.status_code == 404
    assert "brione" not in rv.text.lower()

    _gallery_file_id(MEMBER)
    rv = client.post("/api/gallery", token=member_token, json=post_data)
    assert rv.status_code == 201


def test_gallery_tags_hide_other_users_draft_lines(client, user_token, member_token):
    created = _create_draft_line(client, member_token)
    assert created.status_code == 201, created.text
    post_data = {"fileId": _gallery_file_id(USER), "tags": [{"objectType": "Line", "objectId": created.json["id"]}]}

    rv = client.post("/api/gallery", token=user_token, json=post_data)
    assert rv.status_code == 404
    assert created.json["slug"] not in rv.text

    _gallery_file_id(MEMBER)
    rv = client.post("/api/gallery", token=member_token, json=post_data)
    assert rv.status_code == 201


def test_gallery_image_keeps_existing_tags_when_target_turns_secret(client, user_token):
    crag = Crag.find_by_slug("brione")
    tags = [{"objectType": "Crag", "objectId": str(crag.id)}]
    created = client.post("/api/gallery", token=user_token, json={"fileId": _gallery_file_id(USER), "tags": tags})
    assert created.status_code == 201

    update_crag_propagating_boolean_attr(crag, True, "secret")
    db.session.commit()

    rv = client.put(f"/api/gallery/{created.json['id']}", token=user_token, json=_gallery_put_payload(tags, "New"))
    assert rv.status_code == 200


def _post_gallery_image(client, token, tags):
    rv = client.post("/api/gallery", token=token, json={"fileId": _gallery_file_id(MEMBER), "tags": tags})
    assert rv.status_code == 201, rv.text
    return rv.json["id"]


def _listed_image(client, image_id, token=None, query=""):
    rv = client.get(f"/api/gallery?per_page=100{query}", token=token)
    assert rv.status_code == 200
    return next((item for item in rv.json["items"] if item["id"] == image_id), None)


def _tag_slugs(item):
    return {tag["object"]["slug"] for tag in item["tags"] if tag["object"]}


def test_gallery_hides_draft_line_tags_from_other_users(client, member_token, user_token, moderator_token):
    created = _create_draft_line(client, member_token, "Gallery Draft Line")
    assert created.status_code == 201, created.text
    slug = created.json["slug"]
    area = Area.find_by_slug("shark-attack")
    image_id = _post_gallery_image(
        client,
        member_token,
        [{"objectType": "Line", "objectId": created.json["id"]}, {"objectType": "Area", "objectId": str(area.id)}],
    )

    for token in (None, user_token):
        item = _listed_image(client, image_id, token)
        assert item is not None
        assert slug not in _tag_slugs(item)
        assert "shark-attack" in _tag_slugs(item)
        item = _listed_image(client, image_id, token, "&tag-object-type=Area&tag-object-slug=shark-attack")
        assert slug not in _tag_slugs(item)
        rv = client.get(f"/api/gallery?tag-object-type=Line&tag-object-slug={slug}", token=token)
        assert rv.status_code == 200
        assert rv.json["items"] == []
        assert slug not in rv.text

    for token in (member_token, moderator_token):
        item = _listed_image(client, image_id, token)
        assert slug in _tag_slugs(item)
        rv = client.get(f"/api/gallery?tag-object-type=Line&tag-object-slug={slug}", token=token)
        assert image_id in {item["id"] for item in rv.json["items"]}


def test_gallery_hides_images_tagged_only_with_draft_lines(client, member_token, user_token):
    created = _create_draft_line(client, member_token, "Gallery Only Draft")
    assert created.status_code == 201, created.text
    image_id = _post_gallery_image(client, member_token, [{"objectType": "Line", "objectId": created.json["id"]}])

    assert _listed_image(client, image_id) is None
    assert _listed_image(client, image_id, user_token) is None
    assert _listed_image(client, image_id, query="&tag-object-type=Area&tag-object-slug=shark-attack") is None
    assert _listed_image(client, image_id, member_token) is not None

    anonymous_count = client.get("/api/areas/shark-attack").json["imageCount"]
    owner_count = client.get("/api/areas/shark-attack", token=member_token).json["imageCount"]
    assert owner_count == anonymous_count + 1


def test_gallery_hides_rejected_line_tags(client, member_token, moderator_token):
    created = _create_draft_line(client, member_token, "Gallery Rejected Line")
    assert created.status_code == 201, created.text
    slug = created.json["slug"]
    area = Area.find_by_slug("shark-attack")
    image_id = _post_gallery_image(
        client,
        member_token,
        [{"objectType": "Line", "objectId": created.json["id"]}, {"objectType": "Area", "objectId": str(area.id)}],
    )
    rv = client.post(f"/api/lines/{slug}/reject", token=moderator_token, json={"message": "Duplicate"})
    assert rv.status_code == 204, rv.text

    for token in (None, member_token, moderator_token):
        item = _listed_image(client, image_id, token)
        assert item is not None
        assert slug not in _tag_slugs(item)


def test_gallery_keeps_published_line_tags(client, member_token, moderator_token):
    created = _create_draft_line(client, member_token, "Gallery Published Line")
    assert created.status_code == 201, created.text
    slug = created.json["slug"]
    image_id = _post_gallery_image(client, member_token, [{"objectType": "Line", "objectId": created.json["id"]}])
    rv = client.post(f"/api/lines/{slug}/publish", token=moderator_token, json={"message": "Looks good"})
    assert rv.status_code == 200, rv.text

    item = _listed_image(client, image_id)
    assert slug in _tag_slugs(item)
    rv = client.get(f"/api/gallery?tag-object-type=Line&tag-object-slug={slug}")
    assert image_id in {item["id"] for item in rv.json["items"]}


def _create_draft_rock_explorer_feature(owner_email, title="Secret draft boulder"):
    from models.enums.rock_explorer_feature_status_enum import (
        RockExplorerFeatureStatusEnum,
    )
    from models.rock_explorer_feature import RockExplorerFeature

    feature = RockExplorerFeature()
    feature.title = title
    feature.geometry = {"type": "Point", "coordinates": [8.1, 50.2]}
    feature.status = RockExplorerFeatureStatusEnum.DRAFT
    feature.created_by_id = User.find_by_email(owner_email).id
    db.session.add(feature)
    db.session.commit()
    return feature


def _feature_tag_ids(item):
    return {tag["object"]["id"] for tag in item["tags"] if tag["objectType"] == "RockExplorerFeature"}


def test_gallery_hides_draft_rock_explorer_tags_from_other_users(client, member_token, user_token, moderator_token):
    draft = _create_draft_rock_explorer_feature(MEMBER)
    area = Area.find_by_slug("shark-attack")
    image_id = _post_gallery_image(
        client,
        member_token,
        [
            {"objectType": "RockExplorerFeature", "objectId": str(draft.id)},
            {"objectType": "Area", "objectId": str(area.id)},
        ],
    )
    area_query = "&tag-object-type=Area&tag-object-slug=shark-attack"

    # The moderator is a member too, but a draft belongs to its creator alone.
    item = _listed_image(client, image_id, moderator_token, area_query)
    assert item is not None
    assert "shark-attack" in _tag_slugs(item)
    assert _feature_tag_ids(item) == set()

    for token in (None, user_token, moderator_token):
        for query in ("", area_query):
            rv = client.get(f"/api/gallery?per_page=100{query}", token=token)
            assert rv.status_code == 200
            assert str(draft.id) not in rv.text
            assert draft.title not in rv.text

    item = _listed_image(client, image_id, member_token, area_query)
    assert _feature_tag_ids(item) == {str(draft.id)}


def test_gallery_hides_draft_rock_explorer_tags_in_published_feature_listing(client, member_token, moderator_token):
    draft = _create_draft_rock_explorer_feature(MEMBER)
    published = _create_rock_explorer_feature()
    rv = client.post(
        "/api/gallery",
        token=moderator_token,
        json={"fileId": _file_id(), "tags": [{"objectType": "RockExplorerFeature", "objectId": str(published.id)}]},
    )
    assert rv.status_code == 201, rv.text
    image_id = rv.json["id"]
    image = GalleryImage.find_by_id(image_id)
    image.created_by_id = User.find_by_email(MEMBER).id
    db.session.commit()
    both_tags = [
        {"objectType": "RockExplorerFeature", "objectId": str(published.id)},
        {"objectType": "RockExplorerFeature", "objectId": str(draft.id)},
    ]
    rv = client.put(f"/api/gallery/{image_id}", token=member_token, json=_gallery_put_payload(both_tags))
    assert rv.status_code == 200, rv.text
    assert _feature_tag_ids(rv.json) == {str(published.id), str(draft.id)}

    feature_query = f"&tag-object-type=RockExplorerFeature&tag-object-id={published.id}"
    item = _listed_image(client, image_id, moderator_token, feature_query)
    assert _feature_tag_ids(item) == {str(published.id)}
    item = _listed_image(client, image_id, member_token, feature_query)
    assert _feature_tag_ids(item) == {str(published.id), str(draft.id)}


def test_gallery_update_by_moderator_hides_and_keeps_draft_rock_explorer_tag(client, member_token, moderator_token):
    draft = _create_draft_rock_explorer_feature(MEMBER)
    area = Area.find_by_slug("shark-attack")
    area_tag = {"objectType": "Area", "objectId": str(area.id)}
    image_id = _post_gallery_image(
        client, member_token, [{"objectType": "RockExplorerFeature", "objectId": str(draft.id)}, area_tag]
    )

    # The moderator edits the image with the tags they were shown. The hidden draft tag must survive.
    rv = client.put(
        f"/api/gallery/{image_id}",
        token=moderator_token,
        json=_gallery_put_payload([area_tag], description="Edited"),
    )
    assert rv.status_code == 200, rv.text
    assert str(draft.id) not in rv.text
    assert draft.title not in rv.text
    assert "shark-attack" in _tag_slugs(rv.json)

    rv = client.get(
        f"/api/gallery?per_page=100&tag-object-type=RockExplorerFeature&tag-object-id={draft.id}", token=member_token
    )
    assert rv.status_code == 200
    assert [item["id"] for item in rv.json["items"]] == [image_id]
    assert rv.json["items"][0]["description"] == "Edited"

    # The owner can still remove the tag.
    rv = client.put(f"/api/gallery/{image_id}", token=member_token, json=_gallery_put_payload([area_tag]))
    assert rv.status_code == 200, rv.text
    assert _feature_tag_ids(rv.json) == set()
