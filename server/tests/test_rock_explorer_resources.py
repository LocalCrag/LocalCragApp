def _point_payload(**overrides):
    data = {
        "title": "North face prospect",
        "description": "Looks promising",
        "potential": "HIGH",
        "rockQuality": "PRIME",
        "rockType": "GRANITE",
        "gradeLineType": "BOULDER",
        "gradeScale": "FB",
        "gradeValueMin": 10,
        "gradeValueMax": 16,
        "accessIssues": ["NSG"],
        "geometry": {"type": "Point", "coordinates": [8.1, 50.2]},
        "topoLinks": [],
    }
    data.update(overrides)
    return data


def test_moderator_can_create_and_get_feature(client, moderator_token):
    rv = client.post("/api/rock-explorer/features", token=moderator_token, json=_point_payload())
    assert rv.status_code == 201
    created = rv.json
    assert created["title"] == "North face prospect"
    assert created["potential"] == "HIGH"
    assert created["rockQuality"] == "PRIME"
    assert created["rockType"] == "GRANITE"
    assert created["geometry"]["type"] == "Point"
    assert created["accessIssues"] == ["NSG"]
    assert created["id"] is not None

    rv = client.get(f"/api/rock-explorer/features/{created['id']}", token=moderator_token)
    assert rv.status_code == 200
    assert rv.json["id"] == created["id"]


def test_potential_required(client, moderator_token):
    rv = client.post(
        "/api/rock-explorer/features",
        token=moderator_token,
        json=_point_payload(potential=None),
    )
    assert rv.status_code == 400


def test_non_moderators_cannot_access_features(client, moderator_token, member_token, user_token):
    feature_id = client.post("/api/rock-explorer/features", token=moderator_token, json=_point_payload()).json["id"]

    for token in (member_token, user_token):
        assert client.get("/api/rock-explorer/features.geojson", token=token).status_code == 401
        assert client.get("/api/rock-explorer/creators?q=moderator", token=token).status_code == 401
        assert client.get("/api/rock-explorer/features?status=draft", token=token).status_code == 401
        assert client.post("/api/rock-explorer/features", token=token, json=_point_payload()).status_code == 401
        assert client.get(f"/api/rock-explorer/features/{feature_id}", token=token).status_code == 401
        rv = client.put(f"/api/rock-explorer/features/{feature_id}", token=token, json=_point_payload(title="Changed"))
        assert rv.status_code == 401
        assert client.delete(f"/api/rock-explorer/features/{feature_id}", token=token).status_code == 401
        rv = client.post(
            f"/api/rock-explorer/features/{feature_id}/clone", token=token, json={"recordingDeviceId": "device-x"}
        )
        assert rv.status_code == 401

    assert (
        client.get(f"/api/rock-explorer/features/{feature_id}", token=moderator_token).json["title"]
        == "North face prospect"
    )


def test_any_moderator_can_edit_and_delete_published_features(client, moderator_token, admin_token):
    feature_id = client.post("/api/rock-explorer/features", token=moderator_token, json=_point_payload()).json["id"]

    rv = client.put(
        f"/api/rock-explorer/features/{feature_id}", token=admin_token, json=_point_payload(title="Edited by admin")
    )
    assert rv.status_code == 200
    assert rv.json["title"] == "Edited by admin"

    assert client.delete(f"/api/rock-explorer/features/{feature_id}", token=admin_token).status_code == 204
    assert client.get(f"/api/rock-explorer/features/{feature_id}", token=moderator_token).status_code == 404


def test_anonymous_cannot_access_features(client):
    rv = client.get("/api/rock-explorer/features.geojson")
    assert rv.status_code == 401


def test_invalid_geometry_rejected(client, moderator_token):
    rv = client.post(
        "/api/rock-explorer/features",
        token=moderator_token,
        json=_point_payload(geometry={"type": "LineString", "coordinates": [[0, 0], [1, 1]]}),
    )
    assert rv.status_code == 400


def test_polygon_feature_accepted(client, moderator_token):
    polygon = {
        "type": "Polygon",
        "coordinates": [[[8.0, 50.0], [8.1, 50.0], [8.1, 50.1], [8.0, 50.1], [8.0, 50.0]]],
    }
    rv = client.post(
        "/api/rock-explorer/features",
        token=moderator_token,
        json=_point_payload(title="Poly area", geometry=polygon),
    )
    assert rv.status_code == 201
    assert rv.json["geometry"]["type"] == "Polygon"


