from extensions import db
from messages.messages import ResponseMessage
from models.ascent import Ascent
from models.crag import Crag
from models.enums.notification_type_enum import NotificationTypeEnum
from models.instance_settings import InstanceSettings
from models.line import Line
from models.notification import Notification
from models.user import User
from util.notification_digest_builder import build_digest_items
from util.propagating_boolean_attrs import update_crag_propagating_boolean_attr
from util.voting import update_grades_and_rating


def test_successful_create_ascent(client, member_token):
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
        "line": str(Line.get_id_by_slug("the-vessel")),
        "date": "2024-04-13",
    }

    rv = client.post("/api/ascents", token=member_token, json=ascent_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["flash"] is True
    assert res["fa"] is False
    assert res["soft"] is True
    assert res["hard"] is False
    assert res["withKneepad"] is True
    assert res["rating"] == 2
    assert res["comment"] == "Hahahahaha"
    assert res["year"] is None
    assert res["gradeValue"] == 11
    assert res["date"] == "2024-04-13"
    assert res["line"]["slug"] == "the-vessel"
    assert res["area"]["slug"] == "shark-attack"
    assert res["sector"]["slug"] == "pampelmousse"
    assert res["crag"]["slug"] == "brione"

    # Check updated ascent counts
    rv = client.get("/api/lines/the-vessel")
    assert rv.status_code == 200
    res = rv.json
    assert res["ascentCount"] == 1

    rv = client.get("/api/areas/shark-attack")
    assert rv.status_code == 200
    res = rv.json
    assert res["ascentCount"] == 2

    rv = client.get("/api/sectors/pampelmousse")
    assert rv.status_code == 200
    res = rv.json
    assert res["ascentCount"] == 2

    rv = client.get("/api/crags/brione")
    assert rv.status_code == 200
    res = rv.json
    assert res["ascentCount"] == 2

    rv = client.get("/api/region")
    assert rv.status_code == 200
    res = rv.json
    assert res["ascentCount"] == 2


def test_successful_update_ascent(client, admin_token):
    ascent = Ascent.query.first()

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
        "line": str(Line.get_id_by_slug("super-spreader")),
        "date": "2024-04-13",
    }

    rv = client.put(f"/api/ascents/{ascent.id}", token=admin_token, json=ascent_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["flash"] is True
    assert res["fa"] is False
    assert res["soft"] is True
    assert res["hard"] is False
    assert res["withKneepad"] is True
    assert res["rating"] == 2
    assert res["comment"] == "Hahahahaha"
    assert res["year"] is None
    assert res["gradeValue"] == 11
    assert res["date"] == "2024-04-13"
    assert res["line"]["slug"] == "super-spreader"
    assert res["area"]["slug"] == "shark-attack"
    assert res["sector"]["slug"] == "pampelmousse"
    assert res["crag"]["slug"] == "brione"


def test_log_twice(client, admin_token):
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
        "line": str(Line.get_id_by_slug("super-spreader")),
        "date": "2024-04-13",
    }

    rv = client.post("/api/ascents", token=admin_token, json=ascent_data)
    assert rv.status_code == 400


def test_create_ascent_non_existing_line(client, member_token):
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
        "line": "8d64b102-95cd-4123-a2d1-4bb1f7c77ba0",
        "date": "2024-04-13",
    }

    rv = client.post("/api/ascents", token=member_token, json=ascent_data)
    assert rv.status_code == 404


def test_successful_get_ascents(client):
    ascent = Ascent.query.first()

    rv = client.get("/api/ascents?page=1")
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 1
    assert res["items"][0]["id"] == str(ascent.id)
    assert res["items"][0]["flash"] is False
    assert res["items"][0]["fa"] is True
    assert res["items"][0]["soft"] is False
    assert res["items"][0]["hard"] is True
    assert res["items"][0]["withKneepad"] is True
    assert res["items"][0]["rating"] == 3
    assert res["items"][0]["comment"] == "Yeeha!"
    assert res["items"][0]["commentCount"] == 0
    assert res["items"][0]["year"] is None
    assert res["items"][0]["gradeValue"] == 22
    assert res["items"][0]["date"] == "2024-04-16"
    assert res["items"][0]["line"]["slug"] == "super-spreader"
    assert res["items"][0]["area"]["slug"] == "shark-attack"
    assert res["items"][0]["sector"]["slug"] == "pampelmousse"
    assert res["items"][0]["crag"]["slug"] == "brione"
    assert res["hasNext"] is False

    rv = client.get(f'/api/ascents?crag_id={Crag.find_by_slug("chironico").id}&page=1')
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 0

    rv = client.get(f'/api/ascents?crag_id={Crag.find_by_slug("brione").id}&page=1')
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 1

    rv = client.get("/api/ascents?page=2")
    assert rv.status_code == 404


