import hashlib
from datetime import datetime, timedelta
from types import SimpleNamespace
from uuid import uuid4

import pytest
import pytz
from webauthn.helpers.encode_cbor import encode_cbor

from extensions import db
from messages.messages import ResponseMessage
from models.passkey_credential import PasskeyCredential
from models.session import Session
from models.user import User
from models.webauthn_challenge import WebAuthnChallenge
from tests.link_tokens import set_activation_token
from tests.virtual_passkey import VirtualPasskey
from util.token_hash import hash_token

ORIGIN = "http://localhost:4200"


def _passkey_for(user: User) -> VirtualPasskey:
    from webauthn.helpers.bytes_to_base64url import bytes_to_base64url

    from util.webauthn_passkeys import user_handle

    return VirtualPasskey(bytes_to_base64url(user_handle(user)))


def test_register_passkey_requires_session(client):
    rv = client.post("/api/passkeys/register/options", json={})
    assert rv.status_code == 401


def test_register_list_login_and_delete_passkey(client, admin_token, user_token):
    user = User.find_by_email("admin@localcrag.invalid.org")

    missing_password = client.post("/api/passkeys/register/options", json={}, token=admin_token)
    assert missing_password.status_code == 401
    assert missing_password.json["message"] == "OLD_PASSWORD_INCORRECT"

    options = client.post("/api/passkeys/register/options", json={"password": "admin"}, token=admin_token)
    assert options.status_code == 200
    assert options.json["rp"]["id"] == "localhost"
    assert not options.json.get("excludeCredentials")

    authenticator = _passkey_for(user)
    credential = authenticator.registration_credential(options.json, ORIGIN)
    missing_proof = client.post(
        "/api/passkeys/register/verify",
        json={"credential": credential, "name": "Laptop"},
        token=admin_token,
    )
    assert missing_proof.status_code == 401
    registered = client.post(
        "/api/passkeys/register/verify",
        json={"credential": credential, "name": "Laptop", "password": "admin"},
        token=admin_token,
    )
    assert registered.status_code == 201
    assert registered.json["name"] == "Laptop"
    passkey_id = registered.json["id"]

    listed = client.get("/api/passkeys", token=admin_token)
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json] == [passkey_id]
    assert WebAuthnChallenge.query.count() == 0

    login_options = client.post("/api/passkeys/login/options", json={})
    assert login_options.status_code == 200
    assert not login_options.json.get("allowCredentials")
    assertion = authenticator.authentication_credential(login_options.json, ORIGIN)
    logged_in = client.post("/api/passkeys/login/verify", json={"credential": assertion})
    assert logged_in.status_code == 202
    assert logged_in.json["message"] == "LOGIN_SUCCESS"
    assert logged_in.json["user"]["email"] == user.email
    assert "lc_session=" in logged_in.headers.get("Set-Cookie", "")
    assert User.find_by_email(user.email).activated is True
    assert PasskeyCredential.query.filter_by(id=passkey_id).one().sign_count == 1

    replay = client.post("/api/passkeys/login/verify", json={"credential": assertion})
    assert replay.status_code == 401

    second_options = client.post("/api/passkeys/login/options", json={})
    cloned = authenticator.authentication_credential(second_options.json, ORIGIN, sign_count=1)
    cloned_login = client.post("/api/passkeys/login/verify", json={"credential": cloned})
    assert cloned_login.status_code == 401

    fresh_options = client.post("/api/passkeys/login/options", json={})
    fresh = authenticator.authentication_credential(fresh_options.json, ORIGIN)
    fresh_login = client.post("/api/passkeys/login/verify", json={"credential": fresh})
    assert fresh_login.status_code == 202
    assert PasskeyCredential.query.filter_by(id=passkey_id).one().sign_count == 2

    wrong_origin_options = client.post("/api/passkeys/login/options", json={})
    wrong_origin = authenticator.authentication_credential(wrong_origin_options.json, "http://evil.example")
    rejected = client.post("/api/passkeys/login/verify", json={"credential": wrong_origin})
    assert rejected.status_code == 401

    hidden = client.delete(f"/api/passkeys/{passkey_id}", token=user_token)
    assert hidden.status_code == 404
    assert PasskeyCredential.query.filter_by(id=passkey_id).count() == 1

    no_proof = client.delete(f"/api/passkeys/{passkey_id}", token=admin_token)
    assert no_proof.status_code == 401
    assert no_proof.json["message"] == "OLD_PASSWORD_INCORRECT"
    wrong_password = client.delete(f"/api/passkeys/{passkey_id}", json={"password": "wrong"}, token=admin_token)
    assert wrong_password.status_code == 401
    assert PasskeyCredential.query.filter_by(id=passkey_id).count() == 1

    deleted = client.delete(f"/api/passkeys/{passkey_id}", json={"password": "admin"}, token=admin_token)
    assert deleted.status_code == 204
    assert PasskeyCredential.query.count() == 0

    after_delete_options = client.post("/api/passkeys/login/options", json={})
    after_delete = authenticator.authentication_credential(after_delete_options.json, ORIGIN)
    denied = client.post("/api/passkeys/login/verify", json={"credential": after_delete})
    assert denied.status_code == 401


