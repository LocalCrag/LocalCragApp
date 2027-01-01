"""
Ids that are not UUIDs must be answered with 400 or 404, never with a 500 from the database.
"""

import pytest
from marshmallow import ValidationError

from app import app
from extensions import db
from models.ascent import Ascent
from models.line import Line
from models.menu_page import MenuPage
from models.post import Post
from models.scale import Scale
from models.user import User
from webargs_schemas.uuid_string import UUIDString

MALFORMED_ID = "not-a-uuid"

# Id path parameters that stay strings: the video id is compared with the line's videos in Python and never
# reaches a query. A session id is the hex SHA-256 of the session cookie, not a UUID.
STRING_ID_ARGUMENTS = {"video_id", "session_id"}

# Routes that the walking tests skip: they call external services, reset the database, fail on purpose or need a
# database extension that the test database may lack. None of them takes an id.
SKIPPED_PREFIXES = ("/api/dev", "/api/condicaster", "/api/health", "/api/utils", "/api/search", "/static")

# Query parameters that the resources use as ids in database queries.
ID_QUERY_PARAMS = [
    "area-id",
    "sector-id",
    "crag-id",
    "area_id",
    "sector_id",
    "crag_id",
    "line_id",
    "line_ids",
    "user_id",
    "object-id",
    "root-id",
    "tag-object-id",
    "assigned-to-id",
    "created-by-id",
    "finished-by-id",
    "createdById",
    "excludeId",
]

# Sent along with every id query parameter, because some ids are only read together with a type.
COMPANION_QUERY_PARAMS = {"object-type": "Line", "tag-object-type": "Line", "name": "x"}


def _rules():
    return [rule for rule in app.url_map.iter_rules() if not rule.rule.startswith(SKIPPED_PREFIXES)]


def _is_id_argument(name):
    return name == "id" or name.endswith("_id")


def _methods(rule):
    return sorted(rule.methods - {"HEAD", "OPTIONS"})


def _path_values():
    """
    Valid values for all path parameters that are no ids, taken from the sample data.
    """
    line = Line.query.first()
    scale = Scale.query.first()
    return {
        "crag_slug": line.area.sector.crag.slug,
        "sector_slug": line.area.sector.slug,
        "area_slug": line.area.slug,
        "line_slug": line.slug,
        "slug": line.area.sector.crag.slug,
        "user_slug": User.query.first().slug,
        "post_slug": Post.query.first().slug,
        "menu_page_slug": MenuPage.query.first().slug,
        "object_type": "crag",
        "target_type": "ascent",
        "mention_type": "user",
        "line_type": scale.type.value,
        "name": scale.name,
        "query": "a",
        "level": "crag",
        "filename": "missing.jpg",
    }


def _build_url(rule, values, id_value):
    kwargs = {}
    for argument in rule.arguments:
        if _is_id_argument(argument):
            kwargs[argument] = id_value
        else:
            kwargs[argument] = values[argument]
    path = rule.rule
    for argument, value in kwargs.items():
        for converter in ("string", "uuid", "path"):
            path = path.replace(f"<{converter}:{argument}>", str(value))
    assert "<" not in path, path
    return path


def _status_code(client, method, url, **kwargs):
    """
    Sends the request inside a savepoint, so that a failed statement does not break the test's transaction.
    """
    savepoint = db.session.begin_nested()
    try:
        return client.open(url, method=method, **kwargs).status_code
    finally:
        if savepoint.is_active:
            savepoint.rollback()


def _uses_uuid_converter(rule, argument):
    return type(rule._converters[argument]).__name__ == "UUIDConverter"


def test_id_path_parameters_use_uuid_converter():
    offenders = []
    for rule in _rules():
        for argument in rule.arguments:
            if not _is_id_argument(argument) or argument in STRING_ID_ARGUMENTS:
                continue
            if not _uses_uuid_converter(rule, argument):
                offenders.append(f"{rule.rule} ({argument})")
    assert not offenders, "\n".join(offenders)


