import pytest

from messages.messages import ResponseMessage
from models.user import User
from util.regexes import is_valid_email

SMUGGLED = [
    "a@b.co, victim@example.com",
    "a@b.co\nbcc: x@example.com",
    "a@b.co\n",
    "a@b.co victim@example.com",
]


@pytest.mark.parametrize("value", ["a@b.co", "first.last+tag@sub.example.org", '"a b"@example.com'])
def test_single_addresses_are_valid(value):
    assert is_valid_email(value)


@pytest.mark.parametrize("value", SMUGGLED)
def test_anything_after_the_address_is_rejected(value):
    assert not is_valid_email(value)


@pytest.mark.parametrize("value", SMUGGLED)
def test_signup_rejects_trailing_text(client, smtp_mock, value):
    rv = client.post(
        "/api/users",
        json={"firstname": "Ada", "lastname": "Test", "email": value, "password": "chosen-password-1"},
    )
    assert rv.status_code == 400
    assert rv.json["message"] == ResponseMessage.EMAIL_INVALID.value
    assert User.query.filter(User.email.like("a@b.co%")).count() == 0
    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 0


# Passkey signup strips surrounding whitespace first, so a bare trailing newline is just removed.
@pytest.mark.parametrize("value", [value for value in SMUGGLED if value.strip() != "a@b.co"])
def test_passkey_signup_rejects_trailing_text(client, value):
    rv = client.post("/api/passkeys/signup/options", json={"firstname": "Ada", "lastname": "Test", "email": value})
    assert rv.status_code == 400
    assert rv.json["message"] == ResponseMessage.EMAIL_INVALID.value


@pytest.mark.parametrize("value", SMUGGLED)
def test_email_change_rejects_trailing_text(client, member_token, smtp_mock, value):
    rv = client.put(
        "/api/account",
        token=member_token,
        json={"firstname": "Member", "lastname": "Test", "email": value, "avatar": None, "currentPassword": "member"},
    )
    assert rv.status_code == 400
    assert rv.json["message"] == ResponseMessage.EMAIL_INVALID.value
    assert User.find_by_email("member@localcrag.invalid.org").new_email is None
    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 0