def _session_auth(user: User):
    """A signed-in browser for user. Only the session hash is stored, so the cookie comes from a new session."""
    row = Session.create_for_user(user, timedelta(days=1))
    db.session.commit()
    return SimpleNamespace(session_id=row.cookie_value, csrf_token=row.csrf_token)


def _signup_passkey(client, email: str):
    """Creates an inactive passkey account and returns the authenticator and activation hash."""
    options = client.post(
        "/api/passkeys/signup/options",
        json={"firstname": "Ada", "lastname": "Lovelace", "email": email},
    )
    assert options.status_code == 200
    authenticator = VirtualPasskey(options.json["user"]["id"])
    created = client.post(
        "/api/passkeys/signup/verify",
        json={"credential": authenticator.registration_credential(options.json, ORIGIN), "name": "Phone"},
    )
    assert created.status_code == 200
    assert created.json == {"message": ResponseMessage.REGISTRATION_NOTICE.value}
    assert "lc_session=" not in created.headers.get("Set-Cookie", "")
    user = User.find_by_email(email)
    assert user.password is None
    assert user.activated is False
    assert user.activation_hash is not None
    return authenticator, set_activation_token(user)


def _activate_passkey(client, email: str, authenticator: VirtualPasskey, activation_hash: str):
    denied = client.post("/api/passkeys/login/options", json={})
    assertion = authenticator.authentication_credential(denied.json, ORIGIN)
    blocked = client.post("/api/passkeys/login/verify", json={"credential": assertion})
    assert blocked.status_code == 401
    assert blocked.json["message"] == ResponseMessage.USER_NOT_ACTIVATED.value
    assert User.find_by_email(email).activated is False

    details = client.post("/api/activate-account/details", json={"activationHash": activation_hash})
    assert details.status_code == 200
    assert details.json == {"hasPassword": False}
    assert "email" not in details.json

    missing_passkey = client.post(
        "/api/activate-account",
        json={"activationHash": activation_hash, "email": email},
    )
    assert missing_passkey.status_code == 401
    assert User.find_by_email(email).activated is False

    login_options = client.post("/api/passkeys/login/options", json={})
    activated = client.post(
        "/api/activate-account",
        json={
            "activationHash": activation_hash,
            "email": email,
            "credential": authenticator.authentication_credential(login_options.json, ORIGIN),
        },
    )
    assert activated.status_code == 202
    assert activated.json["message"] == ResponseMessage.LOGIN_SUCCESS.value
    assert activated.json["user"]["hasPassword"] is False
    assert "lc_session=" in activated.headers.get("Set-Cookie", "")
    user = User.find_by_email(email)
    assert user.activated is True
    assert user.activation_hash is None
    return user


