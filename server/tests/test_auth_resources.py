import time
from datetime import datetime, timedelta
from uuid import UUID, uuid4

import pytz
from flask import current_app

from app import db
from messages.messages import ResponseMessage
from models.enums.map_marker_type_enum import MapMarkerType
from models.session import Session
from models.user import User
from tests.link_tokens import mailed_token
from util.token_hash import _derived_link_token, hash_token


def test_login_is_rate_limited(client):
    from util.rate_limit import reset_mail_rate_limits

    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        for _ in range(10):
            rv = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "wrongpw"})
            assert rv.status_code == 401
        limited = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "wrongpw"})
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_rate_limit_switch_turns_off_login_limit(client):
    from util.rate_limit import reset_mail_rate_limits

    current_app.config["RATE_LIMIT_ENABLED"] = False
    reset_mail_rate_limits()
    try:
        for _ in range(11):
            rv = client.post("/api/login", json={"email": "admin@localcrag.invalid.org", "password": "wrongpw"})
            assert rv.status_code == 401
    finally:
        reset_mail_rate_limits()


def test_rate_limit_switch_logs_warning_at_startup(caplog):
    from flask import Flask

    from util.rate_limit import warn_if_rate_limits_disabled

    app = Flask("rate-limit-warning-test")
    app.logger.propagate = True

    app.config.update(RATE_LIMIT_ENABLED=True)
    with caplog.at_level("WARNING", logger=app.logger.name):
        warn_if_rate_limits_disabled(app)
    assert not caplog.records

    app.config.update(RATE_LIMIT_ENABLED=False)
    with caplog.at_level("WARNING", logger=app.logger.name):
        warn_if_rate_limits_disabled(app)
    assert "RATE_LIMIT_ENABLED is off" in caplog.text


def test_login_rate_limit_trusts_forwarded_for_only_for_configured_hops(client):
    from models.rate_limit_hit import RateLimitHit
    from util.rate_limit import reset_mail_rate_limits

    previous_hops = current_app.config["TRUSTED_PROXY_HOPS"]
    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        # No trusted proxy: a client-supplied X-Forwarded-For does not get its own bucket.
        current_app.config["TRUSTED_PROXY_HOPS"] = 0
        for index in range(10):
            rv = client.post(
                "/api/login",
                json={"email": "admin@localcrag.invalid.org", "password": "wrongpw"},
                headers={"X-Forwarded-For": f"203.0.113.{index}"},
            )
            assert rv.status_code == 401
        shared = client.post(
            "/api/login",
            json={"email": "admin@localcrag.invalid.org", "password": "wrongpw"},
            headers={"X-Forwarded-For": "198.51.100.20"},
        )
        assert shared.status_code == 429

        # One trusted proxy: only the address it appended counts, so a spoofed prefix
        # stays in the same bucket and a different client does not.
        reset_mail_rate_limits()
        current_app.config["TRUSTED_PROXY_HOPS"] = 1
        for _ in range(10):
            rv = client.post(
                "/api/login",
                json={"email": "admin@localcrag.invalid.org", "password": "wrongpw"},
                headers={"X-Forwarded-For": "203.0.113.5"},
            )
            assert rv.status_code == 401
        spoofed = client.post(
            "/api/login",
            json={"email": "admin@localcrag.invalid.org", "password": "wrongpw"},
            headers={"X-Forwarded-For": "198.51.100.8, 203.0.113.5"},
        )
        assert spoofed.status_code == 429
        other_client = client.post(
            "/api/login",
            json={"email": "admin@localcrag.invalid.org", "password": "wrongpw"},
            headers={"X-Forwarded-For": "203.0.113.9"},
        )
        assert other_client.status_code == 401
        stored_keys = [row.client_key for row in db.session.query(RateLimitHit.client_key).all()]
        assert stored_keys
        assert all(len(key) == 64 and "." not in key for key in stored_keys)
    finally:
        current_app.config["TRUSTED_PROXY_HOPS"] = previous_hops
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_successful_login(client):
    data = {"email": "admin@localcrag.invalid.org", "password": "admin"}
    rv = client.post("/api/login", json=data)
    assert rv.status_code == 202
    res = rv.json
    assert res["message"] == ResponseMessage.LOGIN_SUCCESS.value
    assert "accessToken" not in res
    assert "refreshToken" not in res
    assert res["user"]["email"] == data["email"]
    assert res["user"]["firstname"] == "admin"
    assert res["user"]["lastname"] == "admin"
    assert isinstance(res["user"]["id"], str)
    assert res["user"]["accountLanguage"] == "en"
    assert res["user"]["timeCreated"] is not None
    assert res["user"]["avatar"] is None
    user = User.find_by_email(data["email"])
    assert user.last_login_at is not None
    assert user.last_seen_at is not None
    assert res["user"]["lastLoginAt"] is not None
    assert res["user"]["lastSeenAt"] is not None
    assert "lc_session=" in rv.headers.get("Set-Cookie", "")
    assert "lc_csrf=" in rv.headers.getlist("Set-Cookie")[0] or any(
        "lc_csrf=" in c for c in rv.headers.getlist("Set-Cookie")
    )


def test_unsuccessful_login(client):
    data = {"email": "admin@localcrag.invalid.org", "password": "wrongpw"}
    rv_wrong_pw = client.post("/api/login", json=data)
    assert rv_wrong_pw.status_code == 401
    untouched = User.find_by_email("admin@localcrag.invalid.org")
    assert untouched.last_login_at is None
    assert untouched.last_seen_at is None
    res_wrong_pw = rv_wrong_pw.json
    assert res_wrong_pw["message"] == ResponseMessage.WRONG_CREDENTIALS.value

    data = {"email": "wrongadmin@localcrag.invalid.org", "password": "admin"}
    rv_wrong_email = client.post("/api/login", json=data)
    assert rv_wrong_email.status_code == 401
    res_wrong_email = rv_wrong_email.json
    assert res_wrong_email["message"] == ResponseMessage.WRONG_CREDENTIALS.value


def _as_utc(value):
    if value.tzinfo is None:
        return pytz.utc.localize(value)
    return value.astimezone(pytz.utc)


def _age_session(auth, minutes):
    stored = db.session.get(Session, hash_token(auth.session_id))
    stored.last_used_at = datetime.now(pytz.utc) - timedelta(minutes=minutes)


def test_last_seen_follows_use_of_the_session(client, admin_token):
    admin = User.find_by_email("admin@localcrag.invalid.org")
    admin.last_seen_at = datetime.now(pytz.utc) - timedelta(hours=2)
    _age_session(admin_token, 10)
    db.session.commit()

    rv = client.get("/api/me", token=admin_token)
    assert rv.status_code == 200
    db.session.refresh(admin)
    assert _as_utc(admin.last_seen_at) > datetime.now(pytz.utc) - timedelta(minutes=1)