def test_successful_get_ticks(client):
    admin = User.find_by_email("admin@localcrag.invalid.org")
    member = User.find_by_email("member@localcrag.invalid.org")
    ascent = Ascent.query.first()
    rv = client.get(f'/api/ticks?user_id={admin.id}&crag_id={Crag.find_by_slug("brione").id}')
    assert rv.status_code == 200
    res = rv.json
    assert len(res) == 1
    assert res[0] == str(ascent.line_id)

    rv = client.get(f'/api/ticks?user_id={member.id}&crag_id={Crag.find_by_slug("brione").id}')
    assert rv.status_code == 200
    res = rv.json
    assert len(res) == 0


def test_successful_delete_ascent(client, admin_token):
    ascent = Ascent.query.first()
    rv = client.delete(f"/api/ascents/{ascent.id}", token=admin_token)
    assert rv.status_code == 204

    # Line must be still there
    rv = client.get("/api/lines/super-spreader")
    assert rv.status_code == 200


def test_delete_user_deletes_tick_but_not_line(client):
    admin = User.find_by_email("admin@localcrag.invalid.org")
    db.session.delete(admin)

    # Tick is gone
    rv = client.get("/api/ascents?page=1")
    assert rv.status_code == 200
    res = rv.json
    assert len(res["items"]) == 0

    # Line must be still there
    rv = client.get("/api/lines/super-spreader")
    assert rv.status_code == 200


def test_grade_ranking_votes(client, user_token):
    line_id = Line.get_id_by_slug("the-vessel")

    ascent_data = {
        "flash": True,
        "fa": False,
        "soft": False,
        "hard": False,
        "withKneepad": True,
        "rating": 5,
        "comment": "Hahahahaha",
        "year": None,
        "gradeValue": 22,
        "line": line_id,
        "date": "2024-04-13",
    }

    rv = client.post("/api/ascents", token=user_token, json=ascent_data)
    assert 200 <= rv.status_code < 300

    update_grades_and_rating(line_id)

    line = Line.find_by_id(line_id)
    assert line.author_grade_value == 20
    assert line.user_grade_value == 22
    assert line.author_rating == 1
    assert line.user_rating == 5


def test_ungraded_ascents_are_skipped_in_user_grade(client, user_token, member_token):
    line_id = Line.get_id_by_slug("the-vessel")

    graded = {
        "flash": False,
        "fa": False,
        "soft": False,
        "hard": False,
        "withKneepad": False,
        "rating": 5,
        "comment": "",
        "year": None,
        "gradeValue": 22,
        "line": line_id,
        "date": "2024-04-13",
    }
    ungraded = {**graded, "gradeValue": 0, "rating": 1}

    assert 200 <= client.post("/api/ascents", token=user_token, json=graded).status_code < 300
    assert 200 <= client.post("/api/ascents", token=member_token, json=ungraded).status_code < 300

    update_grades_and_rating(line_id)

    line = Line.find_by_id(line_id)
    assert line.user_grade_value == 22
    assert line.user_rating == 3


def test_only_ungraded_ascents_keep_the_author_grade(client, user_token):
    line_id = Line.get_id_by_slug("the-vessel")

    ungraded = {
        "flash": False,
        "fa": False,
        "soft": False,
        "hard": False,
        "withKneepad": False,
        "rating": 4,
        "comment": "",
        "year": None,
        "gradeValue": 0,
        "line": line_id,
        "date": "2024-04-13",
    }

    assert 200 <= client.post("/api/ascents", token=user_token, json=ungraded).status_code < 300

    update_grades_and_rating(line_id)

    line = Line.find_by_id(line_id)
    assert line.author_grade_value == 20
    assert line.user_grade_value == 20
    assert line.user_rating == 4