def test_malformed_path_id_is_not_found(client, admin_token):
    values = _path_values()
    failures = []
    checked = 0
    for rule in _rules():
        id_arguments = [argument for argument in rule.arguments if _is_id_argument(argument)]
        if not id_arguments:
            continue
        url = _build_url(rule, values, MALFORMED_ID)
        # A route with a UUID converter does not match at all (405 if a slug route with another method takes the
        # path). A string id may pass on to the view, which must not fail on it.
        not_found_expected = any(_uses_uuid_converter(rule, argument) for argument in id_arguments)
        for method in _methods(rule):
            for token in (None, admin_token):
                kwargs = {} if method == "GET" else {"json": {}}
                status_code = _status_code(client, method, url, token=token, **kwargs)
                checked += 1
                if status_code >= 500 or (not_found_expected and status_code not in (404, 405)):
                    failures.append(f"{method} {url} ({'admin' if token else 'anonymous'}): {status_code}")
    assert checked > 100
    assert not failures, "\n".join(failures)


def test_malformed_id_query_parameter_is_no_server_error(client, admin_token):
    values = _path_values()
    values["ascent_id"] = str(Ascent.query.first().id)
    failures = []
    checked = 0
    for rule in _rules():
        if "GET" not in rule.methods:
            continue
        if any(_is_id_argument(a) and a not in values for a in rule.arguments):
            continue
        url = _build_url(rule, values, None)
        for param in ID_QUERY_PARAMS:
            query = {**COMPANION_QUERY_PARAMS, param: MALFORMED_ID}
            status_code = _status_code(client, "GET", url, token=admin_token, query_string=query)
            checked += 1
            if status_code >= 500:
                failures.append(f"GET {url}?{param}={MALFORMED_ID}: {status_code}")
    assert checked > 1000
    assert not failures, "\n".join(failures)


@pytest.mark.parametrize("param", ["area-id", "sector-id", "crag-id"])
def test_malformed_map_marker_parent_id_is_bad_request(client, param):
    rv = client.get(f"/api/maps/markers?{param}={MALFORMED_ID}")
    assert rv.status_code == 400


@pytest.mark.parametrize(
    "method,url,body",
    [
        ("POST", "/api/todos", {"line": MALFORMED_ID}),
        ("POST", "/api/comments", {"message": "<p>x</p>", "objectType": "Line", "objectId": MALFORMED_ID}),
        ("POST", "/api/account/app-alert-dismissals", {"alertId": MALFORMED_ID}),
        (
            "POST",
            "/api/account/rules-read-status",
            {"entityType": "Crag", "entityId": MALFORMED_ID, "acknowledgedRulesUpdatedAt": None},
        ),
        (
            "POST",
            "/api/moderator-tasks",
            {"title": "x", "objectType": "Line", "objectId": MALFORMED_ID},
        ),
        ("PUT", "/api/lines/{line_slug}/move", {"areaId": MALFORMED_ID}),
        ("PUT", "/api/areas/{area_slug}/move", {"sectorId": MALFORMED_ID}),
        ("PUT", "/api/sectors/{sector_slug}/move", {"cragId": MALFORMED_ID}),
    ],
)
def test_malformed_id_in_body_is_bad_request(client, admin_token, method, url, body):
    rv = client.open(url.format(**_path_values()), method=method, token=admin_token, json=body)
    assert rv.status_code == 400


def test_uuid_string_field():
    field = UUIDString(allow_none=True)
    assert field.deserialize("6BBF1DDF-81D0-4229-825C-EFB7633EB837") == "6bbf1ddf-81d0-4229-825c-efb7633eb837"
    assert field.deserialize(None) is None
    for value in (MALFORMED_ID, "", 5, ["6bbf1ddf-81d0-4229-825c-efb7633eb837"]):
        with pytest.raises(ValidationError):
            field.deserialize(value)


def test_nul_byte_in_login_email_is_a_bad_request(client):
    rv = client.post("/api/login", json={"email": "admin\x00@localcrag.invalid.org", "password": "admin"})
    assert rv.status_code == 400


def test_nul_byte_in_forgot_password_email_is_a_bad_request(client):
    rv = client.post("/api/forgot-password", json={"email": "admin\x00@localcrag.invalid.org"})
    assert rv.status_code == 400


def test_nul_byte_in_url_slug_is_a_bad_request(client):
    rv = client.get("/api/users/%00")
    assert rv.status_code == 400


def test_nul_byte_in_stored_text_is_a_bad_request(client, admin_token):
    post = Post.query.first()
    rv = client.put(f"/api/posts/{post.slug}", token=admin_token, json={"title": "a\x00b", "text": "<p>text</p>"})
    assert rv.status_code == 400
    db.session.rollback()
    assert Post.query.filter_by(id=post.id).one().title == post.title
