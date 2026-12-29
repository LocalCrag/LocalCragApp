"""Scope, validation, filter and permission tests for the moderator task endpoints."""

import pytest

from error_handling.http_exceptions.bad_request import BadRequest
from extensions import db
from models.area import Area
from models.crag import Crag
from models.line import Line
from models.moderator_task import ModeratorTask
from models.region import Region
from models.sector import Sector
from models.user import User
from resources.moderator_task_resources import _resolve_target

# Every hierarchy object the sample data has, keyed by a label used in the expectations below.
TARGETS = {
    "region": ("Region", None),
    "crag-brione": ("Crag", "brione"),
    "crag-chironico": ("Crag", "chironico"),
    "sector-pampelmousse": ("Sector", "pampelmousse"),
    "sector-upper-brione": ("Sector", "upper-brione"),
    "area-shark-attack": ("Area", "shark-attack"),
    "area-another-area": ("Area", "another-area"),
    "line-the-vessel": ("Line", "the-vessel"),
    "line-super-spreader": ("Line", "super-spreader"),
}

_MODELS = {"Crag": Crag, "Sector": Sector, "Area": Area, "Line": Line}


def _object_id(object_type, slug):
    if object_type == "Region":
        return str(Region.return_it().id)
    return str(_MODELS[object_type].get_id_by_slug(slug))


def _create_task(client, token, label, title=None, assigned_to_id=None):
    object_type, slug = TARGETS[label]
    payload = {
        "title": title or label,
        "objectType": object_type,
        "objectId": _object_id(object_type, slug),
    }
    if assigned_to_id is not None:
        payload["assignedToId"] = assigned_to_id
    rv = client.post("/api/moderator-tasks", token=token, json=payload)
    assert rv.status_code == 201, rv.text
    return rv.json["id"]


def _create_all_tasks(client, token):
    return {label: _create_task(client, token, label) for label in TARGETS}


def _list_ids(client, token, query):
    rv = client.get(f"/api/moderator-tasks?{query}&page=1&per_page=100", token=token)
    assert rv.status_code == 200, rv.text
    assert rv.json["hasNext"] is False
    return {item["id"] for item in rv.json["items"]}


def _add_user(email, activated=True, moderator=True):
    user = User()
    user.email = email
    user.firstname = "Extra"
    user.lastname = "User"
    user.password = User.generate_hash("secret")
    user.activated = activated
    user.moderator = moderator
    user.member = moderator
    db.session.add(user)
    db.session.commit()
    return user


@pytest.mark.parametrize(
    "label",
    [
        "crag-brione",
        "sector-pampelmousse",
        "area-shark-attack",
    ],
)
def test_create_task_for_crag_sector_and_area(client, moderator_token, label):
    object_type, slug = TARGETS[label]
    object_id = _object_id(object_type, slug)

    rv = client.post(
        "/api/moderator-tasks",
        token=moderator_token,
        json={"title": f"  Task on {slug}  ", "objectType": object_type, "objectId": object_id},
    )

    assert rv.status_code == 201
    stored = ModeratorTask.find_by_id(rv.json["id"])
    assert stored.object_type == object_type
    assert str(stored.object_id) == object_id
    assert stored.title == f"Task on {slug}"
    assert stored.completed is False


@pytest.mark.parametrize(
    "query,expected",
    [
        (
            "scope-type=Crag&crag-slug=brione",
            {
                "crag-brione",
                "sector-pampelmousse",
                "sector-upper-brione",
                "area-shark-attack",
                "area-another-area",
                "line-the-vessel",
                "line-super-spreader",
            },
        ),
        ("scope-type=Crag&crag-slug=chironico", {"crag-chironico"}),
        (
            "scope-type=Sector&sector-slug=pampelmousse",
            {
                "sector-pampelmousse",
                "area-shark-attack",
                "area-another-area",
                "line-the-vessel",
                "line-super-spreader",
            },
        ),
        ("scope-type=Sector&sector-slug=upper-brione", {"sector-upper-brione"}),
        (
            "scope-type=Area&area-slug=shark-attack",
            {"area-shark-attack", "line-the-vessel", "line-super-spreader"},
        ),
        ("scope-type=Area&area-slug=another-area", {"area-another-area"}),
        ("scope-type=Line&line-slug=the-vessel", {"line-the-vessel"}),
        ("scope-type=Region", set(TARGETS)),
    ],
)
def test_list_tasks_covers_the_scope_and_everything_below_it(client, moderator_token, query, expected):
    task_ids = _create_all_tasks(client, moderator_token)

    listed = _list_ids(client, moderator_token, query)

    assert listed == {task_ids[label] for label in expected}