def test_grade_ranking_votes_top_of_scale(client, user_token):
    # Regression: an ascent graded at the highest grade of the scale (FB 9A+ = 29)
    # used to crash the recompute with IndexError, leaving user_grade_value stale.
    line_id = Line.get_id_by_slug("the-vessel")

    ascent_data = {
        "flash": True,
        "fa": False,
        "soft": False,
        "hard": False,
        "withKneepad": True,
        "rating": 5,
        "comment": "Hahahahaha",
        "year": None,
        "gradeValue": 29,
        "line": line_id,
        "date": "2024-04-13",
    }

    rv = client.post("/api/ascents", token=user_token, json=ascent_data)
    assert 200 <= rv.status_code < 300

    update_grades_and_rating(line_id)

    line = Line.find_by_id(line_id)
    assert line.author_grade_value == 20
    assert line.user_grade_value == 29


def test_grade_ranking_votes_multiple(client, user_token, member_token, admin_token):
    line_id = Line.get_id_by_slug("the-vessel")

    ascent_data = {
        "flash": True,
        "fa": False,
        "soft": False,
        "hard": False,
        "withKneepad": True,
        "rating": 5,
        "comment": "Hahahahaha",
        "year": None,
        "gradeValue": 11,
        "line": line_id,
        "date": "2024-04-13",
    }

    rv = client.post("/api/ascents", token=user_token, json=ascent_data)
    assert 200 <= rv.status_code < 300
    rv = client.post("/api/ascents", token=member_token, json=ascent_data)
    assert 200 <= rv.status_code < 300
    rv = client.post("/api/ascents", token=admin_token, json=ascent_data)
    assert 200 <= rv.status_code < 300

    update_grades_and_rating(line_id)

    line = Line.find_by_id(line_id)
    assert line.author_grade_value == 20
    assert line.user_grade_value == 11
    assert line.author_rating == 1
    assert line.user_rating == 5


def test_grade_ranking_votes_multiple_2(client, user_token, member_token, admin_token, moderator_token):
    line_id = Line.get_id_by_slug("the-vessel")

    ascent_data = {
        "flash": True,
        "fa": False,
        "soft": False,
        "hard": False,
        "withKneepad": True,
        "rating": 5,
        "comment": "Hahahahaha",
        "year": None,
        "gradeValue": 16,
        "line": line_id,
        "date": "2024-04-13",
    }

    rv = client.post("/api/ascents", token=user_token, json=ascent_data)
    assert 200 <= rv.status_code < 300
    rv = client.post("/api/ascents", token=member_token, json=ascent_data)
    assert 200 <= rv.status_code < 300

    ascent_data["hard"] = True

    rv = client.post("/api/ascents", token=admin_token, json=ascent_data)
    assert 200 <= rv.status_code < 300
    rv = client.post("/api/ascents", token=moderator_token, json=ascent_data)
    assert 200 <= rv.status_code < 300

    update_grades_and_rating(line_id)

    line = Line.find_by_id(line_id)
    assert line.author_grade_value == 20
    assert line.user_grade_value == 16
    assert line.author_rating == 1
    assert line.user_rating == 5