def test_passkey_only_account_rename_and_password(client, admin_token):
    denied = client.put("/api/change-password", json={"newPassword": "whatever1"}, token=admin_token)
    assert denied.status_code == 401

    email = "passkey-only@localcrag.invalid.org"
    before = User.query.count()
    authenticator, activation_hash = _signup_passkey(client, email)
    assert User.query.count() == before + 1

    user = _activate_passkey(client, email, authenticator, activation_hash)
    auth = _session_auth(user)

    password_login = client.post("/api/login", json={"email": email, "password": "not-a-password"})
    assert password_login.status_code == 401

    login_options = client.post("/api/passkeys/login/options", json={})
    assertion = authenticator.authentication_credential(login_options.json, ORIGIN)
    logged_in = client.post("/api/passkeys/login/verify", json={"credential": assertion})
    assert logged_in.status_code == 202

    passkey_id = PasskeyCredential.query.filter_by(user_id=user.id).one().id
    renamed = client.patch(f"/api/passkeys/{passkey_id}", json={"name": "  Phone key  "}, token=auth)
    assert renamed.status_code == 200
    assert renamed.json["name"] == "Phone key"
    hidden = client.patch(f"/api/passkeys/{passkey_id}", json={"name": "Nope"}, token=admin_token)
    assert hidden.status_code == 404

    blocked = client.delete(f"/api/passkeys/{passkey_id}", token=auth)
    assert blocked.status_code == 400
    assert blocked.json["message"] == "CANNOT_REMOVE_LAST_PASSKEY"

    login_options = client.post("/api/passkeys/login/options", json={})
    step_up = authenticator.authentication_credential(login_options.json, ORIGIN)
    changed = client.put(
        "/api/change-password",
        json={"newPassword": "Harbor-Lantern-47", "stepUpCredential": step_up},
        token=auth,
    )
    assert changed.status_code == 201
    assert User.find_by_email(email).password is not None
    with_password = client.post("/api/login", json={"email": email, "password": "Harbor-Lantern-47"})
    assert with_password.status_code == 202
    assert with_password.json["user"]["hasPassword"] is True

    other_browser = _session_auth(user)
    no_proof = client.delete("/api/account/password", token=auth)
    assert no_proof.status_code == 401
    assert no_proof.json["message"] == "OLD_PASSWORD_INCORRECT"
    wrong_password = client.delete("/api/account/password", json={"password": "wrong"}, token=auth)
    assert wrong_password.status_code == 401
    assert User.find_by_email(email).password is not None
    still_signed_in = client.get("/api/passkeys", token=other_browser)
    assert still_signed_in.status_code == 200

    removed = client.delete("/api/account/password", json={"password": "Harbor-Lantern-47"}, token=auth)
    assert removed.status_code == 200
    assert removed.json["hasPassword"] is False
    assert User.find_by_email(email).password is None
    denied_again = client.post("/api/login", json={"email": email, "password": "Harbor-Lantern-47"})
    assert denied_again.status_code == 401

    login_options = client.post("/api/passkeys/login/options", json={})
    step_up = authenticator.authentication_credential(login_options.json, ORIGIN)
    restored = client.put(
        "/api/change-password",
        json={"newPassword": "another-password", "stepUpCredential": step_up},
        token=auth,
    )
    assert restored.status_code == 201
    deleted = client.delete(f"/api/passkeys/{passkey_id}", json={"password": "another-password"}, token=auth)
    assert deleted.status_code == 204
    keep_password = client.delete("/api/account/password", token=auth)
    assert keep_password.status_code == 400
    assert keep_password.json["message"] == "CANNOT_REMOVE_PASSWORD"