@pytest.mark.parametrize(
    "query",
    [
        "",
        "scope-type=Post",
        "scope-type=Crag",
        "scope-type=Sector",
        "scope-type=Area",
        "scope-type=Line",
        "scope-type=Line&crag-slug=brione",
    ],
)
def test_list_tasks_without_a_valid_scope_is_rejected(client, moderator_token, query):
    rv = client.get(f"/api/moderator-tasks?{query}", token=moderator_token)
    assert rv.status_code == 400


@pytest.mark.parametrize(
    "query",
    [
        "scope-type=Crag&crag-slug=nope",
        "scope-type=Sector&sector-slug=nope",
        "scope-type=Area&area-slug=nope",
        "scope-type=Line&line-slug=nope",
    ],
)
def test_list_tasks_for_an_unknown_slug_is_not_found(client, moderator_token, query):
    rv = client.get(f"/api/moderator-tasks?{query}", token=moderator_token)
    assert rv.status_code == 404


def test_list_tasks_for_region_scope_without_region_is_rejected(client, moderator_token):
    db.session.delete(Region.return_it())
    db.session.commit()

    rv = client.get("/api/moderator-tasks?scope-type=Region", token=moderator_token)

    assert rv.status_code == 400
    assert rv.json["message"] == "Region not found"


def test_create_task_with_unsupported_object_type_is_rejected(client, moderator_token):
    count_before = ModeratorTask.query.count()

    rv = client.post(
        "/api/moderator-tasks",
        token=moderator_token,
        json={"title": "Post task", "objectType": "Post", "objectId": str(Region.return_it().id)},
    )

    assert rv.status_code == 400
    assert ModeratorTask.query.count() == count_before


def test_resolve_target_rejects_unsupported_object_type():
    # The request schema already limits objectType, this guards direct callers of the helper.
    with pytest.raises(BadRequest):
        _resolve_target("Post", Region.return_it().id)


def test_create_task_for_unknown_object_is_not_found(client, moderator_token):
    rv = client.post(
        "/api/moderator-tasks",
        token=moderator_token,
        json={"title": "Ghost", "objectType": "Crag", "objectId": "8d64b102-95cd-4123-a2d1-4bb1f7c77ba0"},
    )
    assert rv.status_code == 404


@pytest.mark.parametrize(
    "activated,moderator,message",
    [
        (False, True, "Assignee must be an activated user"),
        (True, False, "Assignee must be a moderator"),
        (False, False, "Assignee must be an activated user"),
    ],
)
def test_create_task_rejects_assignee_that_is_not_an_active_moderator(
    client, moderator_token, activated, moderator, message
):
    assignee = _add_user("assignee@localcrag.invalid.org", activated=activated, moderator=moderator)
    count_before = ModeratorTask.query.count()

    rv = client.post(
        "/api/moderator-tasks",
        token=moderator_token,
        json={
            "title": "Assigned",
            "objectType": "Region",
            "objectId": str(Region.return_it().id),
            "assignedToId": str(assignee.id),
        },
    )

    assert rv.status_code == 400
    assert rv.json["message"] == message
    assert ModeratorTask.query.count() == count_before


@pytest.mark.parametrize(
    "activated,moderator,message",
    [
        (False, True, "Assignee must be an activated user"),
        (True, False, "Assignee must be a moderator"),
    ],
)
def test_update_task_rejects_assignee_that_is_not_an_active_moderator(
    client, moderator_token, activated, moderator, message
):
    task_id = _create_task(client, moderator_token, "region", title="Original")
    assignee = _add_user("assignee@localcrag.invalid.org", activated=activated, moderator=moderator)

    rv = client.put(
        f"/api/moderator-tasks/{task_id}",
        token=moderator_token,
        json={"title": "Changed", "assignedToId": str(assignee.id)},
    )

    assert rv.status_code == 400
    assert rv.json["message"] == message
    assert ModeratorTask.find_by_id(task_id).assigned_to_id is None


def test_create_task_with_unknown_assignee_is_not_found(client, moderator_token):
    rv = client.post(
        "/api/moderator-tasks",
        token=moderator_token,
        json={
            "title": "Assigned",
            "objectType": "Region",
            "objectId": str(Region.return_it().id),
            "assignedToId": "8d64b102-95cd-4123-a2d1-4bb1f7c77ba0",
        },
    )
    assert rv.status_code == 404