def test_features_geojson_and_filter(client, moderator_token):
    client.post("/api/rock-explorer/features", token=moderator_token, json=_point_payload(potential="HIGH"))
    client.post(
        "/api/rock-explorer/features",
        token=moderator_token,
        json=_point_payload(title="Low pot", potential="LOW"),
    )

    geo = client.get("/api/rock-explorer/features.geojson", token=moderator_token)
    assert geo.status_code == 200
    assert geo.json["type"] == "FeatureCollection"
    assert len(geo.json["features"]) >= 2
    assert geo.json["features"][0]["geometry"]["type"] in ("Point", "Polygon")
    assert "potential" in geo.json["features"][0]["properties"]
    assert "rockQuality" in geo.json["features"][0]["properties"]
    assert "rockType" in geo.json["features"][0]["properties"]

    filtered = client.get("/api/rock-explorer/features.geojson?potential=HIGH", token=moderator_token)
    assert filtered.status_code == 200
    assert all(f["properties"]["potential"] == "HIGH" for f in filtered.json["features"])


def test_unexplored_potential_variants(client, moderator_token):
    """Three graded unexplored potentials; legacy UNEXPLORED rejected (#1242)."""
    for value in ("UNEXPLORED_HIGH", "UNEXPLORED_MEDIUM", "UNEXPLORED_LOW"):
        rv = client.post(
            "/api/rock-explorer/features",
            token=moderator_token,
            json=_point_payload(title=f"U {value}", potential=value),
        )
        assert rv.status_code == 201, value
        assert rv.json["potential"] == value

    filtered = client.get(
        "/api/rock-explorer/features.geojson?potential=UNEXPLORED_MEDIUM",
        token=moderator_token,
    )
    assert filtered.status_code == 200
    assert len(filtered.json["features"]) >= 1
    assert all(f["properties"]["potential"] == "UNEXPLORED_MEDIUM" for f in filtered.json["features"])

    legacy = client.post(
        "/api/rock-explorer/features",
        token=moderator_token,
        json=_point_payload(title="Legacy", potential="UNEXPLORED"),
    )
    assert legacy.status_code == 400


def test_moderator_can_update_and_delete_feature(client, moderator_token):
    created = client.post("/api/rock-explorer/features", token=moderator_token, json=_point_payload()).json
    feature_id = created["id"]

    updated = client.put(
        f"/api/rock-explorer/features/{feature_id}",
        token=moderator_token,
        json=_point_payload(title="Updated title", potential="MEDIUM"),
    )
    assert updated.status_code == 200
    assert updated.json["title"] == "Updated title"
    assert updated.json["potential"] == "MEDIUM"

    deleted = client.delete(f"/api/rock-explorer/features/{feature_id}", token=moderator_token)
    assert deleted.status_code == 204

    missing = client.get(f"/api/rock-explorer/features/{feature_id}", token=moderator_token)
    assert missing.status_code == 404


def test_feature_topo_links_multi_and_dump(client, moderator_token):
    from models.crag import Crag
    from models.enums.publication_status_enum import PublicationStatusEnum
    from models.line import Line

    line = Line.query.filter(Line.publication_status == PublicationStatusEnum.PUBLISHED).first()
    crag = Crag.query.first()
    assert line is not None
    assert crag is not None

    created = client.post(
        "/api/rock-explorer/features",
        token=moderator_token,
        json=_point_payload(
            topoLinks=[
                {"objectType": "Line", "objectId": str(line.id)},
                {"objectType": "Crag", "objectId": str(crag.id)},
            ],
        ),
    )
    assert created.status_code == 201
    body = created.json
    assert len(body["topoLinks"]) == 2
    types = {link["objectType"] for link in body["topoLinks"]}
    assert types == {"Line", "Crag"}
    names = {link["object"]["name"] for link in body["topoLinks"]}
    assert line.name in names
    assert crag.name in names

    cleared = client.put(
        f"/api/rock-explorer/features/{body['id']}",
        token=moderator_token,
        json=_point_payload(
            title=body["title"],
            topoLinks=[],
            geometry=body["geometry"],
        ),
    )
    assert cleared.status_code == 200
    assert cleared.json["topoLinks"] == []


