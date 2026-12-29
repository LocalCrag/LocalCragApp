from datetime import datetime, timedelta
from uuid import uuid4

import pytest
import pytz

from app import db
from models.session import Session
from models.two_factor_challenge import TwoFactorChallenge
from models.user import User
from tests.conftest import TOTP_TEST_TIME
from util.step_up import clear_step_up_attempts
from util.token_hash import hash_token
from util.totp_secret_box import open_totp_secret
from util.two_factor import CURRENT_CODE_MAX_ATTEMPTS, _decode_secret, _hotp

pytestmark = pytest.mark.usefixtures("frozen_totp_clock")

ORIGIN = "http://localhost:4200"


def _totp(secret: str, step: int = 0) -> str:
    return _hotp(_decode_secret(secret), TOTP_TEST_TIME // 30 + step)


def _enable_totp(client, token, password="admin") -> str:
    refused = client.post("/api/account/two-factor/totp", json={}, token=token)
    assert refused.status_code == 401
    assert refused.json["message"] == "OLD_PASSWORD_INCORRECT"
    started = client.post("/api/account/two-factor/totp", json={"password": password}, token=token)
    assert started.status_code == 200
    secret = started.json["secret"]
    assert started.json["qrCode"].startswith("data:image/png;base64,")
    missing_password = client.post(
        "/api/account/two-factor/totp/confirm",
        json={"code": _totp(secret)},
        token=token,
    )
    assert missing_password.status_code == 401
    confirmed = client.post(
        "/api/account/two-factor/totp/confirm",
        json={"code": _totp(secret), "password": password},
        token=token,
    )
    assert confirmed.status_code == 200
    assert confirmed.json["totpEnabled"] is True
    assert confirmed.json["emailTwoFactorEnabled"] is False
    return secret


def test_totp_is_required_for_password_login_and_skipped_for_passkeys(client, admin_token):
    secret = _enable_totp(client, admin_token)
    rejected = client.post(
        "/api/account/two-factor/totp/confirm",
        json={"code": "000000", "password": "admin", "currentCode": _totp(secret, step=1)},
        token=admin_token,
    )
    assert rejected.status_code == 400
    assert rejected.json["message"] == "TWO_FACTOR_CODE_INVALID"

    logged_in = client.post(
        "/api/login",
        json={"email": "admin@localcrag.invalid.org", "password": "admin"},
    )
    assert logged_in.status_code == 202
    assert logged_in.json["message"] == "LOGIN_TWO_FACTOR_REQUIRED"
    assert logged_in.json["totpEnabled"] is True
    assert logged_in.json["emailSent"] is False
    assert "lc_session=" not in logged_in.headers.get("Set-Cookie", "")

    challenge = logged_in.json["challengeToken"]
    wrong = client.post("/api/login/two-factor", json={"challengeToken": challenge, "code": "000000"})
    assert wrong.status_code == 401
    assert wrong.json["message"] == "TWO_FACTOR_CODE_INVALID"

    login_code = _totp(secret, step=1)
    completed = client.post("/api/login/two-factor", json={"challengeToken": challenge, "code": login_code})
    assert completed.status_code == 202
    assert completed.json["message"] == "LOGIN_SUCCESS"
    assert "lc_session=" in completed.headers.get("Set-Cookie", "")
    assert TwoFactorChallenge.query.count() == 0

    reused = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
    replay = client.post(
        "/api/login/two-factor",
        json={"challengeToken": reused.json["challengeToken"], "code": login_code},
    )
    assert replay.status_code == 401

    user = User.find_by_email("admin@localcrag.invalid.org")
    from tests.test_passkey_resources import _passkey_for

    _forget_used_totp_codes()
    options = client.post(
        "/api/passkeys/register/options",
        json={"password": "admin", "secondFactorCode": _totp(secret)},
        token=admin_token,
    )
    authenticator = _passkey_for(user)
    registered = client.post(
        "/api/passkeys/register/verify",
        json={
            "credential": authenticator.registration_credential(options.json, ORIGIN),
            "name": "Laptop",
            "password": "admin",
        },
        token=admin_token,
    )
    assert registered.status_code == 201
    login_options = client.post("/api/passkeys/login/options", json={})
    assertion = authenticator.authentication_credential(login_options.json, ORIGIN)
    passkey_login = client.post("/api/passkeys/login/verify", json={"credential": assertion})
    assert passkey_login.status_code == 202
    assert passkey_login.json["message"] == "LOGIN_SUCCESS"


def test_email_code_and_disabling_two_factor(client, admin_token, mocker):
    codes = mocker.patch("util.two_factor.generate_numeric_code", return_value="654321")
    sent = client.post("/api/account/two-factor/email", token=admin_token)
    assert sent.status_code == 200
    assert sent.json["message"] == "TWO_FACTOR_EMAIL_SENT"
    confirmed = client.post("/api/account/two-factor/email/confirm", json={"code": "654321"}, token=admin_token)
    assert confirmed.status_code == 200
    assert confirmed.json["emailTwoFactorEnabled"] is True

    codes.return_value = "111111"
    logged_in = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
    assert logged_in.json["emailSent"] is True
    assert logged_in.json["totpEnabled"] is False
    challenge = logged_in.json["challengeToken"]
    completed = client.post("/api/login/two-factor", json={"challengeToken": challenge, "code": "111111"})
    assert completed.status_code == 202
    assert completed.json["user"]["emailTwoFactorEnabled"] is True

    missing_password = client.delete("/api/account/two-factor/email", json={}, token=admin_token)
    assert missing_password.status_code == 401
    missing_code = client.delete("/api/account/two-factor/email", json={"password": "admin"}, token=admin_token)
    assert missing_code.status_code == 401
    assert missing_code.json["message"] == "TWO_FACTOR_CODE_REQUIRED"
    assert User.find_by_email("admin@localcrag.invalid.org").email_two_factor_enabled is True
    codes.return_value = "222222"
    assert client.post("/api/account/two-factor/step-up/email", token=admin_token).status_code == 200
    disabled = client.delete(
        "/api/account/two-factor/email", json={"password": "admin", "secondFactorCode": "222222"}, token=admin_token
    )
    assert disabled.status_code == 200
    assert disabled.json["emailTwoFactorEnabled"] is False
    plain = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
    assert plain.json["message"] == "LOGIN_SUCCESS"


def test_authenticator_can_fall_back_to_email(client, admin_token, mocker):
    secret = _enable_totp(client, admin_token)
    codes = mocker.patch("util.two_factor.generate_numeric_code", return_value="222222")
    confirmed = client.post("/api/account/two-factor/email/confirm", json={"code": "222222"}, token=admin_token)
    assert confirmed.status_code == 400
    sent = client.post("/api/account/two-factor/email", token=admin_token)
    assert sent.status_code == 200
    codes.return_value = "333333"
    confirmed = client.post("/api/account/two-factor/email/confirm", json={"code": "222222"}, token=admin_token)
    assert confirmed.json["totpEnabled"] is True
    assert confirmed.json["emailTwoFactorEnabled"] is True

    logged_in = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
    assert logged_in.json["emailSent"] is False
    challenge = logged_in.json["challengeToken"]
    unavailable = client.post("/api/login/two-factor/email", json={"challengeToken": "missing"})
    assert unavailable.status_code == 401
    emailed = client.post("/api/login/two-factor/email", json={"challengeToken": challenge})
    assert emailed.status_code == 200
    by_email = client.post("/api/login/two-factor", json={"challengeToken": challenge, "code": "333333"})
    assert by_email.status_code == 202

    again = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
    by_totp = client.post(
        "/api/login/two-factor",
        json={"challengeToken": again.json["challengeToken"], "code": _totp(secret, step=1)},
    )
    assert by_totp.status_code == 202


def test_login_two_factor_is_rate_limited(client, admin_token):
    from flask import current_app

    from util.rate_limit import reset_mail_rate_limits

    _enable_totp(client, admin_token)
    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        for _ in range(2):
            logged_in = client.post(
                "/api/login",
                json={"email": "admin@localcrag.invalid.org", "password": "admin"},
            )
            challenge = logged_in.json["challengeToken"]
            for _attempt in range(5):
                wrong = client.post("/api/login/two-factor", json={"challengeToken": challenge, "code": "000000"})
                assert wrong.status_code == 401
        limited = client.post("/api/login/two-factor", json={"challengeToken": challenge, "code": "000000"})
        assert limited.status_code == 429
        assert limited.json["message"] == "TOO_MANY_REQUESTS"
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_too_many_wrong_codes_invalidate_the_challenge(client, admin_token):
    secret = _enable_totp(client, admin_token)
    logged_in = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
    challenge = logged_in.json["challengeToken"]
    for _ in range(4):
        wrong = client.post("/api/login/two-factor", json={"challengeToken": challenge, "code": "000000"})
        assert wrong.json["message"] == "TWO_FACTOR_CODE_INVALID"
    locked = client.post("/api/login/two-factor", json={"challengeToken": challenge, "code": "000000"})
    assert locked.json["message"] == "TWO_FACTOR_CHALLENGE_INVALID"
    late = client.post("/api/login/two-factor", json={"challengeToken": challenge, "code": _totp(secret)})
    assert late.status_code == 401
    assert TwoFactorChallenge.query.count() == 0


def test_password_reset_clears_a_planted_authenticator(client, admin_token, mocker):
    secret = _enable_totp(client, admin_token)
    codes = mocker.patch("util.two_factor.generate_numeric_code", return_value="444444")
    emailed = client.post("/api/account/two-factor/email", token=admin_token)
    assert emailed.status_code == 200
    codes.return_value = "555555"
    confirmed = client.post("/api/account/two-factor/email/confirm", json={"code": "444444"}, token=admin_token)
    assert confirmed.json["emailTwoFactorEnabled"] is True

    user = User.find_by_email("admin@localcrag.invalid.org")
    reset_token = str(uuid4())
    user.reset_password_hash = hash_token(reset_token)
    user.reset_password_hash_created = datetime.now(pytz.utc)
    db.session.add(user)
    db.session.commit()
    reset = client.post(
        "/api/reset-password",
        json={"resetPasswordHash": reset_token, "newPassword": "Harbor-Lantern-47"},
    )
    assert reset.status_code == 202
    assert reset.json["message"] == "LOGIN_TWO_FACTOR_REQUIRED"
    assert reset.json["totpEnabled"] is False
    assert reset.json["emailTwoFactorEnabled"] is True
    assert reset.json["emailSent"] is True
    # The link alone does not change the password, the authenticator, or existing sessions.
    stored = User.find_by_email(user.email)
    assert User.verify_hash("admin", stored.password)
    assert not User.verify_hash("Harbor-Lantern-47", stored.password)
    assert open_totp_secret(stored.totp_secret) == secret
    assert stored.reset_password_hash is not None
    assert stored.password_changed_at is None
    assert Session.query.filter_by(id=hash_token(admin_token.session_id)).first() is not None
    planted = client.post(
        "/api/login/two-factor",
        json={"challengeToken": reset.json["challengeToken"], "code": _totp(secret)},
    )
    assert planted.status_code == 401
    assert User.verify_hash("admin", User.find_by_email(user.email).password)
    completed = client.post(
        "/api/login/two-factor",
        json={"challengeToken": reset.json["challengeToken"], "code": "555555"},
    )
    assert completed.status_code == 202
    stored = User.find_by_email(user.email)
    assert stored.totp_secret is None
    assert stored.reset_password_hash is None
    assert User.verify_hash("Harbor-Lantern-47", stored.password)
    assert stored.password_changed_at is not None
    assert Session.query.filter_by(id=hash_token(admin_token.session_id)).first() is None
    plain = client.post("/api/login", json={"email": user.email, "password": "Harbor-Lantern-47"})
    assert plain.json["message"] == "LOGIN_TWO_FACTOR_REQUIRED"
    assert plain.json["totpEnabled"] is False


def test_password_reset_with_only_an_authenticator_does_not_ask_for_it(client, admin_token):
    _enable_totp(client, admin_token)
    user = User.find_by_email("admin@localcrag.invalid.org")
    reset_token = str(uuid4())
    user.reset_password_hash = hash_token(reset_token)
    user.reset_password_hash_created = datetime.now(pytz.utc)
    db.session.add(user)
    db.session.commit()
    reset = client.post(
        "/api/reset-password",
        json={"resetPasswordHash": reset_token, "newPassword": "Harbor-Lantern-47"},
    )
    assert reset.status_code == 202
    assert reset.json["message"] == "PASSWORD_RESET"
    stored = User.find_by_email(user.email)
    assert stored.totp_secret is None
    assert User.verify_hash("Harbor-Lantern-47", stored.password)
    assert Session.query.filter_by(id=hash_token(admin_token.session_id)).first() is None


def test_changing_the_password_cancels_an_unfinished_reset(client, admin_token, mocker):
    secret = _enable_totp(client, admin_token)
    mocker.patch("util.two_factor.generate_numeric_code", return_value="555555")
    emailed = client.post("/api/account/two-factor/email", token=admin_token)
    assert emailed.status_code == 200
    confirmed = client.post("/api/account/two-factor/email/confirm", json={"code": "555555"}, token=admin_token)
    assert confirmed.json["emailTwoFactorEnabled"] is True

    user = User.find_by_email("admin@localcrag.invalid.org")
    reset_hash = str(uuid4())
    user.reset_password_hash = hash_token(reset_hash)
    user.reset_password_hash_created = datetime.now(pytz.utc)
    db.session.add(user)
    db.session.commit()
    reset = client.post(
        "/api/reset-password",
        json={"resetPasswordHash": reset_hash, "newPassword": "Harbor-Lantern-47"},
    )
    assert reset.json["message"] == "LOGIN_TWO_FACTOR_REQUIRED"
    changed = client.put(
        "/api/change-password",
        token=admin_token,
        json={"oldPassword": "admin", "newPassword": "River-Candle-88", "secondFactorCode": _totp(secret, step=1)},
    )
    assert changed.status_code == 201
    finished = client.post(
        "/api/login/two-factor",
        json={"challengeToken": reset.json["challengeToken"], "code": "555555"},
    )
    assert finished.status_code == 401
    stored = User.find_by_email(user.email)
    assert User.verify_hash("River-Candle-88", stored.password)
    assert not User.verify_hash("Harbor-Lantern-47", stored.password)
    again = client.post(
        "/api/reset-password",
        json={"resetPasswordHash": reset_hash, "newPassword": "Harbor-Lantern-47"},
    )
    assert again.status_code == 401


def test_replacing_the_authenticator_requires_the_current_code(client, admin_token):
    secret = _enable_totp(client, admin_token)
    blocked = client.post("/api/account/two-factor/totp", json={"password": "admin"}, token=admin_token)
    assert blocked.status_code == 401
    assert blocked.json["message"] == "TWO_FACTOR_CODE_REQUIRED"
    assert open_totp_secret(User.find_by_email("admin@localcrag.invalid.org").totp_secret) == secret

    # Setup and confirmation each use up a code, so allow the step before the current one.
    _forget_used_totp_codes()
    started = client.post(
        "/api/account/two-factor/totp",
        json={"password": "admin", "currentCode": _totp(secret)},
        token=admin_token,
    )
    assert started.status_code == 200
    new_secret = started.json["secret"]
    rejected = client.post(
        "/api/account/two-factor/totp/confirm",
        json={"code": _totp(new_secret), "password": "admin"},
        token=admin_token,
    )
    assert rejected.status_code == 401
    assert open_totp_secret(User.find_by_email("admin@localcrag.invalid.org").totp_secret) == secret

    replayed = client.post(
        "/api/account/two-factor/totp/confirm",
        json={"code": _totp(new_secret), "password": "admin", "currentCode": _totp(secret)},
        token=admin_token,
    )
    assert replayed.status_code == 401
    assert replayed.json["message"] == "TWO_FACTOR_CODE_INVALID"
    assert open_totp_secret(User.find_by_email("admin@localcrag.invalid.org").totp_secret) == secret

    confirmed = client.post(
        "/api/account/two-factor/totp/confirm",
        json={"code": _totp(new_secret), "password": "admin", "currentCode": _totp(secret, step=1)},
        token=admin_token,
    )
    assert confirmed.status_code == 200
    assert confirmed.json["totpEnabled"] is True
    assert open_totp_secret(User.find_by_email("admin@localcrag.invalid.org").totp_secret) == new_secret


def _forget_used_totp_codes(email="admin@localcrag.invalid.org"):
    user = User.find_by_email(email)
    user.totp_last_counter = None
    db.session.add(user)
    db.session.commit()


def test_turning_the_authenticator_off_requires_the_current_code(client, admin_token):
    secret = _enable_totp(client, admin_token)
    missing = client.delete("/api/account/two-factor/totp", json={"password": "admin"}, token=admin_token)
    assert missing.status_code == 401
    assert missing.json["message"] == "TWO_FACTOR_CODE_REQUIRED"
    wrong = client.delete(
        "/api/account/two-factor/totp",
        json={"password": "admin", "currentCode": "000000"},
        token=admin_token,
    )
    assert wrong.status_code == 401
    no_password = client.delete(
        "/api/account/two-factor/totp",
        json={"currentCode": _totp(secret, step=1)},
        token=admin_token,
    )
    assert no_password.status_code == 401
    assert no_password.json["message"] == "OLD_PASSWORD_INCORRECT"
    assert User.find_by_email("admin@localcrag.invalid.org").totp_secret is not None

    disabled = client.delete(
        "/api/account/two-factor/totp",
        json={"password": "admin", "currentCode": _totp(secret, step=1)},
        token=admin_token,
    )
    assert disabled.status_code == 200
    assert disabled.json["totpEnabled"] is False


def test_a_code_used_at_login_cannot_turn_the_authenticator_off(client, admin_token):
    secret = _enable_totp(client, admin_token)
    code = _totp(secret, step=1)
    challenge = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
    completed = client.post(
        "/api/login/two-factor",
        json={"challengeToken": challenge.json["challengeToken"], "code": code},
    )
    assert completed.status_code == 202

    replayed = client.delete(
        "/api/account/two-factor/totp",
        json={"password": "admin", "currentCode": code},
        token=admin_token,
    )
    assert replayed.status_code == 401
    assert User.find_by_email("admin@localcrag.invalid.org").totp_secret is not None


def test_a_code_used_for_a_step_up_cannot_be_replayed(client, admin_token):
    secret = _enable_totp(client, admin_token)
    code = _totp(secret, step=1)
    started = client.post(
        "/api/account/two-factor/totp",
        json={"password": "admin", "currentCode": code},
        token=admin_token,
    )
    assert started.status_code == 200
    db.session.expire_all()
    assert User.find_by_email("admin@localcrag.invalid.org").totp_last_counter == TOTP_TEST_TIME // 30 + 1

    again = client.post(
        "/api/account/two-factor/totp",
        json={"password": "admin", "currentCode": code},
        token=admin_token,
    )
    assert again.status_code == 401
    assert again.json["message"] == "TWO_FACTOR_CODE_INVALID"

    challenge = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
    login = client.post(
        "/api/login/two-factor",
        json={"challengeToken": challenge.json["challengeToken"], "code": code},
    )
    assert login.status_code == 401
    assert login.json["message"] == "TWO_FACTOR_CODE_INVALID"

    disabled = client.delete(
        "/api/account/two-factor/totp",
        json={"password": "admin", "currentCode": code},
        token=admin_token,
    )
    assert disabled.status_code == 401
    assert User.find_by_email("admin@localcrag.invalid.org").totp_secret is not None


def test_admin_can_clear_another_users_authenticator(client, admin_token, user_token):
    _enable_totp(client, user_token, "user")
    user = User.find_by_email("user@localcrag.invalid.org")
    denied = client.delete(f"/api/users/{user.id}/authenticator", token=user_token)
    assert denied.status_code == 401
    assert User.find_by_email(user.email).totp_secret is not None

    superadmin = User.find_by_email("superadmin@localcrag.invalid.org")
    superadmin.totp_secret = "planted"
    db.session.add(superadmin)
    db.session.commit()
    protected = client.delete(f"/api/users/{superadmin.id}/authenticator", token=admin_token)
    assert protected.status_code == 401
    assert User.find_by_email(superadmin.email).totp_secret == "planted"

    cleared = client.delete(f"/api/users/{user.id}/authenticator", token=admin_token)
    assert cleared.status_code == 200
    assert cleared.json["totpEnabled"] is False
    login = client.post("/api/login", json={"email": user.email, "password": "user"})
    assert login.json["message"] == "LOGIN_SUCCESS"


def test_admin_cannot_clear_own_authenticator_without_step_up(client, admin_token, superadmin_token):
    _enable_totp(client, admin_token, "admin")
    admin = User.find_by_email("admin@localcrag.invalid.org")
    own = client.delete(f"/api/users/{admin.id}/authenticator", token=admin_token)
    assert own.status_code == 400
    assert own.json["message"] == "CANNOT_CLEAR_OWN_AUTHENTICATOR"
    assert User.find_by_email(admin.email).totp_secret is not None

    superadmin = User.find_by_email("superadmin@localcrag.invalid.org")
    superadmin.totp_secret = "planted"
    db.session.add(superadmin)
    db.session.commit()
    own_superadmin = client.delete(f"/api/users/{superadmin.id}/authenticator", token=superadmin_token)
    assert own_superadmin.status_code == 400
    assert User.find_by_email(superadmin.email).totp_secret == "planted"

    cleared = client.delete(f"/api/users/{admin.id}/authenticator", token=superadmin_token)
    assert cleared.status_code == 200
    assert cleared.json["totpEnabled"] is False


class _Addresses:
    """Hands out a new client address per request, so only the per-user ceiling applies."""

    def __init__(self):
        self.index = 0

    def next(self):
        self.index += 1
        return {"X-Forwarded-For": f"203.0.113.{self.index}"}


class _OneAddress:
    """Sends every request from the same client address."""

    def __init__(self, address="198.51.100.7"):
        self.address = address

    def next(self):
        return {"X-Forwarded-For": self.address}


def _with_rate_limits(test):
    from flask import current_app

    from util.rate_limit import reset_mail_rate_limits

    previous_hops = current_app.config["TRUSTED_PROXY_HOPS"]
    current_app.config["RATE_LIMIT_ENABLED"] = True
    current_app.config["TRUSTED_PROXY_HOPS"] = 1
    reset_mail_rate_limits()
    try:
        test()
    finally:
        current_app.config["TRUSTED_PROXY_HOPS"] = previous_hops
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def _password_login(client, addresses):
    return client.post(
        "/api/login",
        json={"email": "admin@localcrag.invalid.org", "password": "admin"},
        headers=addresses.next(),
    )


def _code(client, addresses, challenge, code="000000"):
    return client.post(
        "/api/login/two-factor",
        json={"challengeToken": challenge, "code": code},
        headers=addresses.next(),
    )


def test_wrong_codes_count_per_client_across_challenges(client, admin_token):
    secret = _enable_totp(client, admin_token)
    addresses = _OneAddress()

    def run():
        for _ in range(2):
            challenge = _password_login(client, addresses).json["challengeToken"]
            for _attempt in range(4):
                assert _code(client, addresses, challenge).status_code == 401
        # Eight wrong codes so far. A third challenge still starts, with its own five attempts.
        challenge = _password_login(client, addresses).json["challengeToken"]
        for _attempt in range(2):
            assert _code(client, addresses, challenge).status_code == 401
        # Ten from this client: even the right code on the open challenge is refused.
        refused = _code(client, addresses, challenge, _totp(secret, step=1))
        assert refused.status_code == 429
        assert refused.json["message"] == "TOO_MANY_REQUESTS"
        # A fresh challenge would bring five new guesses, so none is started.
        TwoFactorChallenge.query.delete()
        db.session.commit()
        locked = _password_login(client, addresses)
        assert locked.status_code == 429
        assert TwoFactorChallenge.query.count() == 0

    _with_rate_limits(run)


def test_wrong_codes_from_one_client_do_not_lock_out_another(client, admin_token):
    secret = _enable_totp(client, admin_token)
    attacker = _OneAddress("198.51.100.7")
    owner = _OneAddress("192.0.2.44")

    def run():
        for _ in range(2):
            challenge = _password_login(client, attacker).json["challengeToken"]
            for _attempt in range(5):
                assert _code(client, attacker, challenge).status_code == 401
        assert _password_login(client, attacker).status_code == 429
        # The owner signs in from another address with the password and a correct code.
        challenge = _password_login(client, owner)
        assert challenge.status_code == 202
        assert _code(client, owner, challenge.json["challengeToken"], _totp(secret, step=1)).status_code == 202
        # The first client stays locked.
        assert _password_login(client, attacker).status_code == 429

    _with_rate_limits(run)


def test_wrong_codes_from_many_clients_reach_the_user_ceiling(client, admin_token, mocker):
    secret = _enable_totp(client, admin_token)
    mocker.patch("util.two_factor.ACCOUNT_MAX_ATTEMPTS", 7)
    addresses = _Addresses()
    known = _OneAddress("192.0.2.44")

    def run():
        # A completed sign-in makes this address a known one for the account. Its code was
        # counted for the user before the address was known.
        challenge = _password_login(client, known).json["challengeToken"]
        assert _code(client, known, challenge, _totp(secret, step=1)).status_code == 202

        for _ in range(2):
            challenge = _password_login(client, addresses).json["challengeToken"]
            for _attempt in range(3):
                assert _code(client, addresses, challenge).status_code == 401
        # Seven for the user: one more address is refused, even with the right code.
        refused = _code(client, addresses, challenge, _totp(secret, step=1))
        assert refused.status_code == 429
        assert _password_login(client, addresses).status_code == 429
        # The ceiling does not apply to the known address.
        challenge = _password_login(client, known)
        assert challenge.status_code == 202
        _forget_used_totp_codes()
        assert _code(client, known, challenge.json["challengeToken"], _totp(secret, step=1)).status_code == 202

    _with_rate_limits(run)


def test_correct_code_clears_the_count_of_its_client(client, admin_token):
    secret = _enable_totp(client, admin_token)
    addresses = _OneAddress()

    def run():
        # Three wrong codes per challenge keep the test under the ten calls per address of the endpoint.
        challenge = _password_login(client, addresses).json["challengeToken"]
        for _attempt in range(3):
            assert _code(client, addresses, challenge).status_code == 401
        second = _password_login(client, addresses).json["challengeToken"]
        for _attempt in range(3):
            assert _code(client, addresses, second).status_code == 401
        assert _code(client, addresses, second, _totp(secret, step=1)).status_code == 202

        third = _password_login(client, addresses).json["challengeToken"]
        for _attempt in range(3):
            assert _code(client, addresses, third).status_code == 401
        assert _password_login(client, addresses).status_code == 202

    _with_rate_limits(run)


def test_a_new_login_replaces_the_open_challenge(client, admin_token):
    secret = _enable_totp(client, admin_token)
    first = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
    second = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "admin"})
    assert TwoFactorChallenge.query.count() == 1
    stale = client.post(
        "/api/login/two-factor", json={"challengeToken": first.json["challengeToken"], "code": _totp(secret, step=1)}
    )
    assert stale.status_code == 401
    assert stale.json["message"] == "TWO_FACTOR_CHALLENGE_INVALID"
    current = client.post(
        "/api/login/two-factor", json={"challengeToken": second.json["challengeToken"], "code": _totp(secret, step=1)}
    )
    assert current.status_code == 202