def test_update_task_can_clear_the_assignee(client, moderator_token):
    admin = User.find_by_email("admin@localcrag.invalid.org")
    task_id = _create_task(client, moderator_token, "region", assigned_to_id=str(admin.id))

    rv = client.put(
        f"/api/moderator-tasks/{task_id}",
        token=moderator_token,
        json={"title": "Unassigned", "assignedToId": None},
    )

    assert rv.status_code == 200
    assert rv.json["assignedTo"] is None


def test_list_filters_by_creator(client, moderator_token, admin_token):
    moderator = User.find_by_email("moderator@localcrag.invalid.org")
    admin = User.find_by_email("admin@localcrag.invalid.org")
    by_moderator = _create_task(client, moderator_token, "crag-brione")
    by_admin = _create_task(client, admin_token, "area-shark-attack")

    assert _list_ids(client, moderator_token, f"scope-type=Region&created-by-id={moderator.id}") == {by_moderator}
    assert _list_ids(client, moderator_token, f"scope-type=Region&created-by-id={admin.id}") == {by_admin}
    # The creator filter narrows the scope, it does not widen it.
    assert _list_ids(
        client, moderator_token, f"scope-type=Area&area-slug=shark-attack&created-by-id={moderator.id}"
    ) == (set())


def test_list_filters_by_finisher_and_reopen_clears_it(client, moderator_token, admin_token):
    admin = User.find_by_email("admin@localcrag.invalid.org")
    moderator = User.find_by_email("moderator@localcrag.invalid.org")
    finished_by_admin = _create_task(client, moderator_token, "crag-brione")
    finished_by_moderator = _create_task(client, moderator_token, "sector-pampelmousse")
    _create_task(client, moderator_token, "line-the-vessel")

    assert (
        client.post(f"/api/moderator-tasks/{finished_by_admin}/toggle-complete", token=admin_token).status_code == 200
    )
    assert (
        client.post(f"/api/moderator-tasks/{finished_by_moderator}/toggle-complete", token=moderator_token).status_code
        == 200
    )

    assert _list_ids(client, moderator_token, f"scope-type=Region&finished-by-id={admin.id}") == {finished_by_admin}
    assert _list_ids(client, moderator_token, f"scope-type=Region&finished-by-id={moderator.id}") == {
        finished_by_moderator
    }

    rv = client.post(f"/api/moderator-tasks/{finished_by_admin}/toggle-complete", token=moderator_token)

    assert rv.status_code == 200
    assert rv.json["completed"] is False
    assert rv.json["finishedBy"] is None
    assert rv.json["timeFinished"] is None
    stored = ModeratorTask.find_by_id(finished_by_admin)
    assert stored.finished_by_id is None
    assert stored.time_finished is None
    assert _list_ids(client, moderator_token, f"scope-type=Region&finished-by-id={admin.id}") == set()


def test_list_puts_open_tasks_before_completed_ones(client, moderator_token):
    done = _create_task(client, moderator_token, "crag-brione")
    open_task = _create_task(client, moderator_token, "crag-chironico")
    client.post(f"/api/moderator-tasks/{done}/toggle-complete", token=moderator_token)

    rv = client.get("/api/moderator-tasks?scope-type=Region&per_page=100", token=moderator_token)

    ids = [item["id"] for item in rv.json["items"]]
    assert ids.index(open_task) < ids.index(done)
    assert rv.json["items"][-1]["id"] == done


def _endpoint_calls(task_id):
    region_id = str(Region.return_it().id)
    return [
        ("get", "/api/moderator-tasks?scope-type=Region", None),
        ("get", f"/api/moderator-tasks/{task_id}", None),
        ("post", "/api/moderator-tasks", {"title": "x", "objectType": "Region", "objectId": region_id}),
        ("put", f"/api/moderator-tasks/{task_id}", {"title": "x"}),
        ("post", f"/api/moderator-tasks/{task_id}/toggle-complete", None),
        ("delete", f"/api/moderator-tasks/{task_id}", None),
    ]


@pytest.mark.parametrize("token_fixture", [None, "user_token", "member_token"])
def test_non_moderators_cannot_use_any_task_endpoint(client, moderator_token, request, token_fixture):
    task_id = _create_task(client, moderator_token, "region", title="Protected")
    token = request.getfixturevalue(token_fixture) if token_fixture else None
    count_before = ModeratorTask.query.count()

    for method, url, payload in _endpoint_calls(task_id):
        kwargs = {"token": token} if token else {}
        if payload is not None:
            kwargs["json"] = payload
        rv = getattr(client, method)(url, **kwargs)
        assert rv.status_code == 401, (method, url, rv.status_code)

    db.session.expire_all()
    stored = ModeratorTask.find_by_id(task_id)
    assert stored.title == "Protected"
    assert stored.completed is False
    assert ModeratorTask.query.count() == count_before
