import uuid

from extensions import db
from models.area import Area
from models.crag import Crag
from models.enums.history_item_type_enum import HistoryItemTypeEnum
from models.history_item import HistoryItem
from models.line import Line
from models.sector import Sector
from models.user import User
from util.propagating_boolean_attrs import update_crag_propagating_boolean_attr


def test_successful_add_and_delete_history(client, moderator_token):
    history_items_before: list[HistoryItem] = HistoryItem.query.all()
    area_data = {
        "name": "Fiona",
        "description": "Great area",
        "shortDescription": "Great area short",
        "mapMarkers": [],
        "portraitImage": None,
        "secret": False,
        "condicasterCragId": None,
        "closureSchedules": [],
    }
    rv = client.post("/api/sectors/pampelmousse/areas", token=moderator_token, json=area_data)
    assert rv.status_code == 201
    rv = client.get("/api/history?page=1&per_page=1000", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == len(history_items_before) + 1

    rv = client.delete("/api/areas/fiona", token=moderator_token)
    assert rv.status_code == 204
    rv = client.get("/api/history?page=1&per_page=1000", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == len(history_items_before)


def test_successful_change_value_history(client, moderator_token):
    line_data = {
        "name": "Es",
        "description": "Super Boulder",
        "videos": [{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "title": "Video"}],
        "authorGradeValue": 19,
        "gradeScale": "FB",
        "type": "BOULDER",
        "authorRating": 5,
        "faYear": 2016,
        "faDate": None,
        "faName": "Dave Graham",
        "startingPosition": "STAND",
        "eliminate": True,
        "traverse": True,
        "highball": True,
        "lowball": True,
        "noTopout": True,
        "badDropzone": True,
        "childFriendly": True,
        "roof": True,
        "slab": True,
        "vertical": True,
        "overhang": True,
        "athletic": True,
        "morpho": True,
        "variant": False,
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

    rv = client.put("/api/lines/the-vessel", token=moderator_token, json=line_data)
    assert rv.status_code == 200
    rv = client.get("/api/history?page=1&per_page=1000", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    line_item = res["items"][0]
    assert line_item["oldValue"] != line_item["newValue"]
    assert line_item["objectType"] == "Line"
    assert line_item["object"]["name"] == "Es"
    assert line_item["object"]["slug"] == "es"
    assert line_item["object"]["area"]["name"] == "Shark Attack"
    assert line_item["object"]["area"]["slug"] == "shark-attack"
    assert line_item["object"]["area"]["sector"]["name"] == "Pampelmousse"
    assert line_item["object"]["area"]["sector"]["slug"] == "pampelmousse"
    assert line_item["object"]["area"]["sector"]["crag"]["name"] == "Brione"
    assert line_item["object"]["area"]["sector"]["crag"]["slug"] == "brione"


def test_history_respects_secret_flag(client, moderator_token):
    area_data = {
        "name": "Fiona",
        "description": "Great area",
        "shortDescription": "Great area short",
        "mapMarkers": [],
        "portraitImage": None,
        "secret": True,
        "condicasterCragId": None,
        "closureSchedules": [],
    }
    rv = client.post("/api/sectors/pampelmousse/areas", token=moderator_token, json=area_data)
    assert rv.status_code == 201
    rv = client.get("/api/history?page=1&per_page=1000", token=moderator_token)
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 1
    rv = client.get("/api/history?page=1&per_page=1000")
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 0


def _create_history_items_for_all_object_types():
    """
    Creates one history item for a public and one for a secret line, area, sector and crag.
    Returns the ids of the public objects and the ids of the secret objects.
    """
    actor = User.find_by_email("moderator@localcrag.invalid.org")
    public_objects = [
        Line.find_by_slug("the-vessel"),
        Area.find_by_slug("shark-attack"),
        Sector.find_by_slug("pampelmousse"),
        Crag.find_by_slug("brione"),
    ]
    secret_objects = [
        Line.find_by_slug("super-spreader"),
        Area.find_by_slug("another-area"),
        Sector.find_by_slug("upper-brione"),
        Crag.find_by_slug("chironico"),
    ]
    for secret_object in secret_objects:
        secret_object.secret = True
        db.session.add(secret_object)
    db.session.commit()
    for target_object in public_objects + secret_objects:
        HistoryItem.create_history_item(HistoryItemTypeEnum.CREATED, target_object, actor)
    return {str(o.id) for o in public_objects}, {str(o.id) for o in secret_objects}


def _get_history_objects(client, token=None):
    rv = client.get("/api/history?page=1&per_page=1000", token=token)
    assert rv.status_code == 200
    # No item may come without its object, that would mean the filter let a dangling or hidden entry through
    assert all(item["object"] is not None for item in rv.json["items"])
    return sorted((item["objectType"], item["object"]["id"]) for item in rv.json["items"])


def test_history_shows_public_objects_of_all_types_to_anonymous(client):
    public_ids, secret_ids = _create_history_items_for_all_object_types()

    history_objects = _get_history_objects(client)

    assert [object_type for object_type, _ in history_objects] == ["Area", "Crag", "Line", "Sector"]
    assert {object_id for _, object_id in history_objects} == public_ids
    assert not {object_id for _, object_id in history_objects} & secret_ids


def test_history_shows_public_objects_of_all_types_to_user(client, user_token):
    public_ids, secret_ids = _create_history_items_for_all_object_types()

    history_objects = _get_history_objects(client, user_token)

    assert [object_type for object_type, _ in history_objects] == ["Area", "Crag", "Line", "Sector"]
    assert {object_id for _, object_id in history_objects} == public_ids
    assert not {object_id for _, object_id in history_objects} & secret_ids


def test_history_shows_public_and_secret_objects_of_all_types_to_member(client, member_token):
    public_ids, secret_ids = _create_history_items_for_all_object_types()

    history_objects = _get_history_objects(client, member_token)

    assert [object_type for object_type, _ in history_objects] == [
        "Area",
        "Area",
        "Crag",
        "Crag",
        "Line",
        "Line",
        "Sector",
        "Sector",
    ]
    assert {object_id for _, object_id in history_objects} == public_ids | secret_ids


def test_history_hides_objects_below_a_secret_crag(client, user_token, member_token):
    actor = User.find_by_email("moderator@localcrag.invalid.org")
    crag = Crag.find_by_slug("brione")
    targets = [
        Line.find_by_slug("the-vessel"),
        Area.find_by_slug("shark-attack"),
        Sector.find_by_slug("pampelmousse"),
        crag,
    ]
    for target_object in targets:
        HistoryItem.create_history_item(HistoryItemTypeEnum.CREATED, target_object, actor)
    assert len(_get_history_objects(client)) == 4

    # Making the crag secret propagates the flag to its sectors, areas and lines
    update_crag_propagating_boolean_attr(crag, True, "secret")
    db.session.commit()

    assert _get_history_objects(client) == []
    assert _get_history_objects(client, user_token) == []
    assert len(_get_history_objects(client, member_token)) == 4


def test_history_hides_items_without_object_from_users_without_secret_access(client):
    actor = User.find_by_email("moderator@localcrag.invalid.org")
    for object_type in ["Line", "Area", "Sector", "Crag"]:
        history_item = HistoryItem()
        history_item.created_by = actor
        history_item.type = HistoryItemTypeEnum.CREATED
        history_item.object_type = object_type
        history_item.object_id = uuid.uuid4()
        db.session.add(history_item)
    db.session.commit()

    assert _get_history_objects(client) == []