def test_passkey_only_account_needs_an_existing_passkey_to_add_another(client):
    email = "second-passkey@localcrag.invalid.org"
    authenticator, activation_hash = _signup_passkey(client, email)
    user = _activate_passkey(client, email, authenticator, activation_hash)
    auth = _session_auth(user)

    options = client.post("/api/passkeys/register/options", json={}, token=auth)
    assert options.status_code == 200
    second = VirtualPasskey(options.json["user"]["id"])
    credential = second.registration_credential(options.json, ORIGIN)
    denied = client.post(
        "/api/passkeys/register/verify",
        json={"credential": credential, "name": "Tablet"},
        token=auth,
    )
    assert denied.status_code == 401
    assert PasskeyCredential.query.filter_by(user_id=user.id).count() == 1

    login_options = client.post("/api/passkeys/login/options", json={})
    step_up = authenticator.authentication_credential(login_options.json, ORIGIN)
    registered = client.post(
        "/api/passkeys/register/verify",
        json={"credential": credential, "name": "Tablet", "stepUpCredential": step_up},
        token=auth,
    )
    assert registered.status_code == 201
    assert PasskeyCredential.query.filter_by(user_id=user.id).count() == 2

    first_id = (
        PasskeyCredential.query.filter(
            PasskeyCredential.user_id == user.id, PasskeyCredential.id != registered.json["id"]
        )
        .one()
        .id
    )
    no_proof = client.delete(f"/api/passkeys/{first_id}", token=auth)
    assert no_proof.status_code == 401
    assert PasskeyCredential.query.filter_by(user_id=user.id).count() == 2

    login_options = client.post("/api/passkeys/login/options", json={})
    step_up = second.authentication_credential(login_options.json, ORIGIN)
    deleted = client.delete(f"/api/passkeys/{first_id}", json={"stepUpCredential": step_up}, token=auth)
    assert deleted.status_code == 204
    assert PasskeyCredential.query.filter_by(user_id=user.id).count() == 1


def test_password_reset_deletes_passkeys(client):
    email = "reset-passkey@localcrag.invalid.org"
    authenticator, activation_hash = _signup_passkey(client, email)
    user = _activate_passkey(client, email, authenticator, activation_hash)
    assert PasskeyCredential.query.filter_by(user_id=user.id).count() == 1

    reset_hash = uuid4()
    user.reset_password_hash = hash_token(reset_hash)
    user.reset_password_hash_created = datetime.now(pytz.utc)
    db.session.add(user)
    db.session.commit()

    reset = client.post(
        "/api/reset-password",
        json={"resetPasswordHash": str(reset_hash), "newPassword": "Harbor-Lantern-47"},
    )
    assert reset.status_code == 202
    assert PasskeyCredential.query.filter_by(user_id=user.id).count() == 0

    login_options = client.post("/api/passkeys/login/options", json={})
    assertion = authenticator.authentication_credential(login_options.json, ORIGIN)
    denied = client.post("/api/passkeys/login/verify", json={"credential": assertion})
    assert denied.status_code == 401

    password_login = client.post("/api/login", json={"email": email, "password": "Harbor-Lantern-47"})
    assert password_login.status_code == 202
    assert password_login.json["user"]["hasPassword"] is True


def test_passkey_signup_replaces_an_unactivated_account(client, smtp_mock):
    email = "passkey-squatted@example.com"
    squatter_authenticator, squatter_hash = _signup_passkey(client, email)
    squatter = User.find_by_email(email)
    squatter_id = squatter.id
    db.session.expire_all()

    owner_authenticator, owner_hash = _signup_passkey(client, email)
    db.session.expire_all()
    owner = User.find_by_email(email)
    assert owner.id != squatter_id
    assert db.session.get(User, squatter_id) is None
    assert PasskeyCredential.query.filter_by(user_id=squatter_id).count() == 0
    assert User.query.filter_by(email=email).count() == 1

    # The squatter's passkey and link are gone with the old account.
    options = client.post("/api/passkeys/login/options", json={})
    stale = client.post(
        "/api/passkeys/login/verify",
        json={"credential": squatter_authenticator.authentication_credential(options.json, ORIGIN)},
    )
    assert stale.status_code == 401
    assert client.post("/api/activate-account/details", json={"activationHash": squatter_hash}).status_code == 401

    activated = _activate_passkey(client, email, owner_authenticator, owner_hash)
    assert activated.id == owner.id


