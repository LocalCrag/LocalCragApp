"""A database read must not yield working sessions, login challenges or emailed links."""

from http.cookies import SimpleCookie
from types import SimpleNamespace

from models.session import Session
from models.two_factor_challenge import TwoFactorChallenge
from models.user import User
from tests.link_tokens import mailed_token
from util.auth_session import CSRF_COOKIE_NAME, SESSION_COOKIE_NAME
from util.token_hash import hash_token


def _cookie(response, name):
    for header in response.headers.getlist("Set-Cookie"):
        cookie = SimpleCookie(header)
        if name in cookie:
            return cookie[name].value
    raise AssertionError(f"no {name} cookie")


def test_session_rows_hold_only_the_hash_of_the_cookie(client):
    logged_in = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
    assert logged_in.status_code == 202
    cookie = _cookie(logged_in, SESSION_COOKIE_NAME)
    user = User.find_by_email("admin@localcrag.invalid.org")
    ids = {row.id for row in Session.query.filter_by(user_id=user.id)}
    assert cookie not in ids
    assert hash_token(cookie) in ids

    # The stored id itself does not sign anyone in.
    csrf = _cookie(logged_in, CSRF_COOKIE_NAME)
    with_stored_id = client.get("/api/me", token=SimpleNamespace(session_id=hash_token(cookie), csrf_token=csrf))
    assert with_stored_id.status_code == 401
    with_cookie = client.get("/api/me", token=SimpleNamespace(session_id=cookie, csrf_token=csrf))
    assert with_cookie.status_code == 200


def test_two_factor_challenge_rows_hold_only_the_hash_of_the_token(client, admin_token, mocker):
    mocker.patch("util.two_factor.generate_numeric_code", return_value="654321")
    client.post("/api/account/two-factor/email", token=admin_token)
    client.post("/api/account/two-factor/email/confirm", json={"code": "654321"}, token=admin_token)

    started = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
    token = started.json["challengeToken"]
    stored = TwoFactorChallenge.query.one()
    assert stored.id == hash_token(token)

    with_stored_id = client.post("/api/login/two-factor", json={"challengeToken": stored.id, "code": "654321"})
    assert with_stored_id.status_code == 401
    completed = client.post("/api/login/two-factor", json={"challengeToken": token, "code": "654321"})
    assert completed.status_code == 202


def test_reset_link_rows_hold_only_the_hash_of_the_token(client, smtp_mock):
    email = "admin@localcrag.invalid.org"
    assert client.post("/api/forgot-password", json={"email": email}).status_code == 200
    token = mailed_token(smtp_mock, email, "reset-password#")
    stored = User.find_by_email(email).reset_password_hash
    assert stored == hash_token(token)

    with_stored = client.post(
        "/api/reset-password", json={"resetPasswordHash": stored, "newPassword": "Harbor-Lantern-47"}
    )
    assert with_stored.status_code == 401
    with_link = client.post(
        "/api/reset-password", json={"resetPasswordHash": token, "newPassword": "Harbor-Lantern-47"}
    )
    assert with_link.status_code == 202


def test_email_change_links_hold_only_the_hash_of_the_token(client, member_token, smtp_mock):
    changed = client.put(
        "/api/account",
        token=member_token,
        json={
            "firstname": "Member",
            "lastname": "Test",
            "email": "moved-hash@example.com",
            "avatar": None,
            "currentPassword": "member",
        },
    )
    assert changed.status_code == 200, changed.text
    token = mailed_token(smtp_mock, "moved-hash@example.com", "change-email/")
    cancel_token = mailed_token(smtp_mock, "member@localcrag.invalid.org", "change-email/cancel/")
    user = User.find_by_email("member@localcrag.invalid.org")
    stored = user.new_email_hash
    assert stored == hash_token(token)
    stored_cancel = user.new_email_cancel_hash
    assert stored_cancel == hash_token(cancel_token)

    assert client.put("/api/account/change-email/cancel", json={"newEmailHash": stored_cancel}).status_code == 401

    assert client.put("/api/account/change-email", json={"newEmailHash": stored}).status_code == 401
    assert client.put("/api/account/change-email", json={"newEmailHash": token}).status_code == 200
    assert User.find_by_email("moved-hash@example.com") is not None
