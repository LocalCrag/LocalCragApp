from extensions import db
from models.crag import Crag
from models.enums.publication_status_enum import PublicationStatusEnum
from models.enums.todo_priority_enum import TodoPriorityEnum
from models.line import Line
from models.user import User
from tests.test_suggestions import _create_draft_line
from util.propagating_boolean_attrs import update_crag_propagating_boolean_attr


def test_successful_add_todo(client, user_token):
    line_id = Line.get_id_by_slug("the-vessel")
    todo_data = {
        "line": str(line_id),
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["line"]["id"] == str(line_id)
    assert res["priority"] == TodoPriorityEnum.MEDIUM.value
    assert res["sector"]["name"] == "Pampelmousse"
    assert res["area"]["name"] == "Shark Attack"
    assert res["crag"]["name"] == "Brione"


def test_successful_add_todo_with_priority(client, user_token):
    line_id = Line.get_id_by_slug("the-vessel")
    todo_data = {
        "line": str(line_id),
        "priority": TodoPriorityEnum.HIGH.value,
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["line"]["id"] == str(line_id)
    assert res["priority"] == TodoPriorityEnum.HIGH.value


def test_add_todo_rejects_invalid_priority(client, user_token):
    line_id = Line.get_id_by_slug("the-vessel")
    todo_data = {
        "line": str(line_id),
        "priority": "URGENT",
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 400


def test_try_adding_todo_twice(client, user_token):
    line_id = Line.get_id_by_slug("the-vessel")
    todo_data = {
        "line": str(line_id),
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 201

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 400
    res = rv.json
    assert res["message"] == "Cannot add a line as todo twice."


def test_try_adding_a_climbed_line_as_todo(client, admin_token):
    line_id = Line.get_id_by_slug("super-spreader")
    todo_data = {
        "line": line_id,
    }

    rv = client.post("/api/todos", token=admin_token, json=todo_data)
    assert rv.status_code == 400
    res = rv.json
    assert res["message"] == "Cannot add a line as todo if already climbed."


def test_successful_get_todos(client, user_token):
    line_id = Line.get_id_by_slug("the-vessel")

    # Add a to-do first
    todo_data = {
        "line": str(line_id),
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 201

    # Then get the list
    rv = client.get(
        "/api/todos?page=1&min_grade=0&max_grade=28&order_by=grade_value&order_direction=desc&per_page=10",
        token=user_token,
    )
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 1
    assert res["items"][0]["line"]["id"] == str(line_id)
    assert res["items"][0]["priority"] == TodoPriorityEnum.MEDIUM.value
    assert res["items"][0]["sector"]["name"] == "Pampelmousse"
    assert res["items"][0]["area"]["name"] == "Shark Attack"
    assert res["items"][0]["crag"]["name"] == "Brione"

    # Test the grade filter: set min grade to 21, should return no to-do (The Vessel is 7C / grade 20)
    rv = client.get(
        "/api/todos?page=1&min_grade=21&max_grade=28&order_by=grade_value&order_direction=desc&per_page=10",
        token=user_token,
    )
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 0

    # Test the crag filter, set crag to chironico, should return no to-do
    chironico_id = Crag.get_id_by_slug("chironico")
    rv = client.get(
        "/api/todos?page=1&min_grade=0&max_grade=28&order_by=grade_value"
        f"&order_direction=desc&per_page=10&crag_id={chironico_id}",
        token=user_token,
    )
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 0

    # Now set it to brione, should return one to-do
    brione_id = Crag.get_id_by_slug("brione")
    rv = client.get(
        "/api/todos?page=1&min_grade=0&max_grade=28&order_by=grade_value"
        f"&order_direction=desc&per_page=10&crag_id={brione_id}",
        token=user_token,
    )
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 1


def test_successful_update_todo_priority(client, user_token):
    line_id = Line.get_id_by_slug("the-vessel")

    # Add a to-do first
    todo_data = {
        "line": str(line_id),
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 201
    todo_id = rv.json["id"]

    # Then update the priority
    update_data = {
        "priority": TodoPriorityEnum.HIGH.value,
    }

    rv = client.put(f"/api/todos/{todo_id}/update-priority", token=user_token, json=update_data)
    assert rv.status_code == 200
    res = rv.json
    assert res["priority"] == TodoPriorityEnum.HIGH.value


def test_successful_delete_todo(client, user_token):
    line_id = Line.get_id_by_slug("the-vessel")

    # Add a to-do first
    todo_data = {
        "line": str(line_id),
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 201
    todo_id = rv.json["id"]

    # Then delete it
    rv = client.delete(f"/api/todos/{todo_id}", token=user_token)
    assert rv.status_code == 204

    # Then try to get it, should return 404
    rv = client.get(
        "/api/todos?page=1&min_grade=0&max_grade=28&order_by=grade_value&order_direction=desc&per_page=10",
        token=user_token,
    )
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 0


def test_try_getting_todos_of_another_user(client, user_token, member_token):
    line_id = Line.get_id_by_slug("the-vessel")

    # Add a to-do first
    todo_data = {
        "line": str(line_id),
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 201

    # List of todos should be empty
    rv = client.get(
        "/api/todos?page=1&min_grade=0&max_grade=28&order_by=grade_value&order_direction=desc&per_page=10",
        token=member_token,
    )
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 0


def test_try_deleting_todos_of_another_user(client, user_token, member_token):
    line_id = Line.get_id_by_slug("the-vessel")

    # Add a to-do first
    todo_data = {
        "line": str(line_id),
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 201
    todo_id = rv.json["id"]

    # Try to delete the to-do
    rv = client.delete(f"/api/todos/{todo_id}", token=member_token)
    assert rv.status_code == 400


def test_try_updating_todo_priority_of_another_user(client, user_token, member_token):
    line_id = Line.get_id_by_slug("the-vessel")

    # Add a to-do first
    todo_data = {
        "line": str(line_id),
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 201
    todo_id = rv.json["id"]

    # Try to update the priority
    update_data = {
        "priority": TodoPriorityEnum.HIGH.value,
    }
    rv = client.put(f"/api/todos/{todo_id}/update-priority", token=member_token, json=update_data)
    assert rv.status_code == 400


def test_try_adding_todo_with_invalid_line_id(client, user_token):
    todo_data = {
        "line": "9d64b102-95cd-4123-a2d1-4bb1f7c77ba1",
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 404
    res = rv.json
    assert res["message"] == "ENTITY_NOT_FOUND"


def test_try_updating_priority_with_invalid_priority(client, user_token):
    line_id = Line.get_id_by_slug("the-vessel")

    # Add a to-do first
    todo_data = {
        "line": str(line_id),
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 201
    todo_id = rv.json["id"]

    # Then update the priority
    update_data = {
        "priority": "INVALID_PRIORITY",
    }

    rv = client.put(f"/api/todos/{todo_id}/update-priority", token=user_token, json=update_data)
    assert rv.status_code == 400


def test_get_is_todo(client, user_token, member_token):
    line_id = Line.get_id_by_slug("the-vessel")
    line2_id = Line.get_id_by_slug("super-spreader")

    # Add a to-do first
    todo_data = {
        "line": str(line_id),
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 201

    # Then get the is_todo for the calling user
    rv = client.get(f"/api/is-todo?line_ids={line_id}", token=user_token)
    assert rv.status_code == 200
    res = rv.json
    assert res[0] == str(line_id)

    # Test for different line id
    rv = client.get(f"/api/is-todo?line_ids={line2_id}", token=user_token)
    assert rv.status_code == 200
    res = rv.json
    assert len(res) == 0

    # Another user only sees their own list
    rv = client.get(f"/api/is-todo?line_ids={line_id}", token=member_token)
    assert rv.status_code == 200
    res = rv.json
    assert len(res) == 0


def test_creating_an_ascent_for_a_line_that_is_todo_removed_the_todo(client, user_token):
    line_id = Line.get_id_by_slug("the-vessel")

    # Add a to-do first
    todo_data = {
        "line": str(line_id),
    }

    rv = client.post("/api/todos", token=user_token, json=todo_data)
    assert rv.status_code == 201

    # Then create an ascent
    ascent_data = {
        "flash": True,
        "fa": False,
        "soft": True,
        "hard": False,
        "withKneepad": True,
        "rating": 2,
        "comment": "Hahahahaha",
        "year": None,
        "gradeValue": 11,
        "line": str(line_id),
        "date": "2024-04-13",
    }

    rv = client.post("/api/ascents", token=user_token, json=ascent_data)
    assert rv.status_code == 201

    # Then get the list of todos, should be empty
    rv = client.get(
        "/api/todos?page=1&min_grade=0&max_grade=28&order_by=grade_value&order_direction=desc&per_page=10",
        token=user_token,
    )
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 0


def test_public_todo_list_is_readable_by_others(client, user_token, member_token):
    line_id = Line.get_id_by_slug("the-vessel")
    rv = client.post("/api/todos", token=user_token, json={"line": str(line_id)})
    assert rv.status_code == 201

    user = User.find_by_email("user@localcrag.invalid.org")
    assert user.account_settings.todo_list_private is False

    for token in (member_token, None):
        kwargs = {"token": token} if token is not None else {}
        rv = client.get(
            f"/api/todos?page=1&user_slug={user.slug}&order_by=time_created&order_direction=desc&per_page=10",
            **kwargs,
        )
        assert rv.status_code == 200, rv.text
        assert len(rv.json["items"]) == 1


def test_private_todo_list_is_visible_only_to_the_owner(client, user_token, member_token):
    line_id = Line.get_id_by_slug("the-vessel")
    rv = client.post("/api/todos", token=user_token, json={"line": str(line_id)})
    assert rv.status_code == 201

    user = User.find_by_email("user@localcrag.invalid.org")
    user.account_settings.todo_list_private = True
    db.session.commit()

    rv = client.get(
        f"/api/todos?page=1&user_slug={user.slug}&order_by=time_created&order_direction=desc&per_page=10",
        token=member_token,
    )
    assert rv.status_code == 401

    rv = client.get(
        f"/api/todos?page=1&user_slug={user.slug}&order_by=time_created&order_direction=desc&per_page=10",
    )
    assert rv.status_code == 401

    rv = client.get(
        f"/api/todos?page=1&user_slug={user.slug}&order_by=time_created&order_direction=desc&per_page=10",
        token=user_token,
    )
    assert rv.status_code == 200
    assert len(rv.json["items"]) == 1

    rv = client.get(f"/api/is-todo?line_ids={line_id}", token=user_token)
    assert rv.status_code == 200
    assert rv.json == [str(line_id)]


def test_todo_on_hidden_line_matches_line_visibility(client, member_token, user_token):
    created = _create_draft_line(client, member_token, "Todo Visibility")
    assert created.status_code == 201, created.text
    line_id = created.json["id"]

    hidden = client.post("/api/todos", token=user_token, json={"line": line_id})
    assert hidden.status_code == 404

    own_draft = client.post("/api/todos", token=member_token, json={"line": line_id})
    assert own_draft.status_code == 400
    assert own_draft.json["message"] == "Draft lines cannot be added as todos."

    line = Line.find_by_id(line_id)
    line.publication_status = PublicationStatusEnum.REJECTED
    db.session.commit()
    rejected = client.post("/api/todos", token=member_token, json={"line": line_id})
    assert rejected.status_code == 404

    archived = Line.find_by_slug("the-vessel")
    archived.publication_status = PublicationStatusEnum.ARCHIVED
    db.session.commit()
    archived_todo = client.post("/api/todos", token=user_token, json={"line": str(archived.id)})
    assert archived_todo.status_code == 400
    assert archived_todo.json["message"] == "Archived lines cannot be added as todos."


def test_add_todo_on_secret_line_needs_secret_access(client, user_token, member_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    update_crag_propagating_boolean_attr(Crag.find_by_slug("brione"), True, "secret")
    db.session.commit()

    rv = client.post("/api/todos", token=user_token, json={"line": line_id})
    assert rv.status_code == 404
    assert "the-vessel" not in rv.text

    rv = client.post("/api/todos", token=member_token, json={"line": line_id})
    assert rv.status_code == 201
