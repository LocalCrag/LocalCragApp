from datetime import datetime
from email import message_from_string
from uuid import uuid4

import pytest
import pytz

from app import app
from extensions import db
from i18n.credential_change_notice_mail import credential_change_notice_mail
from models.user import User
from tests.test_passkey_resources import (
    ORIGIN,
    _activate_passkey,
    _passkey_for,
    _session_auth,
    _signup_passkey,
)
from tests.test_two_factor import _enable_totp, _forget_used_totp_codes, _totp
from util.email import CREDENTIAL_CHANGES, send_credential_change_notice
from util.token_hash import hash_token

pytestmark = pytest.mark.usefixtures("frozen_totp_clock")

ADMIN = "admin@localcrag.invalid.org"


@pytest.fixture
def notices(mocker):
    """Records the credential changes a notice was sent for, as (email, change) pairs."""
    sent = []
    # The resources may pass a request-bound proxy, so read the address while the request runs.
    mocker.patch(
        "util.email.send_credential_change_notice", side_effect=lambda user, change: sent.append((user.email, change))
    )
    return lambda: list(sent)


def _sent_mails(smtp_mock):
    calls = smtp_mock.return_value.__enter__.return_value.sendmail.call_args_list
    return [message_from_string(call.args[2]) for call in calls]


def _html(mail) -> str:
    part = mail.get_payload()[0]
    return part.get_payload(decode=True).decode(part.get_content_charset() or "utf-8")


def test_every_change_has_a_text_in_every_language():
    for locale, texts in credential_change_notice_mail.items():
        for change in CREDENTIAL_CHANGES:
            assert texts[f"change_{change}"], (locale, change)


@pytest.mark.parametrize("language", ["de", "en", "fr", "it", "nl"])
def test_notice_mail_names_the_change_and_links_to_password_reset(client, smtp_mock, language):
    user = User.find_by_email("member@localcrag.invalid.org")
    user.account_settings.language = language
    db.session.commit()

    send_credential_change_notice(user, "passkey_added")

    [mail] = _sent_mails(smtp_mock)
    assert mail["To"] == user.email
    texts = credential_change_notice_mail[language]
    assert "{instance_name}" not in mail["Subject"]
    html = _html(mail)
    change_text = texts["change_passkey_added"].split("{instance_name}")[-1]
    assert change_text.replace("'", "&#39;") in html
    assert texts["reset_password"] in html
    assert "/forgot-password" in html


def test_unknown_change_is_rejected(client):
    with pytest.raises(ValueError):
        send_credential_change_notice(User.find_by_email(ADMIN), "something_else")


def test_changing_the_password_sends_a_notice(client, member_token, notices):
    rv = client.put(
        "/api/change-password", token=member_token, json={"oldPassword": "member", "newPassword": "Harbor-Lantern-47"}
    )
    assert rv.status_code == 201
    assert notices() == [("member@localcrag.invalid.org", "password_changed")]


def test_a_refused_password_change_sends_no_notice(client, member_token, notices):
    rv = client.put(
        "/api/change-password", token=member_token, json={"oldPassword": "wrong", "newPassword": "Harbor-Lantern-47"}
    )
    assert rv.status_code == 401
    assert notices() == []


def test_a_failing_notice_does_not_undo_the_password_change(client, member_token, mocker, caplog):
    mocker.patch("util.email.send_credential_change_notice", side_effect=RuntimeError("template broke"))
    # app.logger does not propagate; attach caplog's handler directly.
    app.logger.addHandler(caplog.handler)
    try:
        rv = client.put(
            "/api/change-password",
            token=member_token,
            json={"oldPassword": "member", "newPassword": "Harbor-Lantern-47"},
        )
    finally:
        app.logger.removeHandler(caplog.handler)
    assert rv.status_code == 201
    assert User.verify_hash("Harbor-Lantern-47", User.find_by_email("member@localcrag.invalid.org").password)
    assert "Failed to send a credential change notice" in caplog.text


def test_passkey_only_account_password_and_passkey_changes_send_notices(client, notices):
    email = "notice-passkey-only@localcrag.invalid.org"
    authenticator, activation_hash = _signup_passkey(client, email)
    user = _activate_passkey(client, email, authenticator, activation_hash)
    auth = _session_auth(user)

    options = client.post("/api/passkeys/login/options", json={})
    set_password = client.put(
        "/api/change-password",
        json={
            "newPassword": "Harbor-Lantern-47",
            "stepUpCredential": authenticator.authentication_credential(options.json, ORIGIN),
        },
        token=auth,
    )
    assert set_password.status_code == 201
    removed = client.delete("/api/account/password", json={"password": "Harbor-Lantern-47"}, token=auth)
    assert removed.status_code == 200

    assert notices() == [(email, "password_set"), (email, "password_removed")]


def test_adding_and_removing_a_passkey_sends_notices(client, admin_token, notices):
    user = User.find_by_email(ADMIN)
    options = client.post("/api/passkeys/register/options", json={"password": "admin"}, token=admin_token)
    credential = _passkey_for(user).registration_credential(options.json, ORIGIN)
    registered = client.post(
        "/api/passkeys/register/verify",
        json={"credential": credential, "name": "Laptop", "password": "admin"},
        token=admin_token,
    )
    assert registered.status_code == 201
    refused = client.delete(f"/api/passkeys/{registered.json['id']}", json={"password": "wrong"}, token=admin_token)
    assert refused.status_code == 401
    deleted = client.delete(f"/api/passkeys/{registered.json['id']}", json={"password": "admin"}, token=admin_token)
    assert deleted.status_code == 204

    assert notices() == [(ADMIN, "passkey_added"), (ADMIN, "passkey_removed")]


