"""Sensitive account changes on an account with a second factor need the password and a current code."""

import pytest
from flask import current_app

from app import db
from models.passkey_credential import PasskeyCredential
from models.user import User
from tests.conftest import TOTP_TEST_TIME
from tests.test_passkey_resources import ORIGIN, _passkey_for
from util.rate_limit import reset_mail_rate_limits
from util.step_up import clear_step_up_attempts
from util.totp_secret_box import seal_totp_secret
from util.two_factor import (
    CODE_MAIL_ADDRESS_MAX,
    CURRENT_CODE_MAX_ATTEMPTS,
    MAX_ATTEMPTS,
    _decode_secret,
    _hotp,
    generate_totp_secret,
)

pytestmark = pytest.mark.usefixtures("frozen_totp_clock")

EMAIL = "member@localcrag.invalid.org"
PASSWORD = "member"
STEP_UP_MAIL_URL = "/api/account/two-factor/step-up/email"


def _member() -> User:
    db.session.expire_all()
    return User.find_by_email(EMAIL)


def _totp(secret: str, step: int = 0) -> str:
    return _hotp(_decode_secret(secret), TOTP_TEST_TIME // 30 + step)


def _with_rate_limits(test):
    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        test()
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


class _Totp:
    """An account with an authenticator. Every call of code() returns a code that was not used yet."""

    name = "totp"

    def __init__(self, client, token, mocker):
        self.secret = generate_totp_secret()
        user = _member()
        user.totp_secret = seal_totp_secret(self.secret)
        db.session.add(user)
        db.session.commit()

    def code(self) -> str:
        # Allow the current step again, as if 30 seconds had passed since the last code.
        user = _member()
        user.totp_last_counter = None
        db.session.add(user)
        db.session.commit()
        return _totp(self.secret)


class _EmailCodes:
    """An account with email two-factor authentication. code() has a new code mailed."""

    name = "email"

    def __init__(self, client, token, mocker):
        self.client = client
        self.token = token
        self.generated = mocker.patch("util.two_factor.generate_numeric_code")
        self.mail = mocker.patch("util.two_factor.send_two_factor_email")
        self.next = 100000
        user = _member()
        user.email_two_factor_enabled = True
        db.session.add(user)
        db.session.commit()

    def code(self) -> str:
        self.next += 1
        self.generated.return_value = str(self.next)
        sent = self.client.post(STEP_UP_MAIL_URL, token=self.token)
        assert sent.status_code == 200
        assert sent.json["message"] == "TWO_FACTOR_EMAIL_SENT"
        return str(self.next)


@pytest.fixture(params=[_Totp, _EmailCodes], ids=["totp", "email"])
def factor(request, client, member_token, mocker):
    return request.param(client, member_token, mocker)


def _body(code, **fields):
    if code is not None:
        fields["secondFactorCode"] = code
    return fields


def _change_password(client, token, code):
    return client.put(
        "/api/change-password",
        token=token,
        json=_body(code, oldPassword=PASSWORD, newPassword="[vb+xLGgU?+Z]nXD3HmO"),
    )


def _change_email(client, token, code):
    return client.put(
        "/api/account",
        token=token,
        json=_body(
            code,
            firstname="Member",
            lastname="Test",
            email="moved-member@example.com",
            avatar=None,
            currentPassword=PASSWORD,
        ),
    )


def _delete_account(client, token, code):
    return client.delete("/api/account/delete-own-user", token=token, json=_body(code, password=PASSWORD))


def _passkey_options(client, token, code):
    return client.post("/api/passkeys/register/options", token=token, json=_body(code, password=PASSWORD))


def _delete_passkey(client, token, code):
    passkey = PasskeyCredential.query.filter_by(user_id=_member().id).first()
    return client.delete(f"/api/passkeys/{passkey.id}", token=token, json=_body(code, password=PASSWORD))


def _remove_password(client, token, code):
    return client.delete("/api/account/password", token=token, json=_body(code, password=PASSWORD))


def _disable_email_codes(client, token, code):
    return client.delete("/api/account/two-factor/email", token=token, json=_body(code, password=PASSWORD))


# name, request, status on success, whether the account and its second factor are still there afterwards
ACTIONS = [
    ("change-password", _change_password, 201, True),
    ("change-email", _change_email, 200, True),
    ("delete-account", _delete_account, 204, False),
    ("passkey-register-options", _passkey_options, 200, True),
    ("passkey-delete", _delete_passkey, 204, True),
    ("remove-password", _remove_password, 200, False),
    ("disable-email-codes", _disable_email_codes, 200, True),
]


def _register_passkey(client, token, code=None):
    """Stores a passkey for the member and returns the virtual authenticator."""
    options = _passkey_options(client, token, code)
    assert options.status_code == 200
    authenticator = _passkey_for(_member())
    registered = client.post(
        "/api/passkeys/register/verify",
        json={
            "credential": authenticator.registration_credential(options.json, ORIGIN),
            "name": "Laptop",
            "password": PASSWORD,
        },
        token=token,
    )
    assert registered.status_code == 201
    return authenticator


@pytest.fixture(params=ACTIONS, ids=[action[0] for action in ACTIONS])
def action(request):
    return request.param


@pytest.fixture
def smtp(mocker):
    return mocker.patch("util.email.smtplib.SMTP_SSL")


def test_actions_need_no_code_without_a_second_factor(client, member_token, action, smtp):
    _name, send, success, _remains = action
    _register_passkey(client, member_token)
    assert send(client, member_token, None).status_code == success


def test_actions_require_a_current_second_factor_code(client, member_token, action, factor, smtp):
    name, send, success, remains = action
    _register_passkey(client, member_token, factor.code())
    if name == "disable-email-codes" and isinstance(factor, _Totp):
        user = _member()
        user.email_two_factor_enabled = True
        db.session.add(user)
        db.session.commit()

    missing = send(client, member_token, None)
    assert missing.status_code == 401
    assert missing.json["message"] == "TWO_FACTOR_CODE_REQUIRED"

    code = factor.code()
    wrong = send(client, member_token, "000000" if code != "000000" else "000001")
    assert wrong.status_code == 401
    assert wrong.json["message"] == "TWO_FACTOR_CODE_INVALID"

    wrong_password = client.delete(
        "/api/account/delete-own-user", token=member_token, json={"password": "wrong", "secondFactorCode": code}
    )
    assert wrong_password.status_code == 401
    assert wrong_password.json["message"] == "OLD_PASSWORD_INCORRECT"

    # Nothing changed so far, and the code was not used up by the refused requests.
    user = _member()
    assert User.verify_hash(PASSWORD, user.password)
    assert user.new_email is None
    assert PasskeyCredential.query.filter_by(user_id=user.id).count() == 1

    assert send(client, member_token, code).status_code == success

    if remains and name not in ("change-password", "disable-email-codes"):
        # The same code does not confirm a second change.
        replayed = _change_password(client, member_token, code)
        assert replayed.status_code == 401
        assert replayed.json["message"] == "TWO_FACTOR_CODE_INVALID"
        assert User.verify_hash(PASSWORD, _member().password)
    if name == "change-password":
        replayed = _passkey_options(client, member_token, code)
        assert replayed.status_code == 401


def test_a_used_code_is_refused_by_the_same_action(client, member_token, factor, smtp):
    code = factor.code()
    assert _passkey_options(client, member_token, code).status_code == 200
    replayed = _passkey_options(client, member_token, code)
    assert replayed.status_code == 401
    assert replayed.json["message"] == "TWO_FACTOR_CODE_INVALID"


def test_a_code_used_at_login_does_not_confirm_a_change(client, member_token, mocker):
    factor = _Totp(client, member_token, mocker)
    code = _totp(factor.secret, step=1)
    challenge = client.post("/api/login", json={"email": EMAIL, "password": PASSWORD})
    login = client.post(
        "/api/login/two-factor", json={"challengeToken": challenge.json["challengeToken"], "code": code}
    )
    assert login.status_code == 202
    replayed = _change_password(client, member_token, code)
    assert replayed.status_code == 401
    assert replayed.json["message"] == "TWO_FACTOR_CODE_INVALID"


def test_storing_a_passkey_needs_a_challenge_issued_after_a_code(client, member_token, factor):
    # A challenge from before the second factor was on carries no proof of it.
    user = _member()
    user.totp_secret = None
    user.email_two_factor_enabled = False
    db.session.add(user)
    db.session.commit()
    options = _passkey_options(client, member_token, None)
    assert options.status_code == 200
    user = _member()
    if isinstance(factor, _Totp):
        user.totp_secret = seal_totp_secret(factor.secret)
    else:
        user.email_two_factor_enabled = True
    db.session.add(user)
    db.session.commit()
    authenticator = _passkey_for(user)
    refused = client.post(
        "/api/passkeys/register/verify",
        json={
            "credential": authenticator.registration_credential(options.json, ORIGIN),
            "name": "Planted",
            "password": PASSWORD,
            "secondFactorCode": "000000",
        },
        token=member_token,
    )
    assert refused.status_code == 401
    assert refused.json["message"] == "TWO_FACTOR_CODE_REQUIRED"
    assert PasskeyCredential.query.filter_by(user_id=user.id).count() == 0

    _register_passkey(client, member_token, factor.code())
    assert PasskeyCredential.query.filter_by(user_id=user.id).count() == 1


def test_turning_the_authenticator_on_with_email_codes_needs_an_emailed_code(client, member_token, mocker):
    factor = _EmailCodes(client, member_token, mocker)
    url = "/api/account/two-factor/totp"
    missing = client.post(url, json={"password": PASSWORD}, token=member_token)
    assert missing.status_code == 401
    assert missing.json["message"] == "TWO_FACTOR_CODE_REQUIRED"
    factor.code()
    wrong = client.post(url, json={"password": PASSWORD, "secondFactorCode": "000000"}, token=member_token)
    assert wrong.status_code == 401
    assert wrong.json["message"] == "TWO_FACTOR_CODE_INVALID"
    assert _member().totp_pending_secret is None

    start_code = factor.code()
    started = client.post(url, json={"password": PASSWORD, "secondFactorCode": start_code}, token=member_token)
    assert started.status_code == 200
    secret = started.json["secret"]

    confirm = f"{url}/confirm"
    missing = client.post(confirm, json={"code": _totp(secret), "password": PASSWORD}, token=member_token)
    assert missing.status_code == 401
    assert missing.json["message"] == "TWO_FACTOR_CODE_REQUIRED"
    replayed = client.post(
        confirm,
        json={"code": _totp(secret), "password": PASSWORD, "secondFactorCode": start_code},
        token=member_token,
    )
    assert replayed.status_code == 401
    assert replayed.json["message"] == "TWO_FACTOR_CODE_INVALID"
    assert _member().totp_secret is None

    confirmed = client.post(
        confirm,
        json={"code": _totp(secret), "password": PASSWORD, "secondFactorCode": factor.code()},
        token=member_token,
    )
    assert confirmed.status_code == 200
    assert confirmed.json["totpEnabled"] is True


def test_authenticator_account_may_use_an_emailed_code_but_not_to_remove_the_authenticator(
    client, member_token, mocker
):
    totp = _Totp(client, member_token, mocker)
    email = _EmailCodes(client, member_token, mocker)
    emailed = email.code()
    removed = client.delete(
        "/api/account/two-factor/totp", json={"password": PASSWORD, "currentCode": emailed}, token=member_token
    )
    assert removed.status_code == 401
    assert removed.json["message"] == "TWO_FACTOR_CODE_INVALID"
    assert _member().totp_secret is not None
    # The emailed code confirms other changes, like it completes a login.
    assert _passkey_options(client, member_token, emailed).status_code == 200
    assert _passkey_options(client, member_token, totp.code()).status_code == 200


def test_step_up_code_mail_needs_a_session_and_email_codes(client, member_token, mocker):
    mail = mocker.patch("util.two_factor.send_two_factor_email")
    assert client.post(STEP_UP_MAIL_URL).status_code == 401
    refused = client.post(STEP_UP_MAIL_URL, token=member_token)
    assert refused.status_code == 400
    assert refused.json["message"] == "TWO_FACTOR_NOT_AVAILABLE"
    assert mail.call_count == 0
    # An authenticator alone does not turn the mails on either.
    _Totp(client, member_token, mocker)
    assert client.post(STEP_UP_MAIL_URL, token=member_token).status_code == 400
    assert mail.call_count == 0


def test_step_up_code_mails_are_limited(client, member_token, mocker):
    factor = _EmailCodes(client, member_token, mocker)

    def run():
        for _ in range(CODE_MAIL_ADDRESS_MAX):
            factor.code()
        limited = client.post(STEP_UP_MAIL_URL, token=member_token)
        assert limited.status_code == 429
        assert factor.mail.call_count == CODE_MAIL_ADDRESS_MAX
        # Login code mails share the count.
        login = client.post("/api/login", json={"email": EMAIL, "password": PASSWORD})
        assert login.status_code == 429

    _with_rate_limits(run)


def test_an_expired_emailed_code_is_refused(client, member_token, mocker):
    from datetime import datetime, timedelta

    import pytz

    factor = _EmailCodes(client, member_token, mocker)
    code = factor.code()
    user = _member()
    user.step_up_email_code_expires = datetime.now(pytz.utc) - timedelta(seconds=1)
    db.session.add(user)
    db.session.commit()
    expired = _change_password(client, member_token, code)
    assert expired.status_code == 401
    assert expired.json["message"] == "TWO_FACTOR_CODE_INVALID"


def test_an_emailed_code_allows_five_tries(client, member_token, mocker, smtp):
    factor = _EmailCodes(client, member_token, mocker)
    code = factor.code()
    for _ in range(MAX_ATTEMPTS):
        wrong = _change_email(client, member_token, "000000")
        assert wrong.status_code == 401
        assert wrong.json["message"] == "TWO_FACTOR_CODE_INVALID"
    assert _member().new_email is None
    late = _change_password(client, member_token, code)
    assert late.status_code == 401
    assert late.json["message"] == "TWO_FACTOR_CODE_INVALID"
    # A new code starts with the full number of attempts.
    code = factor.code()
    for _ in range(MAX_ATTEMPTS - 1):
        assert _change_password(client, member_token, "000000").status_code == 401
    assert _change_password(client, member_token, code).status_code == 201


def test_wrong_codes_are_limited_per_account(client, member_token, factor, smtp):
    def run():
        code = None
        # Every request carries the right password. That resets neither count.
        for attempt in range(CURRENT_CODE_MAX_ATTEMPTS):
            if attempt % (MAX_ATTEMPTS - 1) == 0 and isinstance(factor, _EmailCodes):
                code = factor.code()
            assert _change_password(client, member_token, "000000").status_code == 401
        limited = _change_password(client, member_token, code or factor.code())
        assert limited.status_code == 429
        assert limited.json["message"] == "TOO_MANY_REQUESTS"
        # The count of wrong codes refuses the request on its own, whatever action sends the code.
        clear_step_up_attempts(_member())
        limited = _change_email(client, member_token, code or factor.code())
        assert limited.status_code == 429
        assert User.verify_hash(PASSWORD, _member().password)
        assert _member().new_email is None

    _with_rate_limits(run)


def test_a_correct_code_clears_both_counts(client, member_token, factor, smtp):
    def run():
        for _ in range(2):
            code = factor.code()
            for _ in range(MAX_ATTEMPTS - 1):
                assert _passkey_options(client, member_token, "000000").status_code == 401
            assert _passkey_options(client, member_token, code).status_code == 200
            reset_mail_rate_limits()
        code = factor.code()
        for _ in range(MAX_ATTEMPTS - 1):
            assert _passkey_options(client, member_token, "000000").status_code == 401
        assert _change_password(client, member_token, code).status_code == 201

    _with_rate_limits(run)


def test_a_missing_code_counts_as_a_step_up_attempt_only(client, member_token, mocker):
    from util.step_up import STEP_UP_MAX_ATTEMPTS

    factor = _Totp(client, member_token, mocker)

    def run():
        for _ in range(STEP_UP_MAX_ATTEMPTS):
            missing = _change_password(client, member_token, None)
            assert missing.status_code == 401
            assert missing.json["message"] == "TWO_FACTOR_CODE_REQUIRED"
        # The password alone never cleared the count.
        assert _change_password(client, member_token, factor.code()).status_code == 429
        clear_step_up_attempts(_member())
        assert _change_password(client, member_token, factor.code()).status_code == 201

    _with_rate_limits(run)
