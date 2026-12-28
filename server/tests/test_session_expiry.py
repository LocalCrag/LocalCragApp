from datetime import datetime, timedelta

import pytest
from flask import Flask, current_app

from config.env_var_config import overwrite_config_by_env_vars
from config.validate_config import validate_config
from extensions import db
from models.session import Session
from models.user import User
from tests.conftest import TestAuth
from util.auth_session import SESSION_LAST_USED_INTERVAL
from util.token_hash import hash_token


def _utcnow():
    return datetime.now().astimezone()


def _stored_session(auth):
    db.session.expire_all()
    return db.session.get(Session, hash_token(auth.session_id))


def _check(client, auth):
    return client.get("/api/session-check", token=auth)


def test_new_session_starts_its_idle_period_now(member_token):
    session = _stored_session(member_token)
    assert _utcnow() - session.last_used_at < timedelta(minutes=1)


def test_session_unused_for_the_idle_timeout_ends(client, member_token):
    session = _stored_session(member_token)
    session.last_used_at = _utcnow() - timedelta(days=current_app.config["SESSION_IDLE_TIMEOUT_DAYS"], minutes=1)
    db.session.commit()

    assert _check(client, member_token).status_code == 401
    assert _stored_session(member_token) is None
    assert client.get("/api/me", token=member_token).status_code == 401


def test_use_within_the_idle_timeout_extends_it(client, member_token):
    session = _stored_session(member_token)
    session.last_used_at = _utcnow() - timedelta(days=current_app.config["SESSION_IDLE_TIMEOUT_DAYS"] - 1)
    expires_at = session.expires_at
    db.session.commit()

    assert _check(client, member_token).status_code == 204
    session = _stored_session(member_token)
    assert _utcnow() - session.last_used_at < timedelta(minutes=1)
    # The absolute lifetime does not move.
    assert session.expires_at == expires_at


def test_recent_use_is_not_written_again(client, member_token):
    session = _stored_session(member_token)
    recent = _utcnow() - SESSION_LAST_USED_INTERVAL / 2
    session.last_used_at = recent
    db.session.commit()
    stored = _stored_session(member_token).last_used_at

    assert _check(client, member_token).status_code == 204
    assert _stored_session(member_token).last_used_at == stored


def test_absolute_lifetime_still_applies_to_a_used_session(client, member_token):
    session = _stored_session(member_token)
    session.expires_at = _utcnow() - timedelta(minutes=1)
    db.session.commit()

    assert _check(client, member_token).status_code == 401
    assert _stored_session(member_token) is None


def test_idle_timeout_follows_the_setting(client, member_token, monkeypatch):
    monkeypatch.setitem(current_app.config, "SESSION_IDLE_TIMEOUT_DAYS", 2)
    session = _stored_session(member_token)
    session.last_used_at = _utcnow() - timedelta(days=3)
    db.session.commit()

    assert _check(client, member_token).status_code == 401


def test_end_other_sessions_keeps_only_the_current_one(client, member_token, admin_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    others = []
    for _ in range(2):
        other = Session.create_for_user(member, timedelta(days=1))
        others.append(TestAuth(session_id=other.cookie_value, csrf_token=other.csrf_token))
    db.session.commit()

    rv = client.post("/api/account/sessions/end-others", token=member_token)
    assert rv.status_code == 204, rv.text

    assert _check(client, member_token).status_code == 204
    for other in others:
        assert _check(client, other).status_code == 401
    db.session.expire_all()
    assert Session.query.filter_by(user_id=member.id).count() == 1
    # Other accounts keep their sessions.
    assert _check(client, admin_token).status_code == 204


def test_end_other_sessions_needs_a_session(client):
    rv = client.post("/api/account/sessions/end-others")
    assert rv.status_code == 401


def test_end_other_sessions_needs_the_csrf_token(client, member_token):
    rv = client.post("/api/account/sessions/end-others", token=member_token, headers={"X-CSRF-Token": "wrong"})
    assert rv.status_code == 401


def test_idle_timeout_defaults_to_14_days():
    assert current_app.config["SESSION_IDLE_TIMEOUT_DAYS"] == 14


def _valid_config(**overrides):
    config = dict(current_app.config)
    config.update(
        SUPERADMIN_EMAIL="superadmin@localcrag.invalid.org",
        SUPERADMIN_FIRSTNAME="Super",
        SUPERADMIN_LASTNAME="Admin",
    )
    config.update(overrides)
    return config


def test_idle_timeout_from_the_environment(monkeypatch):
    target = Flask("config-test")
    monkeypatch.setenv("SESSION_IDLE_TIMEOUT_DAYS", "7")
    overwrite_config_by_env_vars(target)
    config = _valid_config(SESSION_IDLE_TIMEOUT_DAYS=target.config["SESSION_IDLE_TIMEOUT_DAYS"])
    validate_config(config)
    assert config["SESSION_IDLE_TIMEOUT_DAYS"] == 7


@pytest.mark.parametrize("raw", ["0", "-3", "soon"])
def test_invalid_idle_timeout_is_rejected(raw):
    with pytest.raises(Exception, match="SESSION_IDLE_TIMEOUT_DAYS"):
        validate_config(_valid_config(SESSION_IDLE_TIMEOUT_DAYS=raw))