def test_locked_user_gets_no_more_code_mails(client, admin_token, mocker):
    mocker.patch("util.two_factor.generate_numeric_code", return_value="654321")
    assert client.post("/api/account/two-factor/email", token=admin_token).status_code == 200
    confirmed = client.post("/api/account/two-factor/email/confirm", json={"code": "654321"}, token=admin_token)
    assert confirmed.status_code == 200
    mails = mocker.patch("util.two_factor.send_two_factor_email")
    addresses = _OneAddress()

    def run():
        for _ in range(2):
            challenge = _password_login(client, addresses).json["challengeToken"]
            for _attempt in range(5):
                assert _code(client, addresses, challenge, "111111").status_code == 401
        assert mails.call_count == 2
        locked = _password_login(client, addresses)
        assert locked.status_code == 429
        assert mails.call_count == 2

    _with_rate_limits(run)


def test_login_code_mails_are_limited_per_client(client, admin_token, mocker):
    mocker.patch("util.two_factor.generate_numeric_code", return_value="654321")
    assert client.post("/api/account/two-factor/email", token=admin_token).status_code == 200
    confirmed = client.post("/api/account/two-factor/email/confirm", json={"code": "654321"}, token=admin_token)
    assert confirmed.status_code == 200
    mails = mocker.patch("util.two_factor.send_two_factor_email")
    addresses = _OneAddress()

    def run():
        challenge = _password_login(client, addresses).json["challengeToken"]
        for _ in range(4):
            resent = client.post(
                "/api/login/two-factor/email", json={"challengeToken": challenge}, headers=addresses.next()
            )
            assert resent.status_code == 200
        assert mails.call_count == 5
        limited = client.post(
            "/api/login/two-factor/email", json={"challengeToken": challenge}, headers=addresses.next()
        )
        assert limited.status_code == 429
        # A new login would mail again, so it is refused as well.
        assert _password_login(client, addresses).status_code == 429
        assert mails.call_count == 5
        # Another client still gets its code mail.
        assert _password_login(client, _OneAddress("192.0.2.44")).status_code == 202
        assert mails.call_count == 6

    _with_rate_limits(run)