def test_gym_mode_disables_fa_in_ascents_on_create(client, member_token):
    # Gym mode disables FA in ascents
    instance_settings = InstanceSettings.return_it()
    instance_settings.gym_mode = True
    db.session.add(instance_settings)

    ascent_data = {
        "flash": False,
        "fa": True,  # client tries to set FA
        "soft": False,
        "hard": False,
        "withKneepad": False,
        "rating": 4,
        "comment": "should not be FA",
        "year": None,
        "gradeValue": 11,
        "line": str(Line.get_id_by_slug("the-vessel")),
        "date": "2024-04-13",
    }

    rv = client.post("/api/ascents", token=member_token, json=ascent_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["fa"] is False  # enforced by instance setting


def test_successful_validate_soft_hard(client, member_token):
    ascent_data = {
        "flash": True,
        "fa": False,
        "soft": True,
        "hard": True,
        "withKneepad": True,
        "rating": 2,
        "comment": "Hahahahaha",
        "year": None,
        "gradeValue": 11,
        "line": str(Line.get_id_by_slug("the-vessel")),
        "date": "2024-04-13",
    }

    rv = client.post("/api/ascents", token=member_token, json=ascent_data)
    assert rv.status_code == 400


def test_moderator_clear_ascent_fa(client, moderator_token):
    ascent = Ascent.query.filter_by(fa=True).first()
    assert ascent is not None

    rv = client.post(f"/api/ascents/{ascent.id}/clear-fa", token=moderator_token, json={})
    assert rv.status_code == 200
    assert rv.json["fa"] is False

    ascent = Ascent.find_by_id(ascent.id)
    assert ascent.fa is False
    assert (
        Notification.query.filter(
            Notification.type == NotificationTypeEnum.FA_MODERATION_REMOVED, Notification.entity_id == ascent.id
        ).count()
        == 1
    )


def _fa_ascent_payload():
    return {
        "flash": False,
        "fa": True,
        "soft": False,
        "hard": False,
        "withKneepad": False,
        "rating": 4,
        "comment": "FA ascent",
        "year": None,
        "gradeValue": 11,
        "line": str(Line.get_id_by_slug("the-vessel")),
        "date": "2024-04-13",
    }


def test_moderator_clear_ascent_fa_stores_optional_message(client, moderator_token, member_token):
    rv = client.post("/api/ascents", token=member_token, json=_fa_ascent_payload())
    assert rv.status_code == 201, rv.text
    ascent_id = rv.json["id"]
    message = "Earlier ascent is documented. <b>not html</b>"

    rv = client.post(
        f"/api/ascents/{ascent_id}/clear-fa",
        token=moderator_token,
        json={"message": f"  {message}  "},
    )
    assert rv.status_code == 200, rv.text
    assert rv.json["fa"] is False

    note = Notification.query.filter(
        Notification.type == NotificationTypeEnum.FA_MODERATION_REMOVED,
        Notification.entity_id == ascent_id,
    ).one()
    assert note.message == message

    rv = client.get("/api/account/notifications?include_dismissed=1", token=member_token)
    assert rv.status_code == 200, rv.text
    row = next(item for item in rv.json["items"] if item["id"] == str(note.id))
    assert row["properties"]["faRemoval"]["message"] == message
    assert row["actionLink"].endswith("/ascents")

    rv = client.get(f"/api/account/notifications/{note.id}", token=member_token)
    assert rv.status_code == 200, rv.text
    assert rv.json["properties"]["faRemoval"]["message"] == message

    rv = client.get(f"/api/account/notifications/{note.id}", token=moderator_token)
    assert rv.status_code == 404

    items = build_digest_items([note], None)
    assert len(items) == 1
    assert f"notifications?faRemoval={note.id}" in items[0]["html"]
    assert message not in items[0]["html"]
    assert "/topo/" in items[0]["html"]


def test_moderator_clear_ascent_fa_blank_message_is_omitted(client, moderator_token, member_token):
    rv = client.post("/api/ascents", token=member_token, json=_fa_ascent_payload())
    assert rv.status_code == 201, rv.text
    ascent_id = rv.json["id"]

    rv = client.post(
        f"/api/ascents/{ascent_id}/clear-fa",
        token=moderator_token,
        json={"message": "   "},
    )
    assert rv.status_code == 200, rv.text

    note = Notification.query.filter(
        Notification.type == NotificationTypeEnum.FA_MODERATION_REMOVED,
        Notification.entity_id == ascent_id,
    ).one()
    assert note.message is None

    rv = client.get(f"/api/account/notifications/{note.id}", token=member_token)
    assert rv.status_code == 200, rv.text
    assert "faRemoval" not in rv.json["properties"]

    items = build_digest_items([note], None)
    assert f"notifications?faRemoval={note.id}" not in items[0]["html"]


def test_moderator_clear_ascent_fa_rejects_long_message(client, moderator_token, member_token):
    rv = client.post("/api/ascents", token=member_token, json=_fa_ascent_payload())
    assert rv.status_code == 201, rv.text
    ascent_id = rv.json["id"]

    rv = client.post(
        f"/api/ascents/{ascent_id}/clear-fa",
        token=moderator_token,
        json={"message": "x" * 2001},
    )
    assert rv.status_code == 400

    ascent = Ascent.find_by_id(ascent_id)
    assert ascent.fa is True
    assert (
        Notification.query.filter(
            Notification.type == NotificationTypeEnum.FA_MODERATION_REMOVED,
            Notification.entity_id == ascent_id,
        ).count()
        == 0
    )


def test_non_moderator_cannot_clear_ascent_fa(client, member_token):
    ascent_data = {
        "flash": False,
        "fa": True,
        "soft": False,
        "hard": False,
        "withKneepad": False,
        "rating": 4,
        "comment": "FA ascent",
        "year": None,
        "gradeValue": 11,
        "line": str(Line.get_id_by_slug("the-vessel")),
        "date": "2024-04-13",
    }
    rv = client.post("/api/ascents", token=member_token, json=ascent_data)
    assert rv.status_code == 201
    ascent_id = rv.json["id"]

    rv = client.post(f"/api/ascents/{ascent_id}/clear-fa", token=member_token, json={})
    assert rv.status_code == 401

    ascent = Ascent.find_by_id(ascent_id)
    assert ascent.fa is True


def test_moderator_clear_ascent_fa_idempotent(client, moderator_token, admin_token):
    # Seed data only has FA ascents; create a non-FA tick (admin has super-spreader, not the-vessel).
    ascent_data = {
        "flash": False,
        "fa": False,
        "soft": False,
        "hard": False,
        "withKneepad": False,
        "rating": 3,
        "comment": "no FA",
        "year": None,
        "gradeValue": 11,
        "line": str(Line.get_id_by_slug("the-vessel")),
        "date": "2024-04-14",
    }
    rv = client.post("/api/ascents", token=admin_token, json=ascent_data)
    assert rv.status_code == 201
    ascent_id = rv.json["id"]
    assert rv.json["fa"] is False

    rv = client.post(f"/api/ascents/{ascent_id}/clear-fa", token=moderator_token, json={})
    assert rv.status_code == 200
    assert rv.json["fa"] is False


def test_get_ascents_filters_flash_fa_kneepad(client, member_token):
    # Seed ascent: flash=False, fa=True, withKneepad=True on super-spreader.
    seed = Ascent.query.first()
    assert seed.flash is False
    assert seed.fa is True
    assert seed.with_kneepad is True

    flash_ascent_data = {
        "flash": True,
        "fa": False,
        "soft": False,
        "hard": False,
        "withKneepad": False,
        "rating": 2,
        "comment": "flash tick",
        "year": None,
        "gradeValue": 11,
        "line": str(Line.get_id_by_slug("the-vessel")),
        "date": "2024-04-15",
    }
    rv = client.post("/api/ascents", token=member_token, json=flash_ascent_data)
    assert rv.status_code == 201
    flash_id = rv.json["id"]

    rv = client.get("/api/ascents?page=1&flash=1")
    assert rv.status_code == 200
    items = rv.json["items"]
    assert len(items) == 1
    assert items[0]["id"] == flash_id
    assert items[0]["flash"] is True

    rv = client.get("/api/ascents?page=1&fa=1")
    assert rv.status_code == 200
    items = rv.json["items"]
    assert len(items) == 1
    assert items[0]["id"] == str(seed.id)
    assert items[0]["fa"] is True

    rv = client.get("/api/ascents?page=1&with_kneepad=1")
    assert rv.status_code == 200
    items = rv.json["items"]
    assert len(items) == 1
    assert items[0]["id"] == str(seed.id)
    assert items[0]["withKneepad"] is True

    rv = client.get("/api/ascents?page=1&fa=1&with_kneepad=1")
    assert rv.status_code == 200
    items = rv.json["items"]
    assert len(items) == 1
    assert items[0]["id"] == str(seed.id)

    rv = client.get("/api/ascents?page=1&flash=1&fa=1")
    assert rv.status_code == 200
    assert rv.json["items"] == []


def test_create_ascent_on_secret_line_needs_secret_access(client, user_token, member_token):
    line = Line.find_by_slug("the-vessel")
    update_crag_propagating_boolean_attr(Crag.find_by_slug("brione"), True, "secret")
    db.session.commit()
    ascent_data = {
        "flash": False,
        "fa": False,
        "soft": False,
        "hard": False,
        "withKneepad": False,
        "rating": 3,
        "comment": None,
        "year": 2024,
        "gradeValue": 11,
        "line": str(line.id),
        "date": None,
    }

    rv = client.post("/api/ascents", token=user_token, json=ascent_data)
    assert rv.status_code == 404
    assert "the-vessel" not in rv.text
    assert Ascent.query.filter_by(line_id=line.id).count() == 0

    rv = client.post("/api/ascents", token=member_token, json=ascent_data)
    assert rv.status_code == 201


def test_ascent_rating_must_be_one_to_five(client, user_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    ascent_data = {
        "flash": False,
        "fa": False,
        "soft": False,
        "hard": False,
        "withKneepad": False,
        "comment": "",
        "year": None,
        "gradeValue": 20,
        "line": line_id,
        "date": "2024-04-13",
    }

    for rating in (0, 6, 100000, -3, None):
        rv = client.post("/api/ascents", token=user_token, json={**ascent_data, "rating": rating})
        assert rv.status_code == 400, (rating, rv.text)
    assert Ascent.query.filter_by(line_id=line_id).count() == 0

    created = client.post("/api/ascents", token=user_token, json={**ascent_data, "rating": 5})
    assert created.status_code == 201
    edited = client.put(f"/api/ascents/{created.json['id']}", token=user_token, json={**ascent_data, "rating": 99})
    assert edited.status_code == 400
    assert Ascent.find_by_id(created.json["id"]).rating == 5


def test_owner_cannot_set_fa_again_after_moderator_cleared_it(client, moderator_token, member_token):
    payload = _fa_ascent_payload()
    rv = client.post("/api/ascents", token=member_token, json=payload)
    assert rv.status_code == 201, rv.text
    ascent_id = rv.json["id"]

    rv = client.post(f"/api/ascents/{ascent_id}/clear-fa", token=moderator_token, json={})
    assert rv.status_code == 200, rv.text
    assert Ascent.find_by_id(ascent_id).fa_removed_by_moderator is True

    rv = client.put(f"/api/ascents/{ascent_id}", token=member_token, json=payload)
    assert rv.status_code == 400
    assert rv.json["message"] == ResponseMessage.ASCENT_FA_REMOVED_BY_MODERATOR.value
    ascent = Ascent.find_by_id(ascent_id)
    assert ascent.fa is False
    assert ascent.comment == "FA ascent"

    # Everything else can still be edited.
    rv = client.put(f"/api/ascents/{ascent_id}", token=member_token, json={**payload, "fa": False, "comment": "ok"})
    assert rv.status_code == 201, rv.text
    assert rv.json["fa"] is False
    assert rv.json["comment"] == "ok"
    # The owner is told about the marker, so the form can lock the flag. Nobody else is.
    assert rv.json["faRemovedByModerator"] is True
    assert rv.json["videoRemovedByModerator"] is False
    rv = client.get(f"/api/ascents?line_id={payload['line']}", token=moderator_token)
    assert rv.status_code == 200, rv.text
    listed = [item for item in rv.json["items"] if item["id"] == ascent_id]
    assert listed and listed[0]["faRemovedByModerator"] is False


def test_owner_can_change_own_fa_flag_without_moderation(client, member_token):
    payload = _fa_ascent_payload()
    rv = client.post("/api/ascents", token=member_token, json=payload)
    assert rv.status_code == 201, rv.text
    ascent_id = rv.json["id"]

    rv = client.put(f"/api/ascents/{ascent_id}", token=member_token, json={**payload, "fa": False})
    assert rv.status_code == 201, rv.text
    rv = client.put(f"/api/ascents/{ascent_id}", token=member_token, json=payload)
    assert rv.status_code == 201, rv.text
    assert rv.json["fa"] is True


def test_moderator_clearing_own_fa_sets_no_marker(client, moderator_token):
    payload = _fa_ascent_payload()
    rv = client.post("/api/ascents", token=moderator_token, json=payload)
    assert rv.status_code == 201, rv.text
    ascent_id = rv.json["id"]

    rv = client.post(f"/api/ascents/{ascent_id}/clear-fa", token=moderator_token, json={})
    assert rv.status_code == 200, rv.text
    assert Ascent.find_by_id(ascent_id).fa_removed_by_moderator is False

    rv = client.put(f"/api/ascents/{ascent_id}", token=moderator_token, json=payload)
    assert rv.status_code == 201, rv.text
    assert rv.json["fa"] is True
