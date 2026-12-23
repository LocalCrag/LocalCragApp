import uuid

from extensions import db
from messages.messages import ResponseMessage
from models.ascent import Ascent
from models.crag import Crag
from models.line import Line
from models.reaction import Reaction
from util.propagating_boolean_attrs import update_crag_propagating_boolean_attr


def _make_brione_secret():
    update_crag_propagating_boolean_attr(Crag.find_by_slug("brione"), True, "secret")
    db.session.commit()


def _assert_hidden(client, token, target_type, target_id):
    """Every reaction endpoint answers like for a target that does not exist."""
    missing = client.post(f"/api/reactions/{target_type}/{uuid.uuid4()}", token=token, json={"emoji": "🔥"})
    assert missing.status_code == 404

    for method in (client.post, client.put):
        rv = method(f"/api/reactions/{target_type}/{target_id}", token=token, json={"emoji": "🔥"})
        assert rv.status_code == 404
        assert rv.json == missing.json
        assert rv.json["message"] == ResponseMessage.ENTITY_NOT_FOUND.value

    rv = client.delete(f"/api/reactions/{target_type}/{target_id}", token=token)
    assert rv.status_code == 404
    assert rv.json == missing.json


def test_reactions_on_comment_under_secret_line_hidden_from_non_member(client, member_token, user_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    rv = client.post(
        "/api/comments",
        token=member_token,
        json={"message": "Nice line", "objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 201
    comment_id = rv.json["id"]

    _make_brione_secret()

    _assert_hidden(client, user_token, "comment", comment_id)
    assert Reaction.query.filter(Reaction.target_id == comment_id).count() == 0


def test_reactions_on_ascent_under_secret_line_hidden_from_non_member(client, member_token, user_token):
    ascent = Ascent.query.filter(Ascent.line_id == Line.get_id_by_slug("super-spreader")).first()
    assert ascent is not None
    ascent_id = str(ascent.id)

    _make_brione_secret()

    _assert_hidden(client, user_token, "ascent", ascent_id)
    assert Reaction.query.filter(Reaction.target_id == ascent_id).count() == 0

    # A member with secret access still reacts as before.
    rv = client.post(f"/api/reactions/ascent/{ascent_id}", token=member_token, json={"emoji": "🔥"})
    assert rv.status_code == 201


def test_reactions_on_comment_under_secret_line_allowed_for_member(client, member_token, moderator_token):
    line_id = str(Line.get_id_by_slug("the-vessel"))
    rv = client.post(
        "/api/comments",
        token=moderator_token,
        json={"message": "Nice line", "objectType": "Line", "objectId": line_id},
    )
    assert rv.status_code == 201
    comment_id = rv.json["id"]

    _make_brione_secret()

    rv = client.post(f"/api/reactions/comment/{comment_id}", token=member_token, json={"emoji": "🔥"})
    assert rv.status_code == 201
    rv = client.put(f"/api/reactions/comment/{comment_id}", token=member_token, json={"emoji": "💪"})
    assert rv.status_code == 200
    rv = client.delete(f"/api/reactions/comment/{comment_id}", token=member_token)
    assert rv.status_code == 200
    assert rv.json == []