def test_password_signup_replaces_an_unactivated_passkey_account(client, smtp_mock):
    email = "mixed-squatted@example.com"
    _signup_passkey(client, email)
    squatter_id = User.find_by_email(email).id
    db.session.expire_all()

    rv = client.post(
        "/api/users",
        json={"firstname": "Owner", "lastname": "Test", "email": email, "password": "owner-password-1"},
    )
    assert rv.status_code == 200
    db.session.expire_all()
    owner = User.find_by_email(email)
    assert owner.id != squatter_id
    assert owner.password is not None
    assert PasskeyCredential.query.filter_by(user_id=squatter_id).count() == 0


def test_passkey_only_account_needs_a_passkey_for_sensitive_changes(client, mocker):
    email = "step-up-only@localcrag.invalid.org"
    authenticator, activation_hash = _signup_passkey(client, email)
    user = _activate_passkey(client, email, authenticator, activation_hash)
    auth = _session_auth(user)

    def step_up():
        options = client.post("/api/passkeys/login/options", json={})
        return authenticator.authentication_credential(options.json, ORIGIN)

    mocker.patch("util.two_factor.generate_numeric_code", return_value="654321")
    assert client.post("/api/account/two-factor/email", token=auth).status_code == 200
    confirmed = client.post("/api/account/two-factor/email/confirm", json={"code": "654321"}, token=auth)
    assert confirmed.json["emailTwoFactorEnabled"] is True

    # A stolen session alone can no longer set a password, turn 2FA off or delete the account.
    set_password = client.put("/api/change-password", json={"newPassword": "Harbor-Lantern-47"}, token=auth)
    assert set_password.status_code == 401
    assert client.delete("/api/account/two-factor/email", json={}, token=auth).status_code == 401
    assert client.delete("/api/account/two-factor/totp", json={}, token=auth).status_code == 401
    assert client.delete("/api/account/delete-own-user", json={}, token=auth).status_code == 401
    db.session.expire_all()
    user = User.find_by_email(email)
    assert user.password is None
    assert user.email_two_factor_enabled is True

    disabled = client.delete("/api/account/two-factor/email", json={"stepUpCredential": step_up()}, token=auth)
    assert disabled.status_code == 200
    assert disabled.json["emailTwoFactorEnabled"] is False

    deleted = client.delete("/api/account/delete-own-user", json={"stepUpCredential": step_up()}, token=auth)
    assert deleted.status_code == 204
    assert User.find_by_email(email) is None


def test_passkey_signup_options_do_not_reveal_existing_accounts(client, monkeypatch):
    mailed = []
    monkeypatch.setattr("util.webauthn_passkeys.send_registration_attempt_email", mailed.append)
    admin = User.find_by_email("admin@localcrag.invalid.org")

    new = client.post(
        "/api/passkeys/signup/options",
        json={"firstname": "Ada", "lastname": "Lovelace", "email": "nobody-yet@localcrag.invalid.org"},
    )
    existing = client.post(
        "/api/passkeys/signup/options",
        json={"firstname": "Ada", "lastname": "Lovelace", "email": "admin@localcrag.invalid.org"},
    )
    assert new.status_code == existing.status_code == 200
    assert set(new.json) == set(existing.json)
    assert existing.json["user"]["name"] == "admin@localcrag.invalid.org"
    assert mailed == []

    authenticator = VirtualPasskey(existing.json["user"]["id"])
    verified = client.post(
        "/api/passkeys/signup/verify",
        json={"credential": authenticator.registration_credential(existing.json, ORIGIN), "name": "Phone"},
    )
    assert verified.status_code == 200
    assert verified.json == {"message": ResponseMessage.REGISTRATION_NOTICE.value}
    assert [user.id for user in mailed] == [admin.id]
    assert User.query.filter_by(email="admin@localcrag.invalid.org").count() == 1
    assert PasskeyCredential.query.filter_by(user_id=admin.id).count() == 0