def test_authenticator_changes_send_notices(client, admin_token, notices):
    secret = _enable_totp(client, admin_token)

    _forget_used_totp_codes()
    started = client.post(
        "/api/account/two-factor/totp", json={"password": "admin", "currentCode": _totp(secret)}, token=admin_token
    )
    new_secret = started.json["secret"]
    replaced = client.post(
        "/api/account/two-factor/totp/confirm",
        json={"code": _totp(new_secret), "password": "admin", "currentCode": _totp(secret, step=1)},
        token=admin_token,
    )
    assert replaced.status_code == 200

    _forget_used_totp_codes()
    disabled = client.delete(
        "/api/account/two-factor/totp",
        json={"password": "admin", "currentCode": _totp(new_secret)},
        token=admin_token,
    )
    assert disabled.status_code == 200

    assert notices() == [
        (ADMIN, "authenticator_enabled"),
        (ADMIN, "authenticator_replaced"),
        (ADMIN, "authenticator_disabled"),
    ]


def test_admin_clearing_an_authenticator_sends_a_notice(client, admin_token, user_token, notices):
    _enable_totp(client, user_token, "user")
    user = User.find_by_email("user@localcrag.invalid.org")
    cleared = client.delete(f"/api/users/{user.id}/authenticator", token=admin_token)
    assert cleared.status_code == 200
    again = client.delete(f"/api/users/{user.id}/authenticator", token=admin_token)
    assert again.status_code == 200

    # Clearing an account that has no authenticator changes nothing and sends nothing.
    assert notices() == [(user.email, "authenticator_enabled"), (user.email, "authenticator_cleared")]


def test_email_code_changes_send_notices(client, admin_token, mocker, notices):
    codes = mocker.patch("util.two_factor.generate_numeric_code", return_value="654321")
    assert client.post("/api/account/two-factor/email", token=admin_token).status_code == 200
    wrong = client.post("/api/account/two-factor/email/confirm", json={"code": "000000"}, token=admin_token)
    assert wrong.status_code == 400
    assert notices() == []
    confirmed = client.post("/api/account/two-factor/email/confirm", json={"code": "654321"}, token=admin_token)
    assert confirmed.status_code == 200

    codes.return_value = "222222"
    assert client.post("/api/account/two-factor/step-up/email", token=admin_token).status_code == 200
    disabled = client.delete(
        "/api/account/two-factor/email", json={"password": "admin", "secondFactorCode": "222222"}, token=admin_token
    )
    assert disabled.status_code == 200

    assert notices() == [(ADMIN, "email_codes_enabled"), (ADMIN, "email_codes_disabled")]


def _issue_reset_link(email: str) -> str:
    user = User.find_by_email(email)
    token = str(uuid4())
    user.reset_password_hash = hash_token(token)
    user.reset_password_hash_created = datetime.now(pytz.utc)
    db.session.add(user)
    db.session.commit()
    return token


def test_password_reset_sends_a_notice(client, notices):
    token = _issue_reset_link("member@localcrag.invalid.org")
    reset = client.post("/api/reset-password", json={"resetPasswordHash": token, "newPassword": "Harbor-Lantern-47"})
    assert reset.status_code == 202
    assert notices() == [("member@localcrag.invalid.org", "password_reset")]


def test_password_reset_with_email_codes_sends_the_notice_once_the_code_matches(client, admin_token, mocker, notices):
    mocker.patch("util.two_factor.generate_numeric_code", return_value="444444")
    assert client.post("/api/account/two-factor/email", token=admin_token).status_code == 200
    assert client.post("/api/account/two-factor/email/confirm", json={"code": "444444"}, token=admin_token)
    token = _issue_reset_link(ADMIN)

    mocker.patch("util.two_factor.generate_numeric_code", return_value="555555")
    reset = client.post("/api/reset-password", json={"resetPasswordHash": token, "newPassword": "Harbor-Lantern-47"})
    assert reset.status_code == 202
    assert reset.json["message"] == "LOGIN_TWO_FACTOR_REQUIRED"
    assert notices() == [(ADMIN, "email_codes_enabled")]

    completed = client.post(
        "/api/login/two-factor", json={"challengeToken": reset.json["challengeToken"], "code": "555555"}
    )
    assert completed.status_code == 202
    assert notices() == [(ADMIN, "email_codes_enabled"), (ADMIN, "password_reset")]


def test_a_two_factor_login_sends_no_notice(client, admin_token, notices):
    secret = _enable_totp(client, admin_token)
    logged_in = client.post("/api/login", json={"email": ADMIN, "password": "admin"})
    completed = client.post(
        "/api/login/two-factor",
        json={"challengeToken": logged_in.json["challengeToken"], "code": _totp(secret, step=1)},
    )
    assert completed.status_code == 202
    assert notices() == [(ADMIN, "authenticator_enabled")]
