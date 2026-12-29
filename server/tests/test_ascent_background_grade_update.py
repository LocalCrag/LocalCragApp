"""With ASCENT_GRADE_UPDATE_IN_BACKGROUND on, ascent changes recompute grades on a separate thread.

conftest turns the setting off for every other test. Here threading.Thread is patched, so no thread starts.
"""

from unittest.mock import patch

import pytest

from app import app
from models.ascent import Ascent
from models.line import Line
from resources.ascent_resources import _ctx_update_grades_and_rating


@pytest.fixture
def background_grade_update():
    previous = app.config["ASCENT_GRADE_UPDATE_IN_BACKGROUND"]
    app.config["ASCENT_GRADE_UPDATE_IN_BACKGROUND"] = True
    with patch("resources.ascent_resources.threading.Thread") as thread:
        with patch("resources.ascent_resources.update_grades_and_rating") as inline_update:
            yield thread, inline_update
    app.config["ASCENT_GRADE_UPDATE_IN_BACKGROUND"] = previous


def _ascent_payload(line_slug):
    return {
        "flash": False,
        "fa": False,
        "soft": False,
        "hard": False,
        "withKneepad": False,
        "rating": 3,
        "comment": "",
        "year": None,
        "gradeValue": 20,
        "line": str(Line.get_id_by_slug(line_slug)),
        "date": "2024-04-13",
    }


def _assert_one_thread_for(thread, line_id):
    thread.assert_called_once_with(target=_ctx_update_grades_and_rating, args=(line_id,))
    thread.return_value.start.assert_called_once_with()


def test_create_ascent_updates_grades_on_a_thread(client, member_token, background_grade_update):
    thread, inline_update = background_grade_update
    payload = _ascent_payload("the-vessel")

    rv = client.post("/api/ascents", token=member_token, json=payload)

    assert rv.status_code == 201, rv.json
    _assert_one_thread_for(thread, Line.get_id_by_slug("the-vessel"))
    inline_update.assert_not_called()


def test_update_ascent_updates_grades_on_a_thread(client, admin_token, background_grade_update):
    thread, inline_update = background_grade_update
    ascent = Ascent.query.first()
    line_id = ascent.line_id

    rv = client.put(f"/api/ascents/{ascent.id}", token=admin_token, json=_ascent_payload(ascent.line.slug))

    assert rv.status_code == 201, rv.json
    _assert_one_thread_for(thread, line_id)
    inline_update.assert_not_called()


def test_delete_ascent_updates_grades_on_a_thread(client, admin_token, background_grade_update):
    thread, inline_update = background_grade_update
    ascent = Ascent.query.first()
    line_id = ascent.line_id

    rv = client.delete(f"/api/ascents/{ascent.id}", token=admin_token)

    assert rv.status_code == 204
    _assert_one_thread_for(thread, line_id)
    inline_update.assert_not_called()


def test_inline_update_starts_no_thread(client, admin_token):
    ascent = Ascent.query.first()
    assert app.config["ASCENT_GRADE_UPDATE_IN_BACKGROUND"] is False

    with patch("resources.ascent_resources.threading.Thread") as thread:
        with patch("resources.ascent_resources.update_grades_and_rating") as inline_update:
            rv = client.delete(f"/api/ascents/{ascent.id}", token=admin_token)

    assert rv.status_code == 204
    thread.assert_not_called()
    inline_update.assert_called_once_with(ascent.line_id)


def test_thread_target_runs_the_update_in_an_app_context(client):
    seen = {}

    def update(line_id):
        from flask import current_app

        seen["app"] = current_app._get_current_object()
        return line_id

    with patch("resources.ascent_resources.update_grades_and_rating", side_effect=update):
        assert _ctx_update_grades_and_rating("line-id") == "line-id"

    assert seen["app"] is app