def test_passkey_options_require_user_verification(client, admin_token):
    registration = client.post("/api/passkeys/register/options", json={"password": "admin"}, token=admin_token)
    assert registration.json["authenticatorSelection"]["userVerification"] == "required"
    signup = client.post(
        "/api/passkeys/signup/options",
        json={"firstname": "Ada", "lastname": "Lovelace", "email": "uv-options@localcrag.invalid.org"},
    )
    assert signup.json["authenticatorSelection"]["userVerification"] == "required"
    login = client.post("/api/passkeys/login/options", json={})
    assert login.json["userVerification"] == "required"


def test_passkey_login_rejects_assertion_without_user_verification(client, admin_token):
    user = User.find_by_email("admin@localcrag.invalid.org")
    authenticator = _passkey_for(user)
    options = client.post("/api/passkeys/register/options", json={"password": "admin"}, token=admin_token)
    registered = client.post(
        "/api/passkeys/register/verify",
        json={
            "credential": authenticator.registration_credential(options.json, ORIGIN),
            "name": "Key",
            "password": "admin",
        },
        token=admin_token,
    )
    assert registered.status_code == 201

    authenticator.user_verified = False
    login_options = client.post("/api/passkeys/login/options", json={})
    unverified = authenticator.authentication_credential(login_options.json, ORIGIN)
    rejected = client.post("/api/passkeys/login/verify", json={"credential": unverified})
    assert rejected.status_code == 401
    assert "lc_session=" not in rejected.headers.get("Set-Cookie", "")
    assert PasskeyCredential.query.filter_by(id=registered.json["id"]).one().sign_count == 0

    authenticator.user_verified = True
    verified_options = client.post("/api/passkeys/login/options", json={})
    verified = authenticator.authentication_credential(verified_options.json, ORIGIN)
    accepted = client.post("/api/passkeys/login/verify", json={"credential": verified})
    assert accepted.status_code == 202


def test_passkey_registration_rejects_authenticator_without_user_verification(client, admin_token):
    user = User.find_by_email("admin@localcrag.invalid.org")
    authenticator = VirtualPasskey(_passkey_for(user).user_handle, user_verified=False)
    options = client.post("/api/passkeys/register/options", json={"password": "admin"}, token=admin_token)
    rejected = client.post(
        "/api/passkeys/register/verify",
        json={
            "credential": authenticator.registration_credential(options.json, ORIGIN),
            "name": "Key",
            "password": "admin",
        },
        token=admin_token,
    )
    assert rejected.status_code == 401
    assert PasskeyCredential.query.count() == 0


def test_passkey_signup_rejects_authenticator_without_user_verification(client):
    options = client.post(
        "/api/passkeys/signup/options",
        json={"firstname": "Ada", "lastname": "Lovelace", "email": "uv-signup@localcrag.invalid.org"},
    )
    authenticator = VirtualPasskey(options.json["user"]["id"], user_verified=False)
    rejected = client.post(
        "/api/passkeys/signup/verify",
        json={"credential": authenticator.registration_credential(options.json, ORIGIN), "name": "Phone"},
    )
    assert rejected.status_code == 401
    assert User.find_by_email("uv-signup@localcrag.invalid.org") is None


def test_passkey_login_options_are_rate_limited(client):
    from flask import current_app

    from resources.passkey_resources import PASSKEY_LOGIN_OPTIONS_MAX
    from util.rate_limit import reset_mail_rate_limits

    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        for _ in range(PASSKEY_LOGIN_OPTIONS_MAX):
            assert client.post("/api/passkeys/login/options", json={}).status_code == 200
        challenges = WebAuthnChallenge.query.count()
        limited = client.post("/api/passkeys/login/options", json={})
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
        assert WebAuthnChallenge.query.count() == challenges
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_passkey_login_verify_is_rate_limited(client):
    from flask import current_app

    from resources.passkey_resources import PASSKEY_LOGIN_VERIFY_MAX
    from util.rate_limit import reset_mail_rate_limits

    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        for _ in range(PASSKEY_LOGIN_VERIFY_MAX):
            rv = client.post("/api/passkeys/login/verify", json={"credential": {}})
            assert rv.status_code != 429
        limited = client.post("/api/passkeys/login/verify", json={"credential": {}})
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_login_options_purge_expired_challenges(client):
    expired = WebAuthnChallenge(
        id=WebAuthnChallenge.generate_id(),
        challenge=b"expired-login-challenge",
        kind="authentication",
        expires_at=datetime.now(pytz.utc) - timedelta(minutes=1),
    )
    db.session.add(expired)
    db.session.commit()

    assert client.post("/api/passkeys/login/options", json={}).status_code == 200
    assert WebAuthnChallenge.query.filter_by(challenge=b"expired-login-challenge").count() == 0