def test_login_code_mails_from_many_clients_reach_the_user_ceiling(client, admin_token, mocker):
    mocker.patch("util.two_factor.generate_numeric_code", return_value="654321")
    assert client.post("/api/account/two-factor/email", token=admin_token).status_code == 200
    confirmed = client.post("/api/account/two-factor/email/confirm", json={"code": "654321"}, token=admin_token)
    assert confirmed.status_code == 200
    mails = mocker.patch("util.two_factor.send_two_factor_email")
    mocker.patch("util.two_factor.CODE_MAIL_ACCOUNT_MAX", 4)
    addresses = _Addresses()

    def run():
        challenge = _password_login(client, addresses).json["challengeToken"]
        for _ in range(3):
            resent = client.post(
                "/api/login/two-factor/email", json={"challengeToken": challenge}, headers=addresses.next()
            )
            assert resent.status_code == 200
        assert mails.call_count == 4
        limited = client.post(
            "/api/login/two-factor/email", json={"challengeToken": challenge}, headers=addresses.next()
        )
        assert limited.status_code == 429
        assert _password_login(client, addresses).status_code == 429
        assert mails.call_count == 4

    _with_rate_limits(run)


def test_email_setup_code_is_discarded_after_five_wrong_codes(client, admin_token, mocker):
    codes = mocker.patch("util.two_factor.generate_numeric_code", return_value="654321")
    assert client.post("/api/account/two-factor/email", token=admin_token).status_code == 200

    for _ in range(4):
        wrong = client.post("/api/account/two-factor/email/confirm", json={"code": "000000"}, token=admin_token)
        assert wrong.status_code == 400
        assert wrong.json["message"] == "TWO_FACTOR_CODE_INVALID"
    fifth = client.post("/api/account/two-factor/email/confirm", json={"code": "000000"}, token=admin_token)
    assert fifth.status_code == 400
    assert fifth.json["message"] == "TWO_FACTOR_SETUP_CODE_INVALIDATED"

    user = User.find_by_email("admin@localcrag.invalid.org")
    assert user.email_two_factor_setup_hash is None
    assert user.email_two_factor_setup_expires is None

    # The right code no longer works once the setup code is gone.
    late = client.post("/api/account/two-factor/email/confirm", json={"code": "654321"}, token=admin_token)
    assert late.status_code == 400
    assert late.json["message"] == "TWO_FACTOR_CODE_INVALID"
    assert User.find_by_email("admin@localcrag.invalid.org").email_two_factor_enabled is False

    # A new code starts with a fresh count.
    codes.return_value = "222222"
    assert client.post("/api/account/two-factor/email", token=admin_token).status_code == 200
    for _ in range(4):
        wrong = client.post("/api/account/two-factor/email/confirm", json={"code": "000000"}, token=admin_token)
        assert wrong.json["message"] == "TWO_FACTOR_CODE_INVALID"
    confirmed = client.post("/api/account/two-factor/email/confirm", json={"code": "222222"}, token=admin_token)
    assert confirmed.status_code == 200
    assert confirmed.json["emailTwoFactorEnabled"] is True


