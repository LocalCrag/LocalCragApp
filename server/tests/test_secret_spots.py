from extensions import db
from models.area import Area
from models.crag import Crag
from models.enums.map_marker_type_enum import MapMarkerType
from models.file import File
from models.line import Line
from models.line_path import LinePath
from models.sector import Sector
from models.topo_image import TopoImage
from tests.test_line_resources import _boulder_line_payload
from util.propagating_boolean_attrs import update_crag_propagating_boolean_attr


def test_create_secret_line_in_public_area(client, moderator_token):
    line_data = {
        "name": "Secret Kingline",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 19,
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

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["secret"] is True

    # Test, that area, sector and crag are still public

    rv = client.get("/api/areas/shark-attack")
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is False

    rv = client.get("/api/sectors/pampelmousse")
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is False

    rv = client.get("/api/crags/brione")
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is False


def test_change_crag_to_secret_then_create_public_line_in_it(client, moderator_token, any_file):
    crag_data = {
        "name": "brione",
        "description": "Fodere et scandere. 2",
        "shortDescription": "Fodere et scandere 3.",
        "rules": "Parking only on Saturday and Sunday 2.",
        "rulesTitle": None,
        "portraitImage": str(any_file.id),
        "mapMarkers": [
            {
                "lat": 12.13,
                "lng": 42.42,
                "type": MapMarkerType.CRAG.value,
                "description": None,
                "name": None,
            }
        ],
        "secret": True,
        "condicasterCragId": None,
        "closureSchedules": [],
    }

    rv = client.put("/api/crags/brione", token=moderator_token, json=crag_data)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is True

    # Test, that sectors, areas and lines are now also secret

    rv = client.get("/api/sectors/pampelmousse", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is True

    rv = client.get("/api/sectors/upper-brione", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is True

    rv = client.get("/api/areas/shark-attack", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is True

    rv = client.get("/api/lines/the-vessel", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is True

    # Create public line, check that parents are now public but siblings still secret

    line_data = {
        "name": "Secret Kingline",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 19,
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
        "secret": False,
        "closureSchedules": [],
    }

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["secret"] is False

    rv = client.get("/api/areas/shark-attack", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is False

    rv = client.get("/api/sectors/pampelmousse", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is False

    rv = client.get("/api/crags/brione", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is False

    rv = client.get("/api/crags/chironico", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is False  # Was public all the time!

    rv = client.get("/api/sectors/upper-brione", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is True

    rv = client.get("/api/areas/another-area", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is True

    rv = client.get("/api/lines/the-vessel", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is True


def test_users_that_are_not_logged_in_or_not_at_least_members_cannot_view_secret_items(
    client, moderator_token, member_token, user_token, any_file
):
    crag_data = {
        "name": "brione",
        "description": "Fodere et scandere. 2",
        "shortDescription": "Fodere et scandere 3.",
        "rules": "Parking only on Saturday and Sunday 2.",
        "rulesTitle": None,
        "portraitImage": str(any_file.id),
        "mapMarkers": [
            {
                "lat": 12.13,
                "lng": 42.42,
                "type": MapMarkerType.CRAG.value,
                "description": None,
                "name": None,
            }
        ],
        "secret": True,
        "condicasterCragId": None,
        "closureSchedules": [],
    }

    rv = client.put("/api/crags/brione", token=moderator_token, json=crag_data)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is True

    rv = client.get("/api/crags/brione", json=crag_data)
    assert rv.status_code == 404

    rv = client.get("/api/lines/the-vessel", json=crag_data)
    assert rv.status_code == 404

    # Logged in but not member
    rv = client.get("/api/crags/brione", token=user_token, json=crag_data)
    assert rv.status_code == 404

    # Logged in member
    rv = client.get("/api/crags/brione", token=member_token, json=crag_data)
    assert rv.status_code == 200


# Test that creating a secret line in a secret area doesn't change the secret state of it's parents
def test_secret_property_doesnt_change(client, moderator_token, any_file):
    # First make crag secret...
    crag_data = {
        "name": "Glees 2",
        "description": "Fodere et scandere. 2",
        "shortDescription": "Fodere et scandere 3.",
        "rules": "Parking only on Saturday and Sunday 2.",
        "rulesTitle": None,
        "portraitImage": str(any_file.id),
        "mapMarkers": [
            {
                "lat": 12.13,
                "lng": 42.42,
                "type": MapMarkerType.CRAG.value,
                "description": None,
                "name": None,
            }
        ],
        "secret": True,
        "condicasterCragId": None,
        "closureSchedules": [],
    }

    rv = client.put("/api/crags/brione", token=moderator_token, json=crag_data)
    assert rv.status_code == 200

    # Add a secret line
    line_data = {
        "name": "Secret Kingline",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 19,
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

    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["secret"] is True

    # Test, that area, sector and crag are still secret

    rv = client.get("/api/areas/shark-attack", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is True

    rv = client.get("/api/sectors/pampelmousse", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is True

    rv = client.get("/api/crags/glees-2", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is True


def test_gallery_secret(client, moderator_token, member_token):
    # First create a secret line
    line_data = {
        "name": "Secret Kingline",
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
    rv = client.post("/api/areas/shark-attack/lines", token=moderator_token, json=line_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["secret"] is True
    line_id = res["id"]
    line_slug = res["slug"]

    # Create an image for the secret line
    image_id = File.query.filter_by(original_filename="Love it or leave it.JPG").first().id
    post_data = {"fileId": image_id, "tags": [{"objectType": "Line", "objectId": line_id}]}
    rv = client.post("/api/gallery", token=member_token, json=post_data)
    assert rv.status_code == 201

    # Check, that the image is now shown in the line's gallery for logged in members
    rv = client.get(f"/api/gallery?page=1&tag-object-type=Line&tag-object-slug={line_slug}", token=member_token)
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 1

    # But not for anonymous users, who get the answer of a line that does not exist
    rv = client.get(f"/api/gallery?page=1&tag-object-type=Line&tag-object-slug={line_slug}")
    assert rv.status_code == 404

    # Set the line public
    line_data["secret"] = False
    rv = client.put("/api/lines/" + line_slug, token=moderator_token, json=line_data)
    assert rv.status_code == 200
    res = rv.json
    assert res["secret"] is False

    # Anonymous users can now see the image
    rv = client.get(f"/api/gallery?page=1&tag-object-type=Line&tag-object-slug={line_slug}")
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 1


def test_move_line_into_secret_area_forces_line_secret(client, moderator_token):
    # pick a public line + a target secret area by setting an existing area to secret
    line = Line.find_by_slug("the-vessel")
    assert line.secret is False

    target_area = Area.query.filter(Area.id != line.area_id).first()
    assert target_area is not None
    assert target_area.secret is False

    # Make target area secret directly in DB (we only want to test the move endpoint here)
    target_area.secret = True
    db.session.add(target_area)
    db.session.commit()

    rv = client.put(
        f"/api/lines/{line.slug}/move",
        token=moderator_token,
        json={"areaId": str(target_area.id)},
    )
    assert rv.status_code == 200

    moved = Line.find_by_slug(line.slug)
    assert moved.area_id == target_area.id
    assert moved.secret is True


def test_move_area_into_secret_sector_forces_area_secret(client, moderator_token):
    area = Area.find_by_slug("shark-attack")
    assert area.secret is False
    target_sector = Sector.query.filter(Sector.id != area.sector_id).first()
    assert target_sector is not None
    assert target_sector.secret is False

    # Make target sector secret directly in DB
    target_sector.secret = True
    db.session.add(target_sector)
    db.session.commit()

    rv = client.put(
        f"/api/areas/{area.slug}/move",
        token=moderator_token,
        json={"sectorId": str(target_sector.id)},
    )
    assert rv.status_code == 200

    moved = Area.find_by_slug(area.slug)
    assert moved.sector_id == target_sector.id
    assert moved.secret is True


def test_move_sector_into_secret_crag_forces_sector_secret(client, moderator_token):
    sector = Sector.find_by_slug("pampelmousse")
    assert sector.secret is False
    target_crag = Crag.query.filter(Crag.id != sector.crag_id).first()
    assert target_crag is not None
    assert target_crag.secret is False

    # Make target crag secret directly in DB
    target_crag.secret = True
    db.session.add(target_crag)
    db.session.commit()

    rv = client.put(
        f"/api/sectors/{sector.slug}/move",
        token=moderator_token,
        json={"cragId": str(target_crag.id)},
    )
    assert rv.status_code == 200

    moved = Sector.find_by_slug(sector.slug)
    assert moved.crag_id == target_crag.id
    assert moved.secret is True


def test_move_topo_image_into_secret_area_forces_connected_lines_secret(client, moderator_token):
    """Moving a topo image also moves connected lines; secret rule must be applied to those moved lines."""
    source_area = Area.find_by_slug("shark-attack")
    assert source_area.secret is False
    topo_image = TopoImage.query.filter_by(area_id=source_area.id).first()
    assert topo_image is not None

    # Pick a line in the same area and ensure it is connected to the topo image via a line path
    line = Line.query.filter_by(area_id=source_area.id).first()
    assert line is not None
    assert line.secret is False

    # Ensure a target area different from source and set it to secret
    target_area = Area.query.filter(Area.id != source_area.id).first()
    assert target_area is not None
    assert target_area.secret is False
    # Make target area secret directly in DB
    target_area.secret = True
    db.session.add(target_area)
    db.session.commit()

    # Create DB line path connection if missing
    if LinePath.query.filter_by(line_id=line.id, topo_image_id=topo_image.id).count() == 0:
        # delete any existing for the line to avoid PK collisions in weird fixture cases
        LinePath.query.filter_by(line_id=line.id).delete(synchronize_session=False)
        db.session.add(
            LinePath(
                line_id=line.id,
                topo_image_id=topo_image.id,
                created_by_id=topo_image.created_by_id,
                order_index=0,
                order_index_for_line=0,
                path=[1.0, 1.0, 2.0, 2.0],
            )
        )
        db.session.commit()

    rv = client.put(
        f"/api/topo-images/{topo_image.id}/move",
        token=moderator_token,
        json={"areaId": str(target_area.id)},
    )
    assert rv.status_code == 200

    moved_line = Line.find_by_slug(line.slug)
    assert moved_line.area_id == target_area.id
    assert moved_line.secret is True


def test_secret_slugs_answer_like_missing_ones(client, user_token, member_token):
    line = Line.find_by_slug("the-vessel")
    area = line.area
    sector = area.sector
    crag = sector.crag
    update_crag_propagating_boolean_attr(crag, True, "secret")
    db.session.commit()

    urls = {
        "crags": crag.slug,
        "sectors": sector.slug,
        "areas": area.slug,
        "lines": line.slug,
    }
    for resource, slug in urls.items():
        missing = client.get(f"/api/{resource}/does-not-exist")
        assert missing.status_code == 404
        for token in (None, user_token):
            secret = client.get(f"/api/{resource}/{slug}", token=token)
            assert secret.status_code == missing.status_code
            assert secret.json == missing.json

        assert client.get(f"/api/{resource}/{slug}", token=member_token).status_code == 200


def test_secret_parent_slugs_answer_like_missing_ones(client, user_token, member_token):
    line = Line.find_by_slug("the-vessel")
    area = line.area
    sector = area.sector
    crag = sector.crag
    update_crag_propagating_boolean_attr(crag, True, "secret")
    db.session.commit()

    # Listings, grades and gallery filters below a slug. "{}" is the place of the slug.
    read_urls = {
        "/api/crags/{}/sectors": crag.slug,
        "/api/crags/{}/grades": crag.slug,
        "/api/sectors/{}/areas": sector.slug,
        "/api/sectors/{}/grades": sector.slug,
        "/api/areas/{}/grades": area.slug,
        "/api/areas/{}/topo-images": area.slug,
        "/api/gallery?tag-object-type=Crag&tag-object-slug={}": crag.slug,
        "/api/gallery?tag-object-type=Sector&tag-object-slug={}": sector.slug,
        "/api/gallery?tag-object-type=Area&tag-object-slug={}": area.slug,
        "/api/gallery?tag-object-type=Line&tag-object-slug={}": line.slug,
    }
    for url, slug in read_urls.items():
        missing = client.get(url.format("does-not-exist"))
        assert missing.status_code == 404, url
        for token in (None, user_token):
            secret = client.get(url.format(slug), token=token)
            assert secret.status_code == missing.status_code, url
            assert secret.json == missing.json, url

        assert client.get(url.format(slug), token=member_token).status_code == 200, url


def test_line_writes_answer_for_secret_slugs_like_for_missing_ones(client, user_token):
    line = Line.find_by_slug("the-vessel")
    area = line.area
    update_crag_propagating_boolean_attr(area.sector.crag, True, "secret")
    db.session.commit()
    line_id = line.id

    line_payload = _boulder_line_payload("Oracle", 10)
    requests = [
        ("delete", "/api/lines/{}", line.slug, None),
        ("put", "/api/lines/{}", line.slug, line_payload),
        ("put", "/api/lines/{}", line.slug, {}),
        ("post", "/api/lines/{}/videos", line.slug, {}),
        ("post", "/api/areas/{}/lines", area.slug, line_payload),
        ("post", "/api/areas/{}/lines", area.slug, {}),
        ("post", "/api/areas/{}/topo-images", area.slug, {}),
    ]
    for method, url, slug, payload in requests:
        for token in (None, user_token):
            missing = getattr(client, method)(url.format("does-not-exist"), token=token, json=payload)
            secret = getattr(client, method)(url.format(slug), token=token, json=payload)
            assert secret.status_code == missing.status_code, (method, url, payload)
            assert secret.json == missing.json, (method, url, payload)

    assert client.delete("/api/lines/does-not-exist", token=user_token).status_code == 404
    assert client.post("/api/areas/does-not-exist/lines", token=user_token, json=line_payload).status_code == 404
    assert db.session.get(Line, line_id) is not None
