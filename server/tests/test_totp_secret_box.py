"""Authenticator secrets are stored encrypted with TOTP_ENCRYPTION_KEY."""

from contextlib import contextmanager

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


@contextmanager
def _totp_key(value):
    original = current_app.config["TOTP_ENCRYPTION_KEY"]
    current_app.config["TOTP_ENCRYPTION_KEY"] = value
    try:
        yield
    finally:
        current_app.config["TOTP_ENCRYPTION_KEY"] = original


def _enable_totp_and_email_codes(client, token, mocker):
    secret = _enable_totp(client, token)
    codes = mocker.patch("util.two_factor.generate_numeric_code", return_value="222222")
    assert client.post("/api/account/two-factor/email", token=token).status_code == 200
    confirmed = client.post("/api/account/two-factor/email/confirm", json={"code": "222222"}, token=token)
    assert confirmed.json["totpEnabled"] is True
    assert confirmed.json["emailTwoFactorEnabled"] is True
    return secret, codes


@pytest.mark.parametrize("key", ["another-key-0123456789abcdef0123456789", ""])
def test_login_with_an_unreadable_secret_refuses_authenticator_codes_and_accepts_email_codes(
    client, admin_token, mocker, key
):
    secret, codes = _enable_totp_and_email_codes(client, admin_token, mocker)
    codes.return_value = "333333"

    with _totp_key(key):
        login = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
        challenge = login.json["challengeToken"]
        by_totp = client.post(
            "/api/login/two-factor", json={"challengeToken": challenge, "code": _totp(secret, step=1)}
        )
        assert by_totp.status_code == 401
        assert by_totp.json["message"] == ResponseMessage.TWO_FACTOR_CODE_INVALID.value

        assert client.post("/api/login/two-factor/email", json={"challengeToken": challenge}).status_code == 200
        wrong = client.post("/api/login/two-factor", json={"challengeToken": challenge, "code": "000000"})
        assert wrong.status_code == 401
        by_email = client.post("/api/login/two-factor", json={"challengeToken": challenge, "code": "333333"})
        assert by_email.status_code == 202


def test_login_with_an_unreadable_secret_and_no_email_codes_is_refused(client, admin_token):
    secret = _enable_totp(client, admin_token)

    with _totp_key("another-key-0123456789abcdef0123456789"):
        login = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
        refused = client.post(
            "/api/login/two-factor",
            json={"challengeToken": login.json["challengeToken"], "code": _totp(secret, step=1)},
        )

    assert refused.status_code == 401
    assert refused.json["message"] == ResponseMessage.TWO_FACTOR_CODE_INVALID.value


def test_step_up_with_an_unreadable_secret_refuses_authenticator_codes_and_accepts_email_codes(
    client, admin_token, mocker
):
    secret, codes = _enable_totp_and_email_codes(client, admin_token, mocker)
    codes.return_value = "444444"

    with _totp_key("another-key-0123456789abcdef0123456789"):
        # Turning the authenticator off still needs a code of that authenticator.
        refused = client.delete(
            "/api/account/two-factor/totp",
            json={"password": "admin", "currentCode": _totp(secret, step=1)},
            token=admin_token,
        )
        assert refused.status_code == 401
        assert refused.json["message"] == ResponseMessage.TWO_FACTOR_CODE_INVALID.value
        assert User.find_by_email("admin@localcrag.invalid.org").totp_secret is not None

        by_totp = client.delete(
            "/api/account/two-factor/email",
            json={"password": "admin", "secondFactorCode": _totp(secret, step=2)},
            token=admin_token,
        )
        assert by_totp.status_code == 401
        assert User.find_by_email("admin@localcrag.invalid.org").email_two_factor_enabled is True

        assert client.post("/api/account/two-factor/step-up/email", token=admin_token).status_code == 200
        by_email = client.delete(
            "/api/account/two-factor/email",
            json={"password": "admin", "secondFactorCode": "444444"},
            token=admin_token,
        )
        assert by_email.status_code == 200
        assert by_email.json["emailTwoFactorEnabled"] is False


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