def _other_session(email="admin@localcrag.invalid.org"):
    """A second browser of the same account, as an earlier sign-in would leave behind."""
    session = Session.create_for_user(User.find_by_email(email), timedelta(days=1))
    db.session.commit()
    return session.id


def test_turning_the_authenticator_on_ends_other_sessions(client, admin_token):
    other_id = _other_session()

    _enable_totp(client, admin_token)

    assert Session.query.filter_by(id=other_id).first() is None
    assert Session.query.filter_by(id=hash_token(admin_token.session_id)).first() is not None


def test_turning_email_two_factor_on_ends_other_sessions(client, admin_token, mocker):
    mocker.patch("util.two_factor.generate_numeric_code", return_value="654321")
    other_id = _other_session()
    assert client.post("/api/account/two-factor/email", token=admin_token).status_code == 200

    wrong = client.post("/api/account/two-factor/email/confirm", json={"code": "000000"}, token=admin_token)
    assert wrong.status_code == 400
    assert Session.query.filter_by(id=other_id).first() is not None

    confirmed = client.post("/api/account/two-factor/email/confirm", json={"code": "654321"}, token=admin_token)
    assert confirmed.status_code == 200
    assert Session.query.filter_by(id=other_id).first() is None
    assert Session.query.filter_by(id=hash_token(admin_token.session_id)).first() is not None


