"""Authenticator secrets are stored encrypted with TOTP_ENCRYPTION_KEY."""

import pytest
from flask import current_app

from config.validate_config import validate_config
from messages.messages import ResponseMessage
from models.user import User
from tests.test_two_factor import _enable_totp, _totp
from util.totp_secret_box import PREFIX, open_totp_secret

pytestmark = pytest.mark.usefixtures("frozen_totp_clock")


def test_the_database_holds_no_readable_authenticator_secret(client, admin_token):
    secret = _enable_totp(client, admin_token)
    stored = User.find_by_email("admin@localcrag.invalid.org").totp_secret
    assert stored.startswith(PREFIX)
    assert secret not in stored
    assert open_totp_secret(stored) == secret

    login = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
    completed = client.post(
        "/api/login/two-factor",
        json={"challengeToken": login.json["challengeToken"], "code": _totp(secret, step=1)},
    )
    assert completed.status_code == 202


def test_a_different_key_cannot_read_the_secret(client, admin_token):
    _enable_totp(client, admin_token)
    stored = User.find_by_email("admin@localcrag.invalid.org").totp_secret
    original = current_app.config["TOTP_ENCRYPTION_KEY"]
    current_app.config["TOTP_ENCRYPTION_KEY"] = "another-key-0123456789abcdef0123456789"
    try:
        with pytest.raises(RuntimeError):
            open_totp_secret(stored)
    finally:
        current_app.config["TOTP_ENCRYPTION_KEY"] = original


def test_authenticator_setup_is_refused_without_a_key(client, admin_token):
    original = current_app.config["TOTP_ENCRYPTION_KEY"]
    current_app.config["TOTP_ENCRYPTION_KEY"] = ""
    try:
        refused = client.post("/api/account/two-factor/totp", json={"password": "admin"}, token=admin_token)
    finally:
        current_app.config["TOTP_ENCRYPTION_KEY"] = original
    assert refused.status_code == 400
    assert refused.json["message"] == ResponseMessage.TOTP_NOT_CONFIGURED.value
    assert User.find_by_email("admin@localcrag.invalid.org").totp_pending_secret is None


def test_short_keys_are_rejected_at_startup():
    config = dict(current_app.config)
    config["TOTP_ENCRYPTION_KEY"] = "too-short"
    with pytest.raises(Exception, match="TOTP_ENCRYPTION_KEY"):
        validate_config(config)
