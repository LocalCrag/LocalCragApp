from flask import current_app

from messages.messages import ResponseMessage
from models.user import User
from util.rate_limit import reset_mail_rate_limits
from util.step_up import STEP_UP_MAX_ATTEMPTS, STEP_UP_MAX_CHECKS


def _with_rate_limits(test):
    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        test()
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def _change_password(client, token, old_password):
    return client.put(
        "/api/change-password",
        token=token,
        json={"oldPassword": old_password, "newPassword": "[vb+xLGgU?+Z]nXD3HmO"},
    )


def _change_email(client, token, current_password, mocker):
    mocker.patch("util.email.smtplib.SMTP_SSL")
    return client.put(
        "/api/account",
        token=token,
        json={
            "firstname": "Member",
            "lastname": "Test",
            "email": "moved-member@example.com",
            "avatar": None,
            "currentPassword": current_password,
        },
    )


def test_step_up_limits_wrong_passwords_per_account(client, member_token, moderator_token, mocker):
    verify = mocker.spy(User, "verify_hash")

    def run():
        for _ in range(STEP_UP_MAX_ATTEMPTS):
            assert _change_password(client, member_token, "wrong").status_code == 401
        hashes_before = verify.call_count
        # The right password is refused too once the limit is used up, and no hash runs.
        limited = _change_password(client, member_token, "member")
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
        assert verify.call_count == hashes_before
        # The email change proof shares the limit.
        assert _change_email(client, member_token, "member", mocker).status_code == 429
        # Other accounts are not affected.
        assert _change_password(client, moderator_token, "wrong").status_code == 401

    _with_rate_limits(run)


def test_email_change_proof_counts_toward_step_up_limit(client, member_token, mocker):
    def run():
        for _ in range(STEP_UP_MAX_ATTEMPTS):
            assert _change_email(client, member_token, "wrong", mocker).status_code == 401
        assert _change_password(client, member_token, "member").status_code == 429

    _with_rate_limits(run)


def test_successful_step_up_clears_the_count(client, member_token, mocker):
    def run():
        for _ in range(STEP_UP_MAX_ATTEMPTS - 1):
            assert _change_password(client, member_token, "wrong").status_code == 401
        assert _change_email(client, member_token, "member", mocker).status_code == 200
        for _ in range(STEP_UP_MAX_ATTEMPTS - 1):
            assert _change_password(client, member_token, "wrong").status_code == 401
        assert _change_password(client, member_token, "member").status_code == 201

    _with_rate_limits(run)


def test_step_up_limits_correct_passwords_per_account(client, member_token, moderator_token, mocker):
    verify = mocker.spy(User, "verify_hash")

    def run():
        # A correct password clears the failure count, but not the count of all checks.
        for _ in range(STEP_UP_MAX_CHECKS):
            assert _change_email(client, member_token, "member", mocker).status_code == 200
        hashes_before = verify.call_count
        limited = _change_email(client, member_token, "member", mocker)
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
        assert verify.call_count == hashes_before
        # Other accounts are not affected.
        assert _change_password(client, moderator_token, "wrong").status_code == 401

    _with_rate_limits(run)