def _turn_totp_off(client, token, code):
    return client.delete(
        "/api/account/two-factor/totp",
        json={"password": "admin", "currentCode": code},
        token=token,
    )


def test_wrong_current_codes_are_limited_per_user(client, admin_token):
    secret = _enable_totp(client, admin_token)

    def run():
        # Every request carries the right password. That must not reset the count of wrong codes.
        for _ in range(CURRENT_CODE_MAX_ATTEMPTS - 2):
            assert _turn_totp_off(client, admin_token, "000000").status_code == 401
        # Replacing the authenticator shares the count, at setup and at confirmation.
        setup = client.post(
            "/api/account/two-factor/totp",
            json={"password": "admin", "currentCode": "000000"},
            token=admin_token,
        )
        assert setup.status_code == 401
        user = User.find_by_email("admin@localcrag.invalid.org")
        user.totp_pending_secret = user.totp_secret
        db.session.add(user)
        db.session.commit()
        confirm = client.post(
            "/api/account/two-factor/totp/confirm",
            json={"code": _totp(secret), "password": "admin", "currentCode": "000000"},
            token=admin_token,
        )
        assert confirm.status_code == 401
        # The step-up count is not what refuses the next request.
        clear_step_up_attempts(User.find_by_email("admin@localcrag.invalid.org"))
        # The limit is used up: even the right code is refused.
        refused = _turn_totp_off(client, admin_token, _totp(secret, step=1))
        assert refused.status_code == 429
        assert refused.json["message"] == "TOO_MANY_REQUESTS"
        assert User.find_by_email("admin@localcrag.invalid.org").totp_secret is not None

    _with_rate_limits(run)


def test_correct_current_code_clears_the_count_and_a_missing_code_is_not_counted(client, admin_token):
    secret = _enable_totp(client, admin_token)

    def run():
        for _ in range(CURRENT_CODE_MAX_ATTEMPTS - 1):
            assert _turn_totp_off(client, admin_token, "000000").status_code == 401
        # The step-up count rises with every request that does not pass all proofs. Set it aside here.
        clear_step_up_attempts(User.find_by_email("admin@localcrag.invalid.org"))
        for _ in range(3):
            missing = client.delete("/api/account/two-factor/totp", json={"password": "admin"}, token=admin_token)
            assert missing.status_code == 401
            assert missing.json["message"] == "TWO_FACTOR_CODE_REQUIRED"
        started = client.post(
            "/api/account/two-factor/totp",
            json={"password": "admin", "currentCode": _totp(secret, step=1)},
            token=admin_token,
        )
        assert started.status_code == 200
        for _ in range(CURRENT_CODE_MAX_ATTEMPTS - 1):
            assert _turn_totp_off(client, admin_token, "000000").status_code == 401
        _forget_used_totp_codes()
        assert _turn_totp_off(client, admin_token, _totp(secret, step=1)).status_code == 200

    _with_rate_limits(run)