def test_last_seen_is_not_rewritten_within_a_few_minutes(client, admin_token):
    admin = User.find_by_email("admin@localcrag.invalid.org")
    admin.last_seen_at = datetime.now(pytz.utc) - timedelta(minutes=2)
    _age_session(admin_token, 2)
    db.session.commit()
    db.session.refresh(admin)
    stored = admin.last_seen_at

    rv = client.get("/api/me", token=admin_token)
    assert rv.status_code == 200
    db.session.refresh(admin)
    assert admin.last_seen_at == stored


def test_successful_logout(client, admin_token):
    rv = client.post("/api/logout", token=admin_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["message"] == ResponseMessage.ACCESS_TOKEN_REVOKED.value
    assert Session.query.filter_by(id=hash_token(admin_token.session_id)).first() is None


def test_logout_without_session(client):
    rv = client.post("/api/logout")
    assert rv.status_code == 401
    res = rv.json
    assert res["message"] == ResponseMessage.UNAUTHORIZED.value


def test_me_with_session(client, admin_token):
    rv = client.get("/api/me", token=admin_token)
    assert rv.status_code == 200
    assert rv.json["user"]["email"] == "admin@localcrag.invalid.org"


def test_me_without_session(client):
    rv = client.get("/api/me")
    assert rv.status_code == 401


def test_csrf_required_for_mutating_authenticated_request(client, admin_token):
    rv = client.post(
        "/api/logout",
        headers={
            "Cookie": f"lc_session={admin_token.session_id}; lc_csrf={admin_token.csrf_token}",
            # deliberately omit X-CSRF-Token
        },
    )
    assert rv.status_code == 401


def test_csrf_header_must_match_the_session_token(client, admin_token):
    wrong = "x" * len(admin_token.csrf_token)
    rv = client.post(
        "/api/logout",
        headers={
            "Cookie": f"lc_session={admin_token.session_id}; lc_csrf={wrong}",
            "X-CSRF-Token": wrong,
        },
    )
    assert rv.status_code == 401
    rv = client.post(
        "/api/logout",
        headers={
            "Cookie": f"lc_session={admin_token.session_id}; lc_csrf={admin_token.csrf_token}",
            "X-CSRF-Token": wrong,
        },
    )
    assert rv.status_code == 401


def test_csrf_tokens_match_only_when_all_are_equal_strings():
    from util.auth_session import _tokens_match

    assert _tokens_match("abc", "abc", "abc")
    assert not _tokens_match("abc", "abc", "abd")
    assert not _tokens_match("abc", None, "abc")
    assert not _tokens_match("", "", "")
    assert not _tokens_match("äbc", "abc", "abc")
    assert _tokens_match("äbc", "äbc", "äbc")


def test_forgot_password_is_rate_limited(client, smtp_mock):
    from util.rate_limit import reset_mail_rate_limits

    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        # Different recipients, so only the per-client limit applies.
        for index in range(5):
            rv = client.post("/api/forgot-password", json={"email": f"nobody{index}@example.com"})
            assert rv.status_code == 200
        limited = client.post("/api/forgot-password", json={"email": "nobody5@example.com"})
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_forgot_password_unknown_email_matches_success(client, smtp_mock):
    data = {
        "email": "feliks@fengelmann.de",
    }
    rv = client.post("/api/forgot-password", json=data)
    assert rv.status_code == 200
    res = rv.json
    assert res["message"] == ResponseMessage.RESET_PASSWORD_MAIL_SENT.value
    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 0


def test_forgot_password_successful(client, smtp_mock):
    from email import message_from_string

    data = {
        "email": "admin@localcrag.invalid.org",
    }
    rv = client.post("/api/forgot-password", json=data)
    assert rv.status_code == 200
    res = rv.json
    assert res["message"] == ResponseMessage.RESET_PASSWORD_MAIL_SENT.value
    assert smtp_mock.return_value.__enter__.return_value.login.call_count == 1
    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 1
    assert smtp_mock.return_value.__enter__.return_value.quit.call_count == 1
    raw = smtp_mock.return_value.__enter__.return_value.sendmail.call_args[0][2]
    mail = message_from_string(raw)
    html_part = mail.get_payload()[0]
    html = html_part.get_payload(decode=True).decode(html_part.get_content_charset() or "utf-8")
    assert "reset-password#" in html
    assert "reset-password/" not in html


def test_forgot_password_stores_the_link_time_in_utc(client, smtp_mock, monkeypatch):
    # A process clock far from the database time zone must not move the link's age.
    monkeypatch.setenv("TZ", "Etc/GMT+12")
    time.tzset()
    try:
        rv = client.post("/api/forgot-password", json={"email": "admin@localcrag.invalid.org"})
    finally:
        monkeypatch.undo()
        time.tzset()
    assert rv.status_code == 200
    db.session.expire_all()
    created = User.find_by_email("admin@localcrag.invalid.org").reset_password_hash_created
    assert abs(datetime.now(pytz.utc) - created) < timedelta(minutes=1)


def _mail_count(smtp_mock):
    return smtp_mock.return_value.__enter__.return_value.sendmail.call_count


def test_forgot_password_again_mails_the_same_link(client, smtp_mock):
    email = "admin@localcrag.invalid.org"
    assert client.post("/api/forgot-password", json={"email": email}).status_code == 200
    first = mailed_token(smtp_mock, email, "reset-password#")
    stored = User.find_by_email(email)
    first_hash, first_created = stored.reset_password_hash, stored.reset_password_hash_created

    assert client.post("/api/forgot-password", json={"email": email.upper()}).status_code == 200
    assert _mail_count(smtp_mock) == 2
    assert mailed_token(smtp_mock, email, "reset-password#") == first
    db.session.expire_all()
    stored = User.find_by_email(email)
    assert stored.reset_password_hash == first_hash == hash_token(first)
    assert stored.reset_password_hash_created == first_created

    reset = client.post("/api/reset-password", json={"resetPasswordHash": first, "newPassword": "Harbor-Lantern-47"})
    assert reset.status_code == 202

    # A used link is gone, so the next request gets a new one.
    assert client.post("/api/forgot-password", json={"email": email}).status_code == 200
    assert mailed_token(smtp_mock, email, "reset-password#") != first


def test_forgot_password_replaces_a_link_close_to_expiry(client, smtp_mock, monkeypatch):
    email = "admin@localcrag.invalid.org"
    assert client.post("/api/forgot-password", json={"email": email}).status_code == 200
    first = mailed_token(smtp_mock, email, "reset-password#")

    monkeypatch.setattr("util.token_hash.REISSUED_LINK_MAX_AGE", timedelta(0))
    assert client.post("/api/forgot-password", json={"email": email}).status_code == 200
    second = mailed_token(smtp_mock, email, "reset-password#")
    assert second != first
    db.session.expire_all()
    assert User.find_by_email(email).reset_password_hash == hash_token(second)


def test_forgot_password_replaces_a_link_it_cannot_work_out_again(client, smtp_mock):
    # Links from before this scheme, and links issued under another SECRET_KEY.
    email = "admin@localcrag.invalid.org"
    user = User.find_by_email(email)
    user.reset_password_hash = hash_token(uuid4())
    user.reset_password_hash_created = datetime.now(pytz.utc)
    db.session.add(user)
    db.session.commit()

    assert client.post("/api/forgot-password", json={"email": email}).status_code == 200
    second = mailed_token(smtp_mock, email, "reset-password#")
    db.session.expire_all()
    assert User.find_by_email(email).reset_password_hash == hash_token(second)

    old_key = current_app.config["SECRET_KEY"]
    current_app.config["SECRET_KEY"] = "another-key"
    try:
        assert client.post("/api/forgot-password", json={"email": email}).status_code == 200
    finally:
        current_app.config["SECRET_KEY"] = old_key
    third = mailed_token(smtp_mock, email, "reset-password#")
    assert third != second
    db.session.expire_all()
    assert User.find_by_email(email).reset_password_hash == hash_token(third)


def test_link_tokens_differ_by_purpose_account_and_time(client):
    issued = datetime.now(pytz.utc)
    tokens = {
        _derived_link_token("reset-password", "a@example.com", issued),
        _derived_link_token("activation", "a@example.com", issued),
        _derived_link_token("reset-password", "b@example.com", issued),
        _derived_link_token("reset-password", "a@example.com", issued + timedelta(microseconds=1)),
    }
    assert len(tokens) == 4
    assert all(UUID(token).version == 4 for token in tokens)
    # The database may hand the time back in another zone. The token must not depend on that.
    elsewhere = issued.astimezone(pytz.timezone("Asia/Kolkata"))
    assert _derived_link_token("reset-password", "a@example.com", elsewhere) in tokens


def test_resend_activation_unknown_email_matches_success(client, smtp_mock):
    rv = client.post("/api/resend-activation", json={"email": "nobody-activation@example.com"})
    assert rv.status_code == 200
    assert rv.json["message"] == ResponseMessage.ACTIVATION_MAIL_SENT.value
    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 0


def test_resend_activation_ignores_an_active_account(client, smtp_mock):
    rv = client.post("/api/resend-activation", json={"email": "admin@localcrag.invalid.org"})
    assert rv.status_code == 200
    assert rv.json["message"] == ResponseMessage.ACTIVATION_MAIL_SENT.value
    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 0
    assert User.find_by_email("admin@localcrag.invalid.org").activation_hash is None


def test_resend_activation_keeps_the_link_and_the_password(client, smtp_mock):
    from email import message_from_string

    email = "resend-me@example.com"
    password = "chosen-password-1"
    registered = client.post(
        "/api/users",
        json={
            "firstname": "Ada",
            "lastname": "Resend",
            "email": email,
            "password": password,
        },
    )
    assert registered.status_code == 200
    user = User.find_by_email(email)
    old_token = mailed_token(smtp_mock, email, "activate-account#")
    old_hash = str(user.activation_hash)
    password_hash = user.password

    rv = client.post("/api/resend-activation", json={"email": email.upper()})
    assert rv.status_code == 200
    assert rv.json["message"] == ResponseMessage.ACTIVATION_MAIL_SENT.value

    stored = User.find_by_email(email)
    assert stored.password == password_hash
    assert User.verify_hash(password, stored.password)
    assert stored.activated is False
    # Anyone may ask for this mail, so the link from the registration mail has to keep working.
    assert str(stored.activation_hash) == old_hash

    token = mailed_token(smtp_mock, email, "activate-account#")
    assert token == old_token
    assert stored.activation_hash == hash_token(token)
    details = client.post("/api/activate-account/details", json={"activationHash": token})
    assert details.status_code == 200
    assert details.json == {"hasPassword": True}

    raw = smtp_mock.return_value.__enter__.return_value.sendmail.call_args[0][2]
    mail = message_from_string(raw)
    html_part = mail.get_payload()[0]
    html = html_part.get_payload(decode=True).decode(html_part.get_content_charset() or "utf-8")
    assert f"activate-account#{token}" in html
    assert f"activate-account/{token}" not in html
    assert "valid for 24 hours" in html
    assert "resend-activation" in html
    assert "password you chose during registration" in html
    assert password not in html
    assert "background-color: #eee" not in html


def test_resend_activation_for_a_passkey_account(client, smtp_mock):
    from email import message_from_string

    email = "resend-passkey@example.com"
    registered = client.post(
        "/api/users",
        json={
            "firstname": "Ada",
            "lastname": "Passkey",
            "email": email,
            "password": "chosen-password-1",
        },
    )
    assert registered.status_code == 200
    user = User.find_by_email(email)
    user.password = None
    db.session.add(user)
    db.session.commit()

    rv = client.post("/api/resend-activation", json={"email": email})
    assert rv.status_code == 200
    assert rv.json["message"] == ResponseMessage.ACTIVATION_MAIL_SENT.value
    stored = User.find_by_email(email)
    assert stored.password is None

    raw = smtp_mock.return_value.__enter__.return_value.sendmail.call_args[0][2]
    mail = message_from_string(raw)
    html_part = mail.get_payload()[0]
    html = html_part.get_payload(decode=True).decode(html_part.get_content_charset() or "utf-8")
    assert "with a passkey" in html
    token = mailed_token(smtp_mock, email, "activate-account#")
    assert stored.activation_hash == hash_token(token)
    details = client.post("/api/activate-account/details", json={"activationHash": token})
    assert details.json == {"hasPassword": False}


def test_resend_activation_is_rate_limited(client, smtp_mock):
    from util.rate_limit import reset_mail_rate_limits

    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        for _ in range(3):
            rv = client.post("/api/resend-activation", json={"email": "nobody-activation@example.com"})
            assert rv.status_code == 200
        limited = client.post("/api/resend-activation", json={"email": "nobody-activation@example.com"})
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_reset_password_hash_not_found(client):
    data = {"resetPasswordHash": "abcdefg", "newPassword": "wgowieuhgfwoeughweoguhwegiwhe"}
    rv = client.post("/api/reset-password", json=data)
    assert rv.status_code == 401
    res = rv.json
    assert res["message"] == ResponseMessage.RESET_PASSWORD_HASH_INVALID.value


def test_reset_password_is_rate_limited(client):
    from util.rate_limit import reset_mail_rate_limits

    data = {"resetPasswordHash": "abcdefg", "newPassword": "wgowieuhgfwoeughweoguhwegiwhe"}
    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        for _ in range(10):
            assert client.post("/api/reset-password", json=data).status_code == 401
        limited = client.post("/api/reset-password", json=data)
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_activate_account_is_rate_limited(client, mocker):
    from util.rate_limit import reset_mail_rate_limits

    user = User.find_by_email("member@localcrag.invalid.org")
    token = str(uuid4())
    user.activated = False
    user.activation_hash = hash_token(token)
    user.activation_hash_created = datetime.now(pytz.utc)
    db.session.add(user)
    db.session.commit()
    verify = mocker.spy(User, "verify_hash")
    data = {"activationHash": token, "email": user.email, "password": "wrong"}

    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        for _ in range(10):
            assert client.post("/api/activate-account", json=data).status_code == 401
        assert verify.call_count == 10
        # The right password is refused too once the limit is used up, and no hash runs.
        limited = client.post("/api/activate-account", json={**data, "password": "member"})
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
        assert verify.call_count == 10
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_reset_password_hash_expired(client):
    # Manually add a hash with expired date to the user
    user = User.find_by_email("admin@localcrag.invalid.org")
    reset_hash = uuid4()
    user.reset_password_hash = hash_token(reset_hash)
    user.reset_password_hash_created = datetime.now(pytz.utc) - timedelta(hours=24, seconds=1)
    db.session.add(user)
    db.session.commit()

    data = {"resetPasswordHash": reset_hash, "newPassword": "wgowieuhgfwoeughweoguhwegiwhe"}
    rv = client.post("/api/reset-password", json=data)
    assert rv.status_code == 401
    res = rv.json
    assert res["message"] == ResponseMessage.RESET_PASSWORD_HASH_INVALID.value


def test_reset_password_password_too_short(client):
    # Manually add a hash to the user
    user = User.find_by_email("admin@localcrag.invalid.org")
    reset_hash = uuid4()
    user.reset_password_hash = hash_token(reset_hash)
    user.reset_password_hash_created = datetime.now(pytz.utc)
    db.session.add(user)
    db.session.commit()

    data = {"resetPasswordHash": reset_hash, "newPassword": "1234567"}
    rv = client.post("/api/reset-password", json=data)
    assert rv.status_code == 400
    res = rv.json
    assert res["message"] == ResponseMessage.PASSWORD_TOO_SHORT.value


def test_reset_password_success(client):
    # Manually add a hash to the user
    user = User.find_by_email("admin@localcrag.invalid.org")
    reset_hash = uuid4()
    user.reset_password_hash = hash_token(reset_hash)
    user.reset_password_hash_created = datetime.now(pytz.utc)
    db.session.add(user)
    db.session.commit()

    data = {"resetPasswordHash": reset_hash, "newPassword": "wgowieuhgfwoeughweoguhwegiwhe"}
    rv = client.post("/api/reset-password", json=data)
    assert rv.status_code == 202
    res = rv.json
    assert res["message"] == ResponseMessage.PASSWORD_RESET.value
    assert "accessToken" not in res
    assert res["user"]["email"] == user.email
    assert res["user"]["id"] == str(user.id)
    assert res["user"]["accountLanguage"] == user.account_settings.language
    assert res["user"]["timeCreated"] is not None
    assert res["user"]["timeUpdated"] is not None
    assert res["user"]["avatar"] is None
    assert res["user"]["passwordChangedAt"] is not None
    stored = User.find_by_email("admin@localcrag.invalid.org")
    assert stored.password_changed_at is not None
    assert any("lc_session=" in c for c in rv.headers.getlist("Set-Cookie"))


def test_token_user_does_not_exist(client, member_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    db.session.delete(member)

    change_pw_data = {"oldPassword": "member", "newPassword": "testPassword"}
    rv = client.put("/api/change-password", token=member_token, json=change_pw_data)
    assert rv.status_code == 401
    res = rv.json
    assert res["message"] == ResponseMessage.UNAUTHORIZED.value


def test_logged_out_session_rejected(client, member_token):
    from util.auth_session import CSRF_COOKIE_NAME, SESSION_COOKIE_NAME

    stale_session_id = member_token.session_id
    stale_csrf = member_token.csrf_token
    rv = client.post("/api/logout", token=member_token)
    assert rv.status_code == 200
    assert Session.query.filter_by(id=hash_token(stale_session_id)).first() is None

    client.set_cookie(SESSION_COOKIE_NAME, stale_session_id)
    client.set_cookie(CSRF_COOKIE_NAME, stale_csrf)
    change_pw_data = {"oldPassword": "member", "newPassword": "testPassword"}
    rv = client.put(
        "/api/change-password",
        headers={
            "Cookie": f"{SESSION_COOKIE_NAME}={stale_session_id}; {CSRF_COOKIE_NAME}={stale_csrf}",
            "X-CSRF-Token": stale_csrf,
        },
        json=change_pw_data,
    )
    assert rv.status_code == 401


def test_successful_change_password(client, member_token):
    change_pw_data = {"oldPassword": "member", "newPassword": "[vb+xLGgU?+Z]nXD3HmO"}
    rv = client.put("/api/change-password", token=member_token, json=change_pw_data)
    assert rv.status_code == 201
    res = rv.json
    assert res["message"] == ResponseMessage.PASSWORD_CHANGED.value
    stored = User.find_by_email("member@localcrag.invalid.org")
    assert stored.password_changed_at is not None
    me = client.get("/api/users/member-member", token=member_token)
    assert me.json["passwordChangedAt"] is not None


def test_change_password_drops_reset_and_email_links(client, member_token):
    user = User.find_by_email("member@localcrag.invalid.org")
    reset_hash = str(uuid4())
    email_hash = str(uuid4())
    cancel_hash = str(uuid4())
    user.reset_password_hash = hash_token(reset_hash)
    user.reset_password_hash_created = datetime.now(pytz.utc)
    user.new_email = "moved-member@example.com"
    user.new_email_hash = hash_token(email_hash)
    user.new_email_cancel_hash = hash_token(cancel_hash)
    user.new_email_hash_created = datetime.now(pytz.utc)
    db.session.add(user)
    db.session.commit()

    rv = client.put(
        "/api/change-password",
        token=member_token,
        json={"oldPassword": "member", "newPassword": "[vb+xLGgU?+Z]nXD3HmO"},
    )
    assert rv.status_code == 201
    stored = User.find_by_email("member@localcrag.invalid.org")
    assert stored.reset_password_hash is None
    assert stored.new_email is None
    assert stored.new_email_hash is None
    assert stored.new_email_cancel_hash is None

    reset = client.post(
        "/api/reset-password",
        json={"resetPasswordHash": reset_hash, "newPassword": "Harbor-Lantern-47"},
    )
    assert reset.status_code == 401
    change = client.put("/api/account/change-email", json={"newEmailHash": email_hash})
    assert change.status_code == 401
    cancel = client.put("/api/account/change-email/cancel", json={"newEmailHash": cancel_hash})
    assert cancel.status_code == 401
    assert User.find_by_email("moved-member@example.com") is None


def test_change_password_keeps_this_session_and_drops_others(client, member_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    other = Session.create_for_user(member, timedelta(days=1))
    other_id = other.id
    db.session.commit()

    rv = client.put(
        "/api/change-password",
        token=member_token,
        json={"oldPassword": "member", "newPassword": "[vb+xLGgU?+Z]nXD3HmO"},
    )
    assert rv.status_code == 201
    assert Session.query.filter_by(id=other_id).first() is None
    assert Session.query.filter_by(id=hash_token(member_token.session_id)).first() is not None
    still_signed_in = client.get("/api/me", token=member_token)
    assert still_signed_in.status_code == 200


def test_reset_password_revokes_existing_sessions(client, admin_token):
    user = User.find_by_email("admin@localcrag.invalid.org")
    reset_hash = uuid4()
    user.reset_password_hash = hash_token(reset_hash)
    user.reset_password_hash_created = datetime.now(pytz.utc)
    db.session.add(user)
    db.session.commit()

    rv = client.post(
        "/api/reset-password",
        json={"resetPasswordHash": reset_hash, "newPassword": "wgowieuhgfwoeughweoguhwegiwhe"},
    )
    assert rv.status_code == 202
    assert Session.query.filter_by(id=hash_token(admin_token.session_id)).first() is None
    me = client.get("/api/me", token=admin_token)
    assert me.status_code == 401


def test_change_password_keeps_only_the_current_session(client, member_token, admin_token):
    from types import SimpleNamespace

    member = User.find_by_email("member@localcrag.invalid.org")
    other = Session.create_for_user(member, timedelta(days=1))
    db.session.commit()
    other_auth = SimpleNamespace(session_id=other.cookie_value, csrf_token=other.csrf_token)
    assert client.get("/api/me", token=other_auth).status_code == 200

    rv = client.put(
        "/api/change-password",
        token=member_token,
        json={"oldPassword": "member", "newPassword": "[vb+xLGgU?+Z]nXD3HmO"},
    )
    assert rv.status_code == 201

    # The session that changed the password stays, every other one of this user ends.
    assert client.get("/api/me", token=member_token).status_code == 200
    assert client.get("/api/me", token=other_auth).status_code == 401
    assert Session.query.filter_by(id=hash_token(other_auth.session_id)).first() is None
    # Other users are not affected.
    assert client.get("/api/me", token=admin_token).status_code == 200


def test_change_password_password_too_short(client, member_token):
    change_pw_data = {"oldPassword": "member", "newPassword": "1234567"}
    rv = client.put("/api/change-password", token=member_token, json=change_pw_data)
    assert rv.status_code == 400
    res = rv.json
    assert res["message"] == ResponseMessage.PASSWORD_TOO_SHORT.value


def test_change_password_password_old_pw_incorrect(client, member_token):
    change_pw_data = {"oldPassword": "incorrectpassword", "newPassword": "fengelmann2"}
    rv = client.put("/api/change-password", token=member_token, json=change_pw_data)
    assert rv.status_code == 401
    res = rv.json
    assert res["message"] == ResponseMessage.OLD_PASSWORD_INCORRECT.value


def test_cannot_promote_superadmins(client, admin_token):
    user = User.find_by_email("superadmin@localcrag.invalid.org")
    data = {
        "promotionTarget": "USER",
    }
    rv = client.put(f"/api/users/{user.id}/promote", token=admin_token, json=data)
    assert rv.status_code == 401


def test_cannot_promote_own_user(client, admin_token):
    user = User.find_by_email("admin@localcrag.invalid.org")
    data = {
        "promotionTarget": "USER",
    }
    rv = client.put(f"/api/users/{user.id}/promote", token=admin_token, json=data)
    assert rv.status_code == 409


def test_permission_levels(client, user_token, member_token, moderator_token, any_file):
    admin = User.find_by_email("admin@localcrag.invalid.org")

    # Test USER+MEMBER permissions
    for tok in [user_token, member_token]:
        data = {"promotionTarget": "MODERATOR"}

        # Test to access admin resource
        rv = client.delete(f"/api/users/{admin.id}", token=tok, json=data)
        assert rv.status_code == 401

        # Test to access moderator resource
        crag_data = {
            "name": "Glees",
            "description": "Fodere et scandere.",
            "shortDescription": "Fodere et scandere 2.",
            "rules": "Parking only on Saturday and Sunday.",
            "rulesTitle": None,
            "portraitImage": str(any_file.id),
            "lat": 12.13,
            "lng": 42.42,
            "secret": False,
            "condicasterCragId": None,
            "closureSchedules": [],
        }

        rv = client.post("/api/crags", token=user_token, json=crag_data)
        assert rv.status_code == 401

    # Test MODERATOR permissions
    # Test to access admin resource
    rv = client.delete(f"/api/users/{admin.id}", token=moderator_token, json=data)
    assert rv.status_code == 401

    # Test to access moderator resource
    crag_data = {
        "name": "Glees",
        "description": "Fodere et scandere.",
        "shortDescription": "Fodere et scandere 2.",
        "rules": "Parking only on Saturday and Sunday.",
        "rulesTitle": None,
        "portraitImage": str(any_file.id),
        "mapMarkers": [
            {
                "lat": 12.13,
                "lng": 42.42,
                "type": MapMarkerType.CRAG.value,
                "description": None,
                "name": None,
            }
        ],
        "secret": False,
        "condicasterCragId": None,
        "closureSchedules": [],
    }

    rv = client.post("/api/crags", token=moderator_token, json=crag_data)
    assert rv.status_code == 201


def test_passlib_compatibility():
    # passlib.hash.pbkdf2_sha256.hash("abc")
    hash1 = "$pbkdf2-sha256$29000$2HtPiVGKEcKYU2pt7R1jTA$wXMP6Wpr6FdM2Pnb.bMG0nVBmBmaX6WzPm2g0.GVHIU"
    # passlib.hash.pbkdf2_sha256.hash("⚡🏜️🦥")
    hash2 = "$pbkdf2-sha256$29000$bo3xvtc6pzTm/F9L6V2LMQ$9voplTQmhlXiJakG38j/e5QMOGZmfA5xbQtE2Xf5XKE"
    assert User.verify_hash("abc", hash1), "Hashing compatilibity error"
    assert User.verify_hash("⚡🏜️🦥", hash2), "Unicode hashing compatibility error"


def _login_from(client, address, email="admin@localcrag.invalid.org", password="wrongpw"):
    return client.post(
        "/api/login",
        json={"email": email, "password": password},
        headers={"X-Forwarded-For": address},
    )


def _with_rate_limits(test):
    """Runs a test with the limiter on and one trusted proxy, so each address gets its own bucket."""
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


def _small_login_limits(mocker, per_address=3, account=12):
    import resources.auth_resources as auth_resources

    mocker.patch.object(auth_resources, "LOGIN_FAILURE_PER_ADDRESS_MAX", per_address)
    mocker.patch.object(auth_resources, "LOGIN_FAILURE_ACCOUNT_MAX", account)


def test_failed_logins_from_one_address_do_not_lock_out_the_owner(client):
    from sqlalchemy import delete

    from models.rate_limit_hit import RateLimitHit

    def run():
        # Spread over time, one address can send more attempts than the per-address limit
        # on all logins lets through at once. Dropping those rows stands in for the wait.
        for attempt in range(25):
            if attempt % 5 == 0:
                with db.engine.begin() as connection:
                    connection.execute(delete(RateLimitHit).where(RateLimitHit.bucket == "login"))
            expected = 401 if attempt < 10 else 429
            assert _login_from(client, "203.0.113.1").status_code == expected
        # The address that guessed is blocked, even with the right password.
        blocked = _login_from(client, "203.0.113.1", password="admin")
        assert blocked.status_code == 429
        assert blocked.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
        # The owner, from another address, still gets in.
        assert _login_from(client, "198.51.100.1", password="admin").status_code == 202

    _with_rate_limits(run)


def test_only_failed_logins_count(client, mocker):
    _small_login_limits(mocker)

    def run():
        for _ in range(5):
            assert _login_from(client, "203.0.113.1", password="admin").status_code == 202
        for _ in range(3):
            assert _login_from(client, "203.0.113.1").status_code == 401
        assert _login_from(client, "203.0.113.1", password="admin").status_code == 429

    _with_rate_limits(run)


def test_login_limits_failures_per_account_across_addresses(client, mocker):
    _small_login_limits(mocker)

    def run():
        for index in range(12):
            assert _login_from(client, f"203.0.113.{index}").status_code == 401
        # Past the account ceiling a fresh address does not help, not even with the right password.
        locked = _login_from(client, "198.51.100.1", password="admin")
        assert locked.status_code == 429
        assert locked.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
        # The same holds for an address without an account, so the limit reveals nothing.
        for _ in range(3):
            assert _login_from(client, "192.0.2.1", email="nobody@localcrag.invalid.org").status_code == 401
        assert _login_from(client, "192.0.2.1", email="nobody@localcrag.invalid.org").status_code == 429
        for index in range(9):
            assert _login_from(client, f"203.0.113.{index}", email="nobody@localcrag.invalid.org").status_code == 401
        assert _login_from(client, "198.51.100.2", email="nobody@localcrag.invalid.org").status_code == 429
        # Other accounts are not affected.
        other = _login_from(client, "203.0.113.1", email="moderator@localcrag.invalid.org")
        assert other.status_code == 401

    _with_rate_limits(run)


def test_successful_login_clears_only_its_own_address(client, mocker):
    _small_login_limits(mocker)

    def run():
        for _ in range(2):
            assert _login_from(client, "203.0.113.1").status_code == 401
        assert _login_from(client, "203.0.113.1", password="admin").status_code == 202
        # This address starts over.
        for _ in range(3):
            assert _login_from(client, "203.0.113.1").status_code == 401
        assert _login_from(client, "203.0.113.1").status_code == 429
        # The account-wide count was not reset: 5 failures so far, 7 more reach the ceiling.
        for index in range(7):
            assert _login_from(client, f"192.0.2.{index}").status_code == 401
        assert _login_from(client, "198.51.100.1", password="admin").status_code == 429

    _with_rate_limits(run)


def test_password_reset_clears_the_failure_counts(client, mocker):
    from resources.auth_resources import apply_password_reset

    _small_login_limits(mocker)

    def run():
        for _ in range(3):
            assert _login_from(client, "203.0.113.1").status_code == 401
        for index in range(9):
            assert _login_from(client, f"192.0.2.{index}").status_code == 401
        assert _login_from(client, "198.51.100.1", password="admin").status_code == 429
        user = User.find_by_email("admin@localcrag.invalid.org")
        apply_password_reset(user, User.generate_hash("a-new-password-1"))
        db.session.commit()
        assert _login_from(client, "203.0.113.1", password="a-new-password-1").status_code == 202
        assert _login_from(client, "198.51.100.2", password="a-new-password-1").status_code == 202

    _with_rate_limits(run)


def test_login_hashes_for_unknown_and_passwordless_accounts(client, mocker):
    verify = mocker.spy(User, "verify_hash")

    unknown = client.post("/api/login", json={"email": "nobody@localcrag.invalid.org", "password": "admin"})
    assert unknown.status_code == 401
    assert verify.call_count == 1

    user = User.find_by_email("user@localcrag.invalid.org")
    user.password = None
    db.session.add(user)
    db.session.commit()
    passwordless = client.post("/api/login", json={"email": "user@localcrag.invalid.org", "password": "admin"})
    assert passwordless.status_code == 401
    assert passwordless.json["message"] == ResponseMessage.WRONG_CREDENTIALS.value
    assert verify.call_count == 2


def _forgot_password_from(client, address, email="admin@localcrag.invalid.org"):
    return client.post("/api/forgot-password", json={"email": email}, headers={"X-Forwarded-For": address})


def test_reset_mails_to_one_address_are_limited_across_clients(client, smtp_mock):
    def run():
        for index in range(15):
            assert _forgot_password_from(client, f"203.0.113.{index}").status_code == 200
        limited = _forgot_password_from(client, "198.51.100.1", email="ADMIN@localcrag.invalid.org")
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
        # Another recipient is not affected.
        assert _forgot_password_from(client, "198.51.100.2", email="moderator@localcrag.invalid.org").status_code == 200

    _with_rate_limits(run)


def test_one_client_cannot_use_up_the_reset_mails_of_an_address(client, smtp_mock):
    def run():
        for _ in range(3):
            assert _forgot_password_from(client, "203.0.113.1").status_code == 200
        limited = _forgot_password_from(client, "203.0.113.1")
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
        # Rejected requests do not count against the recipient, and the owner can still ask.
        _forgot_password_from(client, "203.0.113.1")
        assert _forgot_password_from(client, "198.51.100.1").status_code == 200
        # Unknown addresses behave the same.
        for _ in range(3):
            assert _forgot_password_from(client, "192.0.2.1", email="nobody@example.com").status_code == 200
        assert _forgot_password_from(client, "192.0.2.1", email="nobody@example.com").status_code == 429

    _with_rate_limits(run)


def _signup_from(client, address, email, passkey=False):
    if passkey:
        return client.post(
            "/api/passkeys/signup/options",
            json={"firstname": "A", "lastname": "B", "email": email},
            headers={"X-Forwarded-For": address},
        )
    return client.post(
        "/api/users",
        json={"firstname": "A", "lastname": "B", "email": email, "password": "chosen-password-1"},
        headers={"X-Forwarded-For": address},
    )


def test_password_and_passkey_signup_share_the_recipient_limit(client, smtp_mock):
    def run():
        email = "flooded@example.com"
        # One client: password and passkey sign-ups count against the same per-address limit.
        for passkey in (False, True, False):
            assert _signup_from(client, "203.0.113.1", email, passkey=passkey).status_code == 200
        assert _signup_from(client, "203.0.113.1", email, passkey=True).status_code == 429
        # All clients together: the overall cap still holds.
        for index in range(12):
            assert _signup_from(client, f"192.0.2.{index}", email, passkey=index % 2 == 0).status_code == 200
        limited = _signup_from(client, "198.51.100.1", email)
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
        # Another recipient is not affected.
        assert _signup_from(client, "198.51.100.1", "someone-else@example.com").status_code == 200

    _with_rate_limits(run)


def test_one_client_cannot_use_up_the_signup_mails_of_an_address(client, smtp_mock):
    def run():
        email = "victim-signup@example.com"
        for _ in range(3):
            assert _signup_from(client, "203.0.113.1", email).status_code == 200
        assert _signup_from(client, "203.0.113.1", email).status_code == 429
        # The owner signs up from another client and gets the activation mail.
        sendmail = smtp_mock.return_value.__enter__.return_value.sendmail
        sent_before = sendmail.call_count
        assert _signup_from(client, "198.51.100.1", email, passkey=True).status_code == 200
        assert _signup_from(client, "198.51.100.2", email).status_code == 200
        assert sendmail.call_count > sent_before

    _with_rate_limits(run)


def _resend_activation_from(client, address, email):
    return client.post("/api/resend-activation", json={"email": email}, headers={"X-Forwarded-For": address})


def test_one_client_cannot_use_up_the_activation_mails_of_an_address(client, smtp_mock):
    def run():
        user = User.find_by_email("user@localcrag.invalid.org")
        user.activated = False
        db.session.add(user)
        db.session.commit()
        sendmail = smtp_mock.return_value.__enter__.return_value.sendmail

        for _ in range(3):
            assert _resend_activation_from(client, "203.0.113.1", user.email).status_code == 200
        limited = _resend_activation_from(client, "203.0.113.1", user.email)
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
        # The owner asks from another client and still gets the mail.
        sent_before = sendmail.call_count
        assert _resend_activation_from(client, "198.51.100.1", user.email).status_code == 200
        assert sendmail.call_count == sent_before + 1

    _with_rate_limits(run)


def test_activation_mails_to_one_address_are_limited_across_clients(client, smtp_mock):
    def run():
        email = "nobody-activation@example.com"
        for index in range(15):
            assert _resend_activation_from(client, f"203.0.113.{index}", email).status_code == 200
        limited = _resend_activation_from(client, "198.51.100.1", email.upper())
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
        # Another recipient is not affected.
        assert _resend_activation_from(client, "198.51.100.1", "other-activation@example.com").status_code == 200

    _with_rate_limits(run)


def test_session_check_accepts_every_role(client, user_token, member_token, moderator_token, admin_token):
    for token in (user_token, member_token, moderator_token, admin_token):
        rv = client.get("/api/session-check", token=token)
        assert rv.status_code == 204
        assert rv.data == b""
        assert "Set-Cookie" not in rv.headers


def test_session_check_without_session(client):
    rv = client.get("/api/session-check")
    assert rv.status_code == 401
    assert rv.json["message"] == ResponseMessage.UNAUTHORIZED.value


def test_session_check_rejects_unknown_expired_and_ended_sessions(client, member_token, admin_token):
    from util.auth_session import SESSION_COOKIE_NAME

    rv = client.get("/api/session-check", headers={"Cookie": f"{SESSION_COOKIE_NAME}=not-a-session"})
    assert rv.status_code == 401

    session = Session.query.filter_by(id=hash_token(admin_token.session_id)).first()
    session.expires_at = datetime.now(pytz.utc) - timedelta(minutes=1)
    rv = client.get("/api/session-check", headers={"Cookie": f"{SESSION_COOKIE_NAME}={admin_token.session_id}"})
    assert rv.status_code == 401

    assert client.post("/api/logout", token=member_token).status_code == 200
    rv = client.get("/api/session-check", headers={"Cookie": f"{SESSION_COOKIE_NAME}={member_token.session_id}"})
    assert rv.status_code == 401


def test_session_check_leaves_the_session_alone(client, member_token):
    session = Session.query.filter_by(id=hash_token(member_token.session_id)).first()
    expires_at = session.expires_at
    csrf_token = session.csrf_token

    rv = client.get("/api/session-check", token=member_token)
    assert rv.status_code == 204

    db.session.expire_all()
    session = Session.query.filter_by(id=hash_token(member_token.session_id)).first()
    assert session.expires_at == expires_at
    assert session.csrf_token == csrf_token
    assert Session.query.filter_by(user_id=session.user_id).count() == 1


def test_session_check_only_answers_get(client, member_token):
    rv = client.post("/api/session-check", token=member_token)
    assert rv.status_code == 405


def test_session_check_matches_the_upload_endpoint(client, user_token, s3_mock):
    """The proxies let an upload through exactly when the upload endpoint would accept its session."""
    user = User.find_by_email("user@localcrag.invalid.org")
    for activated in (True, False):
        user.activated = activated
        check = client.get("/api/session-check", token=user_token)
        upload = client.post("/api/upload", token=user_token, data={}, content_type="multipart/form-data")
        assert check.status_code == 204
        assert upload.status_code == 201

    check = client.get("/api/session-check")
    upload = client.post("/api/upload", data={}, content_type="multipart/form-data")
    assert check.status_code == 401
    assert upload.status_code == 401


def test_client_network_groups_ipv6_by_64():
    from util.rate_limit import client_network

    assert client_network("203.0.113.5") == "203.0.113.5"
    assert client_network("::ffff:203.0.113.5") == "203.0.113.5"
    assert client_network("2001:db8:1:2:aaaa:bbbb:cccc:dddd") == "2001:db8:1:2::/64"
    assert client_network("2001:db8:1:2::1") == client_network("2001:db8:1:2:ffff::9")
    assert client_network("2001:db8:1:2::1") != client_network("2001:db8:1:3::1")
    assert client_network("fe80::1%eth0") == "fe80::/64"
    assert client_network("") == ""
    assert client_network("unix-socket") == "unix-socket"


def test_ipv6_addresses_of_one_64_share_the_login_limit(client):
    def run():
        # Every attempt from a new address of the same /64 counts against one bucket.
        for index in range(10):
            assert _login_from(client, f"2001:db8:1:2::{index + 1:x}").status_code == 401
        limited = _login_from(client, "2001:db8:1:2:ffff:ffff:ffff:fffe", password="admin")
        assert limited.status_code == 429
        # The next /64 is another client.
        assert _login_from(client, "2001:db8:1:3::1", password="admin").status_code == 202

    _with_rate_limits(run)


def test_ipv4_mapped_addresses_count_as_ipv4(client):
    def run():
        for _ in range(5):
            assert _login_from(client, "203.0.113.7").status_code == 401
        for _ in range(5):
            assert _login_from(client, "::ffff:203.0.113.7").status_code == 401
        assert _login_from(client, "203.0.113.7").status_code == 429
        # Neighbouring IPv4 addresses keep their own buckets.
        assert _login_from(client, "203.0.113.8", password="admin").status_code == 202

    _with_rate_limits(run)


def test_known_address_can_log_in_past_the_account_ceiling(client, mocker):
    _small_login_limits(mocker)

    def run():
        assert _login_from(client, "198.51.100.1", password="admin").status_code == 202
        assert _login_from(client, "2001:db8:5:6::1", password="admin").status_code == 202
        for index in range(12):
            assert _login_from(client, f"203.0.113.{index}").status_code == 401
        # Unknown addresses are held at the account ceiling, even with the right password.
        assert _login_from(client, "198.51.100.2", password="admin").status_code == 429
        assert _login_from(client, "2001:db8:5:7::1", password="admin").status_code == 429
        # Where the owner signed in before, the right password still works.
        assert _login_from(client, "198.51.100.1", password="admin").status_code == 202
        assert _login_from(client, "2001:db8:5:6:abcd::2", password="admin").status_code == 202
        # The per-address limit still applies to a known address.
        for _ in range(3):
            assert _login_from(client, "198.51.100.1").status_code == 401
        assert _login_from(client, "198.51.100.1", password="admin").status_code == 429

    _with_rate_limits(run)


def test_address_is_known_only_after_the_second_factor(client, mocker, smtp_mock):
    _small_login_limits(mocker)
    mocker.patch("util.two_factor.generate_numeric_code", return_value="111111")
    user = User.find_by_email("admin@localcrag.invalid.org")
    user.email_two_factor_enabled = True
    db.session.add(user)
    db.session.commit()

    def run():
        started = _login_from(client, "198.51.100.1", password="admin")
        assert started.status_code == 202
        assert "challengeToken" in started.json
        for index in range(12):
            assert _login_from(client, f"203.0.113.{index}").status_code == 401
        # The password alone did not make the address known.
        assert _login_from(client, "198.51.100.1", password="admin").status_code == 429

        completed = client.post(
            "/api/login/two-factor",
            json={"challengeToken": started.json["challengeToken"], "code": "111111"},
            headers={"X-Forwarded-For": "198.51.100.1"},
        )
        assert completed.status_code == 202
        assert _login_from(client, "198.51.100.1", password="admin").status_code == 202

    _with_rate_limits(run)


def test_password_reset_forgets_known_addresses(client, mocker):
    from resources.auth_resources import apply_password_reset

    _small_login_limits(mocker)

    def run():
        assert _login_from(client, "198.51.100.1", password="admin").status_code == 202
        user = User.find_by_email("admin@localcrag.invalid.org")
        apply_password_reset(user, User.generate_hash("a-new-password-1"))
        db.session.commit()
        for index in range(12):
            assert _login_from(client, f"203.0.113.{index}").status_code == 401
        assert _login_from(client, "198.51.100.1", password="a-new-password-1").status_code == 429

    _with_rate_limits(run)


def test_known_addresses_outlive_the_hit_cleanup(client):
    from sqlalchemy import update

    from models.rate_limit_hit import RateLimitHit

    def run():
        assert _login_from(client, "198.51.100.1", password="admin").status_code == 202
        with db.engine.begin() as connection:
            connection.execute(
                update(RateLimitHit)
                .where(RateLimitHit.bucket.like("known-address:%"))
                .values(hit_at=datetime.now(pytz.utc) - timedelta(days=30))
            )
        # Any counted request runs the cleanup of old rows.
        assert _login_from(client, "203.0.113.1").status_code == 401
        with db.engine.begin() as connection:
            rows = connection.execute(
                RateLimitHit.__table__.select().where(RateLimitHit.bucket.like("known-address:%"))
            ).all()
        assert len(rows) == 1

        # Past the lifetime, the next sign-in drops them.
        with db.engine.begin() as connection:
            connection.execute(
                update(RateLimitHit)
                .where(RateLimitHit.bucket.like("known-address:%"))
                .values(hit_at=datetime.now(pytz.utc) - timedelta(days=61))
            )
        assert (
            _login_from(
                client, "198.51.100.2", email="moderator@localcrag.invalid.org", password="moderator"
            ).status_code
            == 202
        )
        with db.engine.begin() as connection:
            rows = connection.execute(
                RateLimitHit.__table__.select().where(RateLimitHit.bucket.like("known-address:%"))
            ).all()
        assert len(rows) == 1

    _with_rate_limits(run)


def test_known_address_can_ask_for_a_reset_past_the_recipient_ceiling(client, smtp_mock):
    def run():
        assert _login_from(client, "198.51.100.1", password="admin").status_code == 202
        for index in range(15):
            assert _forgot_password_from(client, f"203.0.113.{index}").status_code == 200
        assert _forgot_password_from(client, "198.51.100.2").status_code == 429
        assert _forgot_password_from(client, "198.51.100.1").status_code == 200
        # Its own per-address limit still applies.
        for _ in range(2):
            assert _forgot_password_from(client, "198.51.100.1").status_code == 200
        assert _forgot_password_from(client, "198.51.100.1").status_code == 429

    _with_rate_limits(run)