def _passkey_login(client, authenticator: VirtualPasskey):
    options = client.post("/api/passkeys/login/options", json={})
    assertion = authenticator.authentication_credential(options.json, ORIGIN)
    return client.post("/api/passkeys/login/verify", json={"credential": assertion})


def test_resent_invite_drops_a_passkey_registered_by_someone_else(client, admin_token, smtp_mock, mocker):
    email = "victim-invite@example.com"
    attacker_authenticator, _ = _signup_passkey(client, email)
    victim = User.find_by_email(email)
    victim_id = victim.id
    assert PasskeyCredential.query.filter_by(user_id=victim_id).count() == 1

    # Whatever else got attached to the account before activation goes as well.
    victim.totp_secret = "planted"
    victim.totp_pending_secret = "planted"
    victim.email_two_factor_enabled = True
    db.session.add(victim)
    db.session.add(
        WebAuthnChallenge(
            id=WebAuthnChallenge.generate_id(),
            challenge=b"pending-challenge",
            user_id=victim_id,
            kind="authentication",
            expires_at=datetime.now(pytz.utc) + timedelta(minutes=5),
        )
    )
    db.session.commit()

    mocker.patch("resources.user_resources.generate_password", return_value="Mailed-Password-93")
    resent = client.put(f"/api/users/{victim_id}/resend-user-create-mail", token=admin_token)
    assert resent.status_code == 200
    db.session.expire_all()
    victim = db.session.get(User, victim_id)
    assert PasskeyCredential.query.filter_by(user_id=victim_id).count() == 0
    assert WebAuthnChallenge.query.filter_by(user_id=victim_id).count() == 0
    assert victim.totp_secret is None
    assert victim.totp_pending_secret is None
    assert victim.email_two_factor_enabled is False

    activation_hash = set_activation_token(victim)
    activated = client.post(
        "/api/activate-account",
        json={"activationHash": activation_hash, "email": email, "password": "Mailed-Password-93"},
    )
    assert activated.status_code == 202
    assert activated.json["message"] == ResponseMessage.LOGIN_SUCCESS.value

    denied = _passkey_login(client, attacker_authenticator)
    assert denied.status_code == 401
    assert User.find_by_email(email).activated is True


def test_password_activation_drops_passkeys_registered_before_activation(client):
    email = "password-activation@example.com"
    attacker_authenticator, activation_hash = _signup_passkey(client, email)
    user = User.find_by_email(email)
    user.password = User.generate_hash("Owner-Password-58")
    db.session.add(user)
    db.session.commit()

    wrong_password = client.post(
        "/api/activate-account",
        json={"activationHash": activation_hash, "email": email, "password": "not-it"},
    )
    assert wrong_password.status_code == 401
    assert PasskeyCredential.query.filter_by(user_id=user.id).count() == 1

    activated = client.post(
        "/api/activate-account",
        json={"activationHash": activation_hash, "email": email, "password": "Owner-Password-58"},
    )
    assert activated.status_code == 202
    assert PasskeyCredential.query.filter_by(user_id=user.id).count() == 0
    assert _passkey_login(client, attacker_authenticator).status_code == 401


def test_passkey_activation_keeps_the_passkey(client):
    email = "passkey-activation-keeps@example.com"
    authenticator, activation_hash = _signup_passkey(client, email)
    user = _activate_passkey(client, email, authenticator, activation_hash)
    assert PasskeyCredential.query.filter_by(user_id=user.id).count() == 1
    assert _passkey_login(client, authenticator).status_code == 202


