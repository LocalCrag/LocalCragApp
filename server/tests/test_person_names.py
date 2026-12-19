import pytest

from models.user import User
from util.person_names import is_valid_person_name

LINKS = [
    "Security notice: verify at https://example.com",
    "evil.com",
    "www.example.de",
    "a@b.co",
    "Ada2",
]


@pytest.mark.parametrize(
    "name",
    ["Ada", "Anne-Marie", "O'Brien", "O’Brien", "José García", "Martin Luther King Jr.", "J. R. R. Tolkien", "山田"],
)
def test_names_are_accepted(name):
    assert is_valid_person_name(name)


@pytest.mark.parametrize("name", LINKS + ["", "-Ada", "Ada..", "Ada_"])
def test_links_and_symbols_are_rejected(name):
    assert not is_valid_person_name(name)


@pytest.mark.parametrize("field", ["firstname", "lastname"])
@pytest.mark.parametrize("value", LINKS)
def test_signup_rejects_links_in_names(client, smtp_mock, field, value):
    data = {"firstname": "Ada", "lastname": "Test", "email": "named@example.com", "password": "chosen-password-1"}
    data[field] = value
    rv = client.post("/api/users", json=data)
    assert rv.status_code == 400
    assert User.find_by_email("named@example.com") is None
    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 0


def test_passkey_signup_rejects_links_in_names(client):
    rv = client.post(
        "/api/passkeys/signup/options",
        json={"firstname": "Visit evil.com", "lastname": "Test", "email": "named@example.com"},
    )
    assert rv.status_code == 400


def test_account_update_rejects_links_in_names(client, member_token):
    rv = client.put(
        "/api/account",
        token=member_token,
        json={
            "firstname": "https://evil.example",
            "lastname": "Test",
            "email": "member@localcrag.invalid.org",
            "avatar": None,
        },
    )
    assert rv.status_code == 400
    assert User.find_by_email("member@localcrag.invalid.org").firstname != "https://evil.example"