def test_feature_parking_and_paths_roundtrip(client, moderator_token):
    parking = [
        {
            "id": "park-1",
            "lat": 50.1,
            "lng": 8.2,
            "title": "Lot A",
            "description": "Near the trail",
        }
    ]
    paths = [
        {
            "id": "path-1",
            "title": "Approach",
            "description": "Follow the ridge",
            "geometry": {
                "type": "LineString",
                "coordinates": [[8.2, 50.1], [8.21, 50.11], [8.22, 50.12]],
            },
        }
    ]
    created = client.post(
        "/api/rock-explorer/features",
        token=moderator_token,
        json=_point_payload(parkingSites=parking, paths=paths),
    )
    assert created.status_code == 201
    body = created.json
    assert body["parkingSites"] == parking
    assert body["paths"][0]["id"] == "path-1"
    assert body["paths"][0]["geometry"]["type"] == "LineString"
    assert len(body["paths"][0]["geometry"]["coordinates"]) == 3

    fetched = client.get(f"/api/rock-explorer/features/{body['id']}", token=moderator_token)
    assert fetched.status_code == 200
    assert fetched.json["parkingSites"][0]["title"] == "Lot A"
    assert fetched.json["paths"][0]["title"] == "Approach"


def test_feature_invalid_path_geometry_rejected(client, moderator_token):
    rv = client.post(
        "/api/rock-explorer/features",
        token=moderator_token,
        json=_point_payload(
            paths=[
                {
                    "id": "path-bad",
                    "title": "Nope",
                    "description": None,
                    "geometry": {"type": "LineString", "coordinates": [[8.0, 50.0]]},
                }
            ]
        ),
    )
    assert rv.status_code == 400


def test_feature_invalid_parking_coords_rejected(client, moderator_token):
    rv = client.post(
        "/api/rock-explorer/features",
        token=moderator_token,
        json=_point_payload(
            parkingSites=[
                {
                    "id": "park-bad",
                    "lat": 120,
                    "lng": 8.0,
                    "title": None,
                    "description": None,
                }
            ]
        ),
    )
    assert rv.status_code == 400


def test_features_geojson_filter_by_created_by_id(client, moderator_token, admin_token):
    from models.user import User

    moderator = User.find_by_email("moderator@localcrag.invalid.org")

    moderator_feature = client.post(
        "/api/rock-explorer/features",
        token=moderator_token,
        json=_point_payload(title="Moderator feature"),
    ).json
    admin_feature = client.post(
        "/api/rock-explorer/features",
        token=admin_token,
        json=_point_payload(title="Admin feature"),
    ).json

    filtered = client.get(
        f"/api/rock-explorer/features.geojson?createdById={moderator.id}",
        token=moderator_token,
    )
    assert filtered.status_code == 200
    ids = {f["properties"]["id"] for f in filtered.json["features"]}
    assert moderator_feature["id"] in ids
    assert admin_feature["id"] not in ids

    invalid = client.get(
        "/api/rock-explorer/features.geojson?createdById=not-a-uuid",
        token=moderator_token,
    )
    assert invalid.status_code == 400


def test_search_rock_explorer_feature_creators(client, moderator_token, admin_token):
    from models.user import User

    moderator = User.find_by_email("moderator@localcrag.invalid.org")
    admin = User.find_by_email("admin@localcrag.invalid.org")

    client.post(
        "/api/rock-explorer/features",
        token=moderator_token,
        json=_point_payload(title="Creator search target"),
    )

    empty = client.get("/api/rock-explorer/creators?q=", token=moderator_token)
    assert empty.status_code == 200
    assert empty.json == []

    results = client.get("/api/rock-explorer/creators?q=moderator", token=moderator_token)
    assert results.status_code == 200
    ids = {row["id"] for row in results.json}
    assert str(moderator.id) in ids

    user_only = client.get("/api/rock-explorer/creators?q=user", token=moderator_token)
    assert user_only.status_code == 200
    assert all(row["firstname"] != "user" for row in user_only.json)

    client.post(
        "/api/rock-explorer/features",
        token=admin_token,
        json=_point_payload(title="Draft only", status="draft"),
    )
    admin_search = client.get("/api/rock-explorer/creators?q=admin", token=moderator_token)
    assert admin_search.status_code == 200
    assert all(row["id"] != str(admin.id) for row in admin_search.json)