def test_adding_a_passkey_ends_other_sessions(client, admin_token):
    user = User.find_by_email("admin@localcrag.invalid.org")
    other = Session.create_for_user(user, timedelta(days=1))
    db.session.commit()
    other_id = other.id

    options = client.post("/api/passkeys/register/options", json={"password": "admin"}, token=admin_token)
    credential = _passkey_for(user).registration_credential(options.json, ORIGIN)
    registered = client.post(
        "/api/passkeys/register/verify",
        json={"credential": credential, "name": "Laptop", "password": "admin"},
        token=admin_token,
    )

    assert registered.status_code == 201
    assert Session.query.filter_by(id=other_id).first() is None
    assert Session.query.filter_by(id=hash_token(admin_token.session_id)).first() is not None


class _MalformedKeyPasskey(VirtualPasskey):
    """An authenticator whose attestation carries a hand-made COSE public key."""

    def __init__(self, user_handle: str, cose_key: bytes):
        super().__init__(user_handle)
        self.cose_key = cose_key

    def _authenticator_data(self, rp_id: str, sign_count: int, attested: bool) -> bytes:
        flags = 0x01 | 0x04 | 0x40
        attested_data = bytes(16) + len(self.credential_id).to_bytes(2, "big") + self.credential_id + self.cose_key
        return hashlib.sha256(rp_id.encode()).digest() + bytes([flags]) + sign_count.to_bytes(4, "big") + attested_data


_MALFORMED_COSE_KEYS = {
    "unsupported key type": encode_cbor({1: 99, 3: -7}),
    "no algorithm": encode_cbor({1: 2, -1: 1, -2: bytes(32), -3: bytes(32)}),
    "no key type": encode_cbor({3: -7}),
    "unknown algorithm": encode_cbor({1: 2, 3: 12345, -1: 1, -2: bytes(32), -3: bytes(32)}),
    "not a map": encode_cbor([1, 2, 3]),
    "truncated": encode_cbor({1: 2, 3: -7, -1: 1, -2: bytes(32), -3: bytes(32)})[:20],
    "empty": b"",
}


@pytest.mark.parametrize("cose_key", _MALFORMED_COSE_KEYS.values(), ids=_MALFORMED_COSE_KEYS.keys())
def test_passkey_signup_rejects_malformed_public_key(client, cose_key):
    email = "malformed-key@localcrag.invalid.org"
    options = client.post(
        "/api/passkeys/signup/options",
        json={"firstname": "Ada", "lastname": "Lovelace", "email": email},
    )
    assert options.status_code == 200
    authenticator = _MalformedKeyPasskey(options.json["user"]["id"], cose_key)
    rejected = client.post(
        "/api/passkeys/signup/verify",
        json={"credential": authenticator.registration_credential(options.json, ORIGIN), "name": "Phone"},
    )
    assert rejected.status_code == 401
    assert rejected.json["message"] == ResponseMessage.WRONG_CREDENTIALS.value
    assert User.find_by_email(email) is None
    assert PasskeyCredential.query.count() == 0


@pytest.mark.parametrize("cose_key", _MALFORMED_COSE_KEYS.values(), ids=_MALFORMED_COSE_KEYS.keys())
def test_passkey_registration_rejects_malformed_public_key(client, admin_token, cose_key):
    user = User.find_by_email("admin@localcrag.invalid.org")
    options = client.post("/api/passkeys/register/options", json={"password": "admin"}, token=admin_token)
    assert options.status_code == 200
    authenticator = _MalformedKeyPasskey(options.json["user"]["id"], cose_key)
    rejected = client.post(
        "/api/passkeys/register/verify",
        json={
            "credential": authenticator.registration_credential(options.json, ORIGIN),
            "name": "Laptop",
            "password": "admin",
        },
        token=admin_token,
    )
    assert rejected.status_code == 401
    assert rejected.json["message"] == ResponseMessage.WRONG_CREDENTIALS.value
    assert PasskeyCredential.query.filter_by(user_id=user.id).count() == 0
