from datetime import datetime, timedelta
from email import message_from_string
from uuid import uuid4

import pytest
import pytz

from error_handling.http_exceptions.not_found import NotFound
from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from messages.messages import ResponseMessage
from models.ascent import Ascent
from models.comment import Comment
from models.gallery_image import GalleryImage
from models.reaction import Reaction
from models.user import User
from tests.link_tokens import mailed_token, set_activation_token
from util.token_hash import hash_token

_PRIVATE_USER_FIELDS = {
    "email",
    "superadmin",
    "admin",
    "moderator",
    "member",
    "suggestionsEnabled",
    "activated",
    "activatedAt",
    "passwordChangedAt",
    "lastLoginAt",
    "lastSeenAt",
    "hasPassword",
    "totpEnabled",
    "emailTwoFactorEnabled",
    "accountLanguage",
    "accountColorScheme",
}


def test_successful_get_own_user(client, member_token):
    member = User.find_by_slug("member-member")

    rv = client.get("/api/users/member-member", token=member_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["id"] == str(member.id)
    assert res["firstname"] == member.firstname
    assert res["lastname"] == member.lastname
    assert res["email"] == member.email
    assert res["accountLanguage"] == member.account_settings.language
    assert res["activated"] == member.activated
    assert res["admin"] == member.admin
    assert res["moderator"] == member.moderator
    assert res["member"] == member.member
    assert res["activatedAt"] == member.activated_at
    assert res["passwordChangedAt"] is None
    assert res["avatar"] == member.avatar


def test_get_user_hides_personal_data_from_anonymous(client):
    member = User.find_by_slug("member-member")

    rv = client.get("/api/users/member-member")
    assert rv.status_code == 200
    res = rv.json
    assert res["id"] == str(member.id)
    assert res["slug"] == member.slug
    assert res["firstname"] == member.firstname
    assert res["lastname"] == member.lastname
    assert res["todoListPrivate"] == member.account_settings.todo_list_private
    assert _PRIVATE_USER_FIELDS.isdisjoint(res)


def test_get_user_hides_personal_data_from_other_users(client, user_token, moderator_token):
    for token in (user_token, moderator_token):
        rv = client.get("/api/users/member-member", token=token)
        assert rv.status_code == 200
        assert rv.json["firstname"] == "member"
        assert _PRIVATE_USER_FIELDS.isdisjoint(rv.json)


def test_get_user_admin_sees_personal_data(client, admin_token):
    member = User.find_by_slug("member-member")

    rv = client.get("/api/users/member-member", token=admin_token)
    assert rv.status_code == 200
    assert rv.json["email"] == member.email
    assert rv.json["totpEnabled"] is False
    assert rv.json["emailTwoFactorEnabled"] is False


def test_successful_get_users(client, admin_token):
    users = User.query.all()
    admin = User.find_by_email("admin@localcrag.invalid.org")

    rv = client.get("/api/users?perPage=100", token=admin_token)
    assert rv.status_code == 200
    res = rv.json
    assert res["total"] == len(users)
    assert res["hasNext"] is False
    rows = res["items"]
    assert len(rows) == len(users)
    admin_row = next(user for user in rows if user["email"] == admin.email)
    assert admin_row["lastSeenAt"] is not None
    pending = next(user for user in rows if user["email"] != admin.email)
    assert "lastSeenAt" in pending
    assert sum(user["ascentCount"] for user in rows) == Ascent.query.filter(Ascent.created_by_id.isnot(None)).count()
    assert (
        sum(user["commentCount"] for user in rows)
        == Comment.query.filter(Comment.is_deleted.is_(False), Comment.created_by_id.isnot(None)).count()
    )
    assert (
        sum(user["galleryUploadCount"] for user in rows)
        == GalleryImage.query.filter(GalleryImage.created_by_id.isnot(None)).count()
    )
    assert (
        sum(user["reactionCount"] for user in rows) == Reaction.query.filter(Reaction.created_by_id.isnot(None)).count()
    )


def test_get_users_sorts_by_last_seen(client, admin_token):
    member = User.find_by_email("member@localcrag.invalid.org")
    plain = User.find_by_email("user@localcrag.invalid.org")
    member.last_seen_at = datetime.now(pytz.utc) - timedelta(days=1)
    plain.last_seen_at = datetime.now(pytz.utc) - timedelta(days=5)
    db.session.commit()

    rv = client.get("/api/users?perPage=100&sort=lastSeen&order=desc", token=admin_token)
    assert rv.status_code == 200
    emails = [row["email"] for row in rv.json["items"]]
    assert emails[0] == "admin@localcrag.invalid.org"
    assert emails.index(member.email) < emails.index(plain.email)


def test_get_users_page_limits_payload(client, admin_token):
    total = User.query.count()
    rv = client.get("/api/users?page=1&perPage=1&sort=name&order=desc", token=admin_token)
    assert rv.status_code == 200
    assert len(rv.json["items"]) == 1
    assert rv.json["total"] == total
    assert rv.json["hasNext"] is (total > 1)
    names = sorted(((user.firstname or "", user.lastname or "") for user in User.query.all()), reverse=True)
    assert (rv.json["items"][0]["firstname"], rv.json["items"][0]["lastname"]) == names[0]


def test_get_users_search_and_role_filter(client, admin_token):
    rv = client.get("/api/users?q=member&role=member", token=admin_token)
    assert rv.status_code == 200
    assert rv.json["total"] >= 1
    assert all(user["member"] and not user["moderator"] for user in rv.json["items"])
    assert all("member" in user["email"] or "member" in user["firstname"].lower() for user in rv.json["items"])


def test_get_users_full_list_requires_admin(client, moderator_token):
    rv = client.get("/api/users", token=moderator_token)
    assert rv.status_code == 401


def test_get_moderators(client, moderator_token):
    expected = User.query.filter(User.moderator.is_(True)).order_by(User.firstname.asc(), User.lastname.asc()).all()
    rv = client.get("/api/users/moderators", token=moderator_token)
    assert rv.status_code == 200
    assert [user["id"] for user in rv.json] == [str(user.id) for user in expected]
    assert all(set(user) == {"id", "slug", "firstname", "lastname"} for user in rv.json)


def test_get_moderators_requires_moderator(client, member_token):
    rv = client.get("/api/users/moderators", token=member_token)
    assert rv.status_code == 401


def test_successful_resend_invite_mail_role(client, admin_token, smtp_mock):
    user = User.find_by_slug("user-user")
    user.activated = False
    db.session.add(user)

    rv = client.put(f"/api/users/{user.id}/resend-user-create-mail", token=admin_token, json=None)
    assert rv.status_code == 200, rv.text
    res = rv.json
    assert res is None
    assert smtp_mock.return_value.__enter__.return_value.login.call_count == 1
    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 1
    assert smtp_mock.return_value.__enter__.return_value.quit.call_count == 1
    assert User.find_by_slug("user-user").activation_hash is not None


def test_resend_invite_mail_requires_admin(client, moderator_token, smtp_mock):
    user = User.find_by_slug("user-user")
    user.activated = False
    db.session.add(user)
    db.session.commit()
    password_before = user.password
    activation_hash_before = user.activation_hash

    rv = client.put(f"/api/users/{user.id}/resend-user-create-mail", token=moderator_token, json=None)
    assert rv.status_code == 401

    user = User.find_by_slug("user-user")
    assert user.password == password_before
    assert user.activation_hash == activation_hash_before
    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 0


def test_resend_invite_mail_is_rate_limited_per_recipient(client, admin_token, smtp_mock):
    from flask import current_app

    from util.rate_limit import reset_mail_rate_limits

    user = User.find_by_slug("user-user")
    user.activated = False
    db.session.add(user)
    db.session.commit()

    current_app.config["RATE_LIMIT_ENABLED"] = True
    reset_mail_rate_limits()
    try:
        for _ in range(5):
            rv = client.put(f"/api/users/{user.id}/resend-user-create-mail", token=admin_token, json=None)
            assert rv.status_code == 200, rv.text
        password_before = User.find_by_slug("user-user").password

        limited = client.put(f"/api/users/{user.id}/resend-user-create-mail", token=admin_token, json=None)
        assert limited.status_code == 429
        assert limited.json["message"] == ResponseMessage.TOO_MANY_REQUESTS.value
        # A refused request does not replace the password or send another mail.
        assert User.find_by_slug("user-user").password == password_before
        assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 5
    finally:
        current_app.config["RATE_LIMIT_ENABLED"] = False
        reset_mail_rate_limits()


def test_unsuccessful_resend_invite_mail_role(client, admin_token):
    user = User.find_by_slug("user-user")

    rv = client.put(f"/api/users/{user.id}/resend-user-create-mail", token=admin_token, json=None)
    assert rv.status_code == 400


def test_register_user_mail_count_matches_sidebar(client, smtp_mock, mocker):
    pending = User()
    pending.email = "never-activated@localcrag.invalid.org"
    pending.firstname = "Never"
    pending.lastname = "Activated"
    pending.password = User.generate_hash("secret")
    pending.activated = False
    db.session.add(pending)
    db.session.commit()

    sidebar_before = client.get("/api/statistics/instance").json["totals"]["totalUsers"]
    assert sidebar_before == User.query.count()

    sent = mocker.patch("resources.user_resources.send_user_registered_email")
    rv = client.post(
        "/api/users",
        json={
            "firstname": "Thorsten",
            "lastname": "Test",
            "email": "new.count@example.com",
            "password": "chosen-password-1",
        },
    )
    assert rv.status_code == 200
    assert rv.json == {"message": ResponseMessage.REGISTRATION_NOTICE.value}
    rv.close()
    created = User.find_by_email("new.count@example.com")
    assert created is not None
    assert created.activated is False
    assert sent.call_count >= 1

    after = client.get("/api/statistics/instance").json["totals"]["totalUsers"]
    assert after == sidebar_before + 1
    for call in sent.call_args_list:
        assert call.args[2] == after


def _html_mail(raw: str) -> str:
    message = message_from_string(raw)
    chunks = []
    for part in message.walk():
        if part.get_content_type() != "text/html":
            continue
        payload = part.get_payload(decode=True)
        if payload:
            chunks.append(payload.decode())
    return "\n".join(chunks)


def test_successful_register_user(client, member_token, smtp_mock):
    user_data = {
        "firstname": "Thorsten",
        "lastname": "Test",
        "email": "feliX.engelmann@fengelmann.de",
        "password": "chosen-password-1",
    }
    rv = client.post("/api/users", token=member_token, json=user_data)
    assert rv.status_code == 200
    assert rv.json == {"message": ResponseMessage.REGISTRATION_NOTICE.value}
    created = User.find_by_email("felix.engelmann@fengelmann.de")
    assert created.firstname == "Thorsten"
    assert created.lastname == "Test"
    assert created.activated is False
    assert created.account_settings.language == "en"
    assert created.avatar is None
    assert User.verify_hash("chosen-password-1", created.password)
    rv.close()
    assert smtp_mock.return_value.__enter__.return_value.login.call_count == 3
    assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 3
    assert smtp_mock.return_value.__enter__.return_value.quit.call_count == 3
    sent = [call.args[2] for call in smtp_mock.return_value.__enter__.return_value.sendmail.call_args_list]
    activation = next(_html_mail(raw) for raw in sent if "To: felix.engelmann@fengelmann.de" in raw)
    assert "chosen-password-1" not in activation
    token = mailed_token(smtp_mock, "felix.engelmann@fengelmann.de", "activate-account#")
    assert created.activation_hash == hash_token(token)
    assert f"activate-account#{token}" in activation
    assert f"activate-account/{token}" not in activation
    assert "valid for 24 hours" in activation
    assert "resend-activation" in activation
    assert "You have created a" in activation
    assert "background-color: #eee" not in activation


def test_login_requires_the_activation_link(client):
    email = "activate-me@example.com"
    password = "chosen-password-1"
    registered = client.post(
        "/api/users",
        json={
            "firstname": "Thorsten",
            "lastname": "Test",
            "email": email,
            "password": password,
        },
    )
    assert registered.status_code == 200
    user = User.find_by_email(email)
    activation_hash = set_activation_token(user)
    assert user.activated is False

    denied = client.post("/api/login", json={"email": email, "password": password})
    assert denied.status_code == 401
    assert denied.json["message"] == ResponseMessage.USER_NOT_ACTIVATED.value
    assert User.find_by_email(email).activated is False

    missing = client.post("/api/activate-account/details", json={"activationHash": "not-a-hash"})
    assert missing.status_code == 401
    assert missing.json["message"] == ResponseMessage.ACTIVATION_HASH_INVALID.value

    # The token goes in the body. The old route with the token in the path no longer exists.
    assert client.get(f"/api/activate-account/{activation_hash}").status_code == 404
    assert (
        client.post(f"/api/activate-account/{activation_hash}", json={"email": email, "password": password}).status_code
        == 404
    )
    assert client.post("/api/activate-account/details", json={}).status_code == 400

    details = client.post("/api/activate-account/details", json={"activationHash": activation_hash})
    assert details.status_code == 200
    assert details.json == {"hasPassword": True}
    assert "email" not in details.json
    assert User.find_by_email(email).activated is False

    wrong_password = client.post(
        "/api/activate-account",
        json={"activationHash": activation_hash, "email": email, "password": "not-the-password"},
    )
    assert wrong_password.status_code == 401
    assert wrong_password.json["message"] == ResponseMessage.WRONG_CREDENTIALS.value
    assert User.find_by_email(email).activated is False

    activated = client.post(
        "/api/activate-account",
        json={"activationHash": activation_hash, "email": email, "password": password},
    )
    assert activated.status_code == 202
    assert activated.json["message"] == ResponseMessage.LOGIN_SUCCESS.value
    user = User.find_by_email(email)
    assert user.activated is True
    assert user.activated_at is not None
    assert user.activation_hash is None

    reused = client.post(
        "/api/activate-account",
        json={"activationHash": activation_hash, "email": email, "password": password},
    )
    assert reused.status_code == 401
    assert reused.json["message"] == ResponseMessage.ACTIVATION_HASH_INVALID.value


def test_activation_link_expires(client):
    email = "expire-me@example.com"
    password = "chosen-password-1"
    registered = client.post(
        "/api/users",
        json={
            "firstname": "Thorsten",
            "lastname": "Test",
            "email": email,
            "password": password,
        },
    )
    assert registered.status_code == 200
    user = User.find_by_email(email)
    activation_hash = set_activation_token(user)
    user.activation_hash_created = datetime.now(pytz.utc) - timedelta(hours=24, seconds=1)
    db.session.add(user)
    db.session.commit()

    expired = client.post("/api/activate-account/details", json={"activationHash": activation_hash})
    assert expired.status_code == 401
    assert expired.json["message"] == ResponseMessage.ACTIVATION_HASH_INVALID.value
    assert "email" not in expired.json

    rejected = client.post(
        "/api/activate-account",
        json={"activationHash": activation_hash, "email": email, "password": password},
    )
    assert rejected.status_code == 401
    assert rejected.json["message"] == ResponseMessage.ACTIVATION_HASH_INVALID.value
    assert User.find_by_email(email).activated is False

    user.activation_hash_created = None
    db.session.add(user)
    db.session.commit()
    missing_time = client.post("/api/activate-account/details", json={"activationHash": activation_hash})
    assert missing_time.status_code == 401
    assert missing_time.json["message"] == ResponseMessage.ACTIVATION_HASH_INVALID.value


def test_register_rejects_a_short_password(client):
    before = User.query.count()
    rv = client.post(
        "/api/users",
        json={
            "firstname": "Thorsten",
            "lastname": "Test",
            "email": "short-password@example.com",
            "password": "short",
        },
    )
    assert rv.status_code == 400
    assert rv.json["message"] == ResponseMessage.PASSWORD_TOO_SHORT.value
    assert User.find_by_email("short-password@example.com") is None
    assert User.query.count() == before


def test_register_existing_email_matches_free_email_response(client, mocker, smtp_mock):
    user_data = {
        "firstname": "Thorsten",
        "lastname": "Test",
        "email": "admin@localcrag.invalid.org",
        "password": "chosen-password-1",
    }
    notice = mocker.patch("resources.user_resources.send_registration_attempt_email")
    hashed = mocker.spy(User, "generate_hash")
    before = User.query.count()
    rv = client.post("/api/users", json=user_data)
    free = client.post(
        "/api/users",
        json={
            "firstname": "Thorsten",
            "lastname": "Test",
            "email": "brand-new-climber@example.com",
            "password": "chosen-password-1",
        },
    )
    assert rv.status_code == 200
    assert free.status_code == 200
    assert rv.json == free.json == {"message": ResponseMessage.REGISTRATION_NOTICE.value}
    assert User.query.filter_by(email="admin@localcrag.invalid.org").count() == 1
    assert User.query.count() == before + 1
    notice.assert_called_once()
    # One hash for the existing address, one for the new account.
    assert hashed.call_count == 2


def test_register_reports_failure_when_the_activation_mail_fails(client, mocker):
    mocker.patch("helpers.user_helpers.send_create_user_email", side_effect=OSError("smtp down"))
    rv = client.post(
        "/api/users",
        json={
            "firstname": "Thorsten",
            "lastname": "Test",
            "email": "mail-fails@example.com",
            "password": "chosen-password-1",
        },
    )
    assert rv.status_code == 500


def test_register_succeeds_when_an_admin_notice_fails(client, mocker):
    mocker.patch("resources.user_resources.send_user_registered_email", side_effect=OSError("smtp down"))
    rv = client.post(
        "/api/users",
        json={
            "firstname": "Thorsten",
            "lastname": "Test",
            "email": "admin-mail-fails@example.com",
            "password": "chosen-password-1",
        },
    )
    rv.close()
    assert rv.status_code == 200
    assert rv.json == {"message": ResponseMessage.REGISTRATION_NOTICE.value}
    assert User.find_by_email("admin-mail-fails@example.com") is not None


def test_delete_own_user(client, admin_token):
    rv = client.delete(f'/api/users/{User.get_id_by_slug("admin-admin")}', token=admin_token, json=None)
    assert rv.status_code == 400
    assert rv.json["message"] == ResponseMessage.CANNOT_DELETE_OWN_USER.value


def test_delete_other_user(client, admin_token):
    user_id = User.get_id_by_slug("member-member")
    rv = client.delete(f"/api/users/{user_id}", token=admin_token, json=None)
    assert rv.status_code == 204
    with pytest.raises(NotFound):
        User.get_id_by_slug("other-user")


def test_delete_user_requires_session(client):
    user_id = User.get_id_by_slug("member-member")
    rv = client.delete(f"/api/users/{user_id}")
    assert rv.status_code == 401


def test_delete_user_forbidden_for_non_admin(client, member_token):
    user_id = User.get_id_by_slug("user-user")
    rv = client.delete(f"/api/users/{user_id}", token=member_token, json=None)
    assert rv.status_code == 401


def test_delete_user_forbidden_for_moderator(client, moderator_token):
    user_id = User.get_id_by_slug("user-user")
    rv = client.delete(f"/api/users/{user_id}", token=moderator_token, json=None)
    assert rv.status_code == 401


def test_admin_cannot_delete_other_admin(client, admin_token):
    # Create a second admin user (not superadmin) to delete
    admin_user = User(
        email="other-admin@localcrag.invalid.org",
        password=User.generate_hash("pw"),
        firstname="Other",
        lastname="Admin",
        activated=True,
        superadmin=False,
        admin=True,
        moderator=True,
        member=True,
    )
    db.session.add(admin_user)
    db.session.commit()

    rv = client.delete(f"/api/users/{admin_user.id}", token=admin_token, json=None)
    assert rv.status_code == 401
    assert rv.json["message"] == ResponseMessage.ONLY_SUPERADMINS_CAN_DELETE_OTHER_ADMINS.value


def test_superadmin_can_delete_other_admin(client, superadmin_token):
    # admin_token fixture represents the superadmin user in seeded test data
    admin_user = User(
        email="other-admin-2@localcrag.invalid.org",
        password=User.generate_hash("pw"),
        firstname="Other2",
        lastname="Admin2",
        activated=True,
        superadmin=False,
        admin=True,
        moderator=True,
        member=True,
    )
    db.session.add(admin_user)
    db.session.commit()

    rv = client.delete(f"/api/users/{admin_user.id}", token=superadmin_token, json=None)
    assert rv.status_code == 204
    with pytest.raises(NotFound):
        User.find_by_id(admin_user.id)


def test_delete_nonexistent_user_returns_404(client, admin_token):
    missing_id = str(uuid4())
    rv = client.delete(f"/api/users/{missing_id}", token=admin_token, json=None)
    assert rv.status_code == 404


def test_update_user(client, admin_token, any_file):
    data = {
        "firstname": "Thorsten",
        "lastname": "Test",
        "email": "admin@localcrag.invalid.org",
        "avatar": str(any_file.id),
    }
    rv = client.put("/api/account", token=admin_token, json=data)
    assert rv.status_code == 200, rv.text
    res = rv.json
    assert res["accountLanguage"] == "en"
    assert res["firstname"] == "Thorsten"
    assert res["lastname"] == "Test"
    assert res["avatar"]["id"] == str(any_file.id)
    assert res["avatar"]["originalFilename"] == str(any_file.original_filename)
    assert res["email"] == "admin@localcrag.invalid.org"


def test_update_user_different_email(client, mocker, member_token):
    mock_SMTP_SSL = mocker.MagicMock(name="util.email.smtplib.SMTP_SSL")
    mocker.patch("util.email.smtplib.SMTP_SSL", new=mock_SMTP_SSL)
    data = {
        "firstname": "Thorsten",
        "lastname": "Test",
        "email": "horstpopelfritze@fengelmann.de",
        "avatar": None,
        "currentPassword": "member",
    }
    rv = client.put("/api/account", token=member_token, json=data)
    assert rv.status_code == 200
    res = rv.json
    assert res["accountLanguage"] == "en"
    assert res["firstname"] == "Thorsten"
    assert res["lastname"] == "Test"
    assert res["avatar"] is None
    assert res["email"] == "member@localcrag.invalid.org"  # Mail only updated in a separate step
    sendmail = mock_SMTP_SSL.return_value.__enter__.return_value.sendmail
    assert mock_SMTP_SSL.return_value.__enter__.return_value.login.call_count == 2
    assert sendmail.call_count == 2
    assert {call.args[1] for call in sendmail.call_args_list} == {
        "horstpopelfritze@fengelmann.de",
        "member@localcrag.invalid.org",
    }
    assert mock_SMTP_SSL.return_value.__enter__.return_value.quit.call_count == 2
    stored = User.find_by_email("member@localcrag.invalid.org")
    assert stored.new_email == "horstpopelfritze@fengelmann.de"


def test_update_user_saves_nothing_when_the_passkey_proof_for_a_new_email_fails(client, mocker, member_token):
    user = User.find_by_email("member@localcrag.invalid.org")
    user.password = None
    db.session.add(user)
    db.session.commit()
    firstname, lastname = user.firstname, user.lastname

    def failing_passkey(_credential):
        # The real check consumes the challenge, which commits, before the signature is verified.
        db.session.commit()
        raise Unauthorized(ResponseMessage.WRONG_CREDENTIALS.value)

    mocker.patch("resources.user_resources.authenticate_passkey", side_effect=failing_passkey)
    data = {
        "firstname": "Thorsten",
        "lastname": "Changed",
        "email": "horstpopelfritze@fengelmann.de",
        "avatar": None,
        "passkey": {"id": "invalid"},
    }
    rv = client.put("/api/account", token=member_token, json=data)
    assert rv.status_code == 401
    db.session.expire_all()
    stored = User.find_by_email("member@localcrag.invalid.org")
    assert (stored.firstname, stored.lastname) == (firstname, lastname)
    assert stored.new_email is None


def test_change_email_drops_the_password_reset_link(client):
    user: User = User.find_by_email("admin@localcrag.invalid.org")
    reset_hash = str(uuid4())
    email_hash = str(uuid4())
    user.reset_password_hash = hash_token(reset_hash)
    user.reset_password_hash_created = datetime.now(pytz.utc)
    user.new_email = "masteradmin@localcrag.invalid.org"
    user.new_email_hash = hash_token(email_hash)
    user.new_email_hash_created = datetime.now(pytz.utc)
    db.session.add(user)
    db.session.commit()

    rv = client.put("/api/account/change-email", json={"newEmailHash": email_hash})
    assert rv.status_code == 200
    stored = User.find_by_email("masteradmin@localcrag.invalid.org")
    assert stored.reset_password_hash is None
    reset = client.post(
        "/api/reset-password",
        json={"resetPasswordHash": reset_hash, "newPassword": "Harbor-Lantern-47"},
    )
    assert reset.status_code == 401


def test_change_email(client):
    # Manually add a hash to the user
    user: User = User.find_by_email("admin@localcrag.invalid.org")
    reset_hash = uuid4()
    user.new_email = "masteradmin@localcrag.invalid.org"
    user.new_email_hash = hash_token(reset_hash)
    user.new_email_hash_created = datetime.now(pytz.utc)
    db.session.add(user)

    data = {
        "newEmailHash": reset_hash,
    }
    rv = client.put("/api/account/change-email", json=data)
    assert rv.status_code == 200
    res = rv.json
    assert res["message"] == ResponseMessage.EMAIL_CHANGED.value
    assert "user" not in res
    stored = User.find_by_email("masteradmin@localcrag.invalid.org")
    assert stored.email == "masteradmin@localcrag.invalid.org"
    assert stored.new_email is None
    assert "Max-Age=0" in rv.headers.get("Set-Cookie", "")


def test_change_email_requires_the_current_password(client, member_token):
    data = {
        "firstname": "Thorsten",
        "lastname": "Test",
        "email": "horstpopelfritze@fengelmann.de",
        "avatar": None,
    }
    rv = client.put("/api/account", token=member_token, json=data)
    assert rv.status_code == 401
    assert rv.json["message"] == ResponseMessage.OLD_PASSWORD_INCORRECT.value
    stored = User.find_by_email("member@localcrag.invalid.org")
    assert stored.new_email is None


def _pending_email_change(email: str, new_email: str) -> tuple[str, str]:
    """Gives the user a pending change and returns its (confirm, cancel) tokens."""
    user: User = User.find_by_email(email)
    confirm_token = str(uuid4())
    cancel_token = str(uuid4())
    user.new_email = new_email
    user.new_email_hash = hash_token(confirm_token)
    user.new_email_cancel_hash = hash_token(cancel_token)
    user.new_email_hash_created = datetime.now(pytz.utc)
    db.session.add(user)
    db.session.commit()
    return confirm_token, cancel_token


def test_cancel_email_change(client):
    _, cancel_token = _pending_email_change("admin@localcrag.invalid.org", "masteradmin@localcrag.invalid.org")

    rv = client.put("/api/account/change-email/cancel", json={"newEmailHash": cancel_token})
    assert rv.status_code == 200
    assert rv.json["message"] == ResponseMessage.EMAIL_CHANGE_CANCELLED.value
    stored = User.find_by_email("admin@localcrag.invalid.org")
    assert stored.email == "admin@localcrag.invalid.org"
    assert stored.new_email is None
    assert stored.new_email_hash is None
    assert stored.new_email_cancel_hash is None


def test_cancel_token_cannot_confirm_email_change(client):
    _, cancel_token = _pending_email_change("admin@localcrag.invalid.org", "masteradmin@localcrag.invalid.org")

    rv = client.put("/api/account/change-email", json={"newEmailHash": cancel_token})
    assert rv.status_code == 401
    assert rv.json["message"] == ResponseMessage.NEW_EMAIL_HASH_INVALID.value
    stored = User.find_by_email("admin@localcrag.invalid.org")
    assert stored.new_email == "masteradmin@localcrag.invalid.org"
    assert User.find_by_email("masteradmin@localcrag.invalid.org") is None


def test_confirm_token_cannot_cancel_email_change(client):
    confirm_token, _ = _pending_email_change("admin@localcrag.invalid.org", "masteradmin@localcrag.invalid.org")

    rv = client.put("/api/account/change-email/cancel", json={"newEmailHash": confirm_token})
    assert rv.status_code == 401
    assert rv.json["message"] == ResponseMessage.NEW_EMAIL_HASH_INVALID.value
    stored = User.find_by_email("admin@localcrag.invalid.org")
    assert stored.new_email == "masteradmin@localcrag.invalid.org"

    # The confirm token still does its own job.
    assert client.put("/api/account/change-email", json={"newEmailHash": confirm_token}).status_code == 200
    assert User.find_by_email("masteradmin@localcrag.invalid.org") is not None


def test_cancel_email_change_expired_token(client):
    _, cancel_token = _pending_email_change("admin@localcrag.invalid.org", "masteradmin@localcrag.invalid.org")
    user = User.find_by_email("admin@localcrag.invalid.org")
    user.new_email_hash_created = datetime.now(pytz.utc) - timedelta(days=1)
    db.session.add(user)
    db.session.commit()

    rv = client.put("/api/account/change-email/cancel", json={"newEmailHash": cancel_token})
    assert rv.status_code == 401


def test_email_change_mails_carry_different_tokens(client, member_token, smtp_mock):
    data = {
        "firstname": "Member",
        "lastname": "Test",
        "email": "moved-tokens@example.com",
        "avatar": None,
        "currentPassword": "member",
    }
    assert client.put("/api/account", token=member_token, json=data).status_code == 200
    confirm_token = mailed_token(smtp_mock, "moved-tokens@example.com", "change-email#")
    cancel_token = mailed_token(smtp_mock, "member@localcrag.invalid.org", "change-email/cancel#")
    assert confirm_token != cancel_token

    # Each inbox gets only its own token.
    mails = {
        call.args[1]: call.args[2] for call in smtp_mock.return_value.__enter__.return_value.sendmail.call_args_list
    }
    assert cancel_token not in mails["moved-tokens@example.com"]
    assert confirm_token not in mails["member@localcrag.invalid.org"]


def test_change_email_invalid_token(client):
    # Manually add a hash to the user
    user: User = User.find_by_email("admin@localcrag.invalid.org")
    reset_hash = uuid4()
    user.new_email = "masteradmin@localcrag.invalid.org"
    user.new_email_hash = hash_token(reset_hash)
    user.new_email_hash_created = datetime.now(pytz.utc)
    db.session.add(user)

    data = {
        "newEmailHash": "lol",
    }
    rv = client.put("/api/account/change-email", json=data)
    assert rv.status_code == 401


def test_change_email_expired_token(client):
    # Manually add a hash to the user
    user: User = User.find_by_email("admin@localcrag.invalid.org")
    reset_hash = uuid4()
    user.new_email = "masteradmin@localcrag.invalid.org"
    user.new_email_hash = hash_token(reset_hash)
    user.new_email_hash_created = datetime.now(pytz.utc) - timedelta(days=1)
    db.session.add(user)

    data = {
        "newEmailHash": reset_hash,
    }
    rv = client.put("/api/account/change-email", json=data)
    assert rv.status_code == 401


def test_update_user_taken_email_matches_a_free_address(client, mocker, member_token):
    """A taken address gets the same response and no confirmation mail."""
    send_mail = mocker.patch("resources.user_resources.send_change_email_address_email")
    data = {
        "firstname": "Thorsten",
        "lastname": "Test",
        "email": "user@localcrag.invalid.org",
        "avatar": None,
        "currentPassword": "member",
    }
    rv = client.put("/api/account", token=member_token, json=data)
    assert rv.status_code == 200
    assert rv.json["email"] == "member@localcrag.invalid.org"
    assert rv.json["firstname"] == "Thorsten"
    send_mail.assert_not_called()

    stored = User.find_by_email("member@localcrag.invalid.org")
    assert stored.new_email is None
    assert stored.new_email_hash is None


def _request_email_change(client, member_token, email):
    data = {
        "firstname": "Thorsten",
        "lastname": "Test",
        "email": email,
        "avatar": None,
        "currentPassword": "member",
    }
    return client.put("/api/account", token=member_token, json=data)


def test_update_user_email_held_by_an_expired_pending_change(client, member_token, smtp_mock):
    """Another account's expired pending change does not block the address."""
    _pending_email_change("admin@localcrag.invalid.org", "wanted@example.com")
    other = User.find_by_email("admin@localcrag.invalid.org")
    other.new_email_hash_created = datetime.now(pytz.utc) - timedelta(days=1, minutes=1)
    db.session.add(other)
    db.session.commit()

    rv = _request_email_change(client, member_token, "wanted@example.com")
    assert rv.status_code == 200, rv.text
    assert rv.json["firstname"] == "Thorsten"

    stored = User.find_by_email("member@localcrag.invalid.org")
    assert stored.new_email == "wanted@example.com"
    assert stored.new_email_hash is not None
    assert mailed_token(smtp_mock, "wanted@example.com", "change-email#")

    other = User.find_by_email("admin@localcrag.invalid.org")
    assert other.new_email is None
    assert other.new_email_hash is None
    assert other.new_email_cancel_hash is None
    assert other.new_email_hash_created is None


def test_update_user_email_held_by_a_valid_pending_change(client, mocker, member_token):
    """Another account's valid pending change gets the same answer as a taken address."""
    send_mail = mocker.patch("resources.user_resources.send_change_email_address_email")
    send_notice = mocker.patch("resources.user_resources.send_email_change_notice")
    _pending_email_change("member@localcrag.invalid.org", "own-old-request@example.com")
    _pending_email_change("admin@localcrag.invalid.org", "wanted@example.com")

    rv = _request_email_change(client, member_token, "wanted@example.com")
    assert rv.status_code == 200, rv.text
    assert rv.json["email"] == "member@localcrag.invalid.org"
    assert rv.json["firstname"] == "Thorsten"
    send_mail.assert_not_called()
    send_notice.assert_not_called()

    stored = User.find_by_email("member@localcrag.invalid.org")
    assert stored.firstname == "Thorsten"
    assert stored.new_email is None
    assert stored.new_email_hash is None
    assert User.find_by_email("admin@localcrag.invalid.org").new_email == "wanted@example.com"


def test_update_user_email_race_on_pending_change(client, mocker, member_token):
    """A unique violation from a concurrent request gets the taken-address answer, not a 500."""
    send_mail = mocker.patch("resources.user_resources.send_change_email_address_email")
    mocker.patch("resources.user_resources._email_reserved_by_someone_else", return_value=False)
    _pending_email_change("admin@localcrag.invalid.org", "wanted@example.com")

    rv = _request_email_change(client, member_token, "wanted@example.com")
    assert rv.status_code == 200, rv.text
    assert rv.json["firstname"] == "Thorsten"
    send_mail.assert_not_called()

    stored = User.find_by_email("member@localcrag.invalid.org")
    assert stored.firstname == "Thorsten"
    assert stored.new_email is None


def test_update_user_invalid_email(client, member_token):
    data = {
        "firstname": "Thorsten",
        "lastname": "Test",
        "email": "localcragfengelmann.de",
        "avatar": None,
    }
    rv = client.put("/api/account", token=member_token, json=data)
    assert rv.status_code == 400
    res = rv.json
    assert res["message"] == ResponseMessage.EMAIL_INVALID.value


def test_promote_answer_holds_no_private_account_data(client, admin_token):
    user = User.find_by_slug("user-user")

    rv = client.put(f"/api/users/{user.id}/promote", token=admin_token, json={"promotionTarget": "USER"})

    assert rv.status_code == 200
    assert rv.json["id"] == str(user.id)
    assert rv.json["member"] is False
    for private_field in (
        "email",
        "activated",
        "lastLoginAt",
        "lastSeenAt",
        "passwordChangedAt",
        "hasPassword",
        "totpEnabled",
        "emailTwoFactorEnabled",
    ):
        assert private_field not in rv.json


def test_promote_user_to_member(client, admin_token):
    user = User.find_by_slug("user-user")

    data = {
        "promotionTarget": "USER",
    }
    rv = client.put(f"/api/users/{user.id}/promote", token=admin_token, json=data)
    assert rv.status_code == 200
    res = rv.json
    assert res["superadmin"] is False
    assert res["admin"] is False
    assert res["moderator"] is False
    assert res["member"] is False

    data = {
        "promotionTarget": "MEMBER",
    }
    rv = client.put(f"/api/users/{user.id}/promote", token=admin_token, json=data)
    assert rv.status_code == 200
    res = rv.json
    assert res["superadmin"] is False
    assert res["admin"] is False
    assert res["moderator"] is False
    assert res["member"] is True

    data = {
        "promotionTarget": "MODERATOR",
    }
    rv = client.put(f"/api/users/{user.id}/promote", token=admin_token, json=data)
    assert rv.status_code == 200
    res = rv.json
    assert res["superadmin"] is False
    assert res["admin"] is False
    assert res["moderator"] is True
    assert res["member"] is True

    data = {
        "promotionTarget": "ADMIN",
    }
    rv = client.put(f"/api/users/{user.id}/promote", token=admin_token, json=data)
    assert rv.status_code == 200
    res = rv.json
    assert res["superadmin"] is False
    assert res["admin"] is True
    assert res["moderator"] is True
    assert res["member"] is True


def test_moderator_cannot_grant_member_status(client, moderator_token):
    user = User.find_by_slug("user-user")
    assert user.member is False

    rv = client.put(f"/api/users/{user.id}/promote", token=moderator_token, json={"promotionTarget": "MEMBER"})

    assert rv.status_code == 401
    assert rv.json["message"] == ResponseMessage.UNAUTHORIZED.value
    assert User.find_by_slug("user-user").member is False


def test_moderator_cannot_revoke_member_status(client, moderator_token, admin_token):
    user = User.find_by_slug("user-user")
    granted = client.put(f"/api/users/{user.id}/promote", token=admin_token, json={"promotionTarget": "MEMBER"})
    assert granted.status_code == 200

    rv = client.put(f"/api/users/{user.id}/promote", token=moderator_token, json={"promotionTarget": "USER"})

    assert rv.status_code == 401
    assert rv.json["message"] == ResponseMessage.UNAUTHORIZED.value
    assert User.find_by_slug("user-user").member is True


def test_admin_can_grant_and_revoke_member_status(client, admin_token):
    user = User.find_by_slug("user-user")

    granted = client.put(f"/api/users/{user.id}/promote", token=admin_token, json={"promotionTarget": "MEMBER"})
    assert granted.status_code == 200
    assert granted.json["member"] is True
    assert User.find_by_slug("user-user").member is True

    revoked = client.put(f"/api/users/{user.id}/promote", token=admin_token, json={"promotionTarget": "USER"})
    assert revoked.status_code == 200
    assert revoked.json["member"] is False
    assert User.find_by_slug("user-user").member is False


def test_moderator_cannot_grant_staff_roles(client, moderator_token):
    user = User.find_by_slug("user-user")
    for target in ("MODERATOR", "ADMIN"):
        rv = client.put(f"/api/users/{user.id}/promote", token=moderator_token, json={"promotionTarget": target})
        assert rv.status_code == 401
        assert rv.json["message"] == ResponseMessage.UNAUTHORIZED.value
    stored = User.find_by_slug("user-user")
    assert stored.moderator is False
    assert stored.admin is False


def test_moderator_cannot_change_suggestion_rights(client, moderator_token, admin_token):
    user = User.find_by_slug("user-user")
    url = f"/api/users/{user.id}/suggestion-permission"

    rv = client.put(url, token=moderator_token, json={"suggestionsEnabled": False})
    assert rv.status_code == 401
    assert rv.json["message"] == ResponseMessage.UNAUTHORIZED.value

    rv = client.put(url, token=admin_token, json={"suggestionsEnabled": False})
    assert rv.status_code == 200
    assert rv.json["suggestionsEnabled"] is False


def test_moderator_cannot_change_an_existing_moderator(client, moderator_token, admin_token):
    user = User.find_by_slug("user-user")
    promoted = client.put(f"/api/users/{user.id}/promote", token=admin_token, json={"promotionTarget": "MODERATOR"})
    assert promoted.status_code == 200

    for target in ("USER", "MEMBER"):
        rv = client.put(f"/api/users/{user.id}/promote", token=moderator_token, json={"promotionTarget": target})
        assert rv.status_code == 401
        assert rv.json["message"] == ResponseMessage.UNAUTHORIZED.value

    stored = User.find_by_slug("user-user")
    assert stored.admin is False
    assert stored.moderator is True
    assert stored.member is True

    demoted = client.put(f"/api/users/{user.id}/promote", token=admin_token, json={"promotionTarget": "USER"})
    assert demoted.status_code == 200
    assert demoted.json["moderator"] is False
    assert demoted.json["member"] is False


def test_only_superadmin_can_change_an_admin(client, admin_token, superadmin_token):
    user = User.find_by_slug("user-user")
    granted = client.put(f"/api/users/{user.id}/promote", token=superadmin_token, json={"promotionTarget": "ADMIN"})
    assert granted.status_code == 200
    assert granted.json["admin"] is True

    denied = client.put(f"/api/users/{user.id}/promote", token=admin_token, json={"promotionTarget": "USER"})
    assert denied.status_code == 401
    assert User.find_by_slug("user-user").admin is True

    cleared = client.put(f"/api/users/{user.id}/promote", token=superadmin_token, json={"promotionTarget": "USER"})
    assert cleared.status_code == 200
    assert cleared.json["admin"] is False


def test_successful_get_user_grades(client):
    rv = client.get("/api/users/admin-admin/grades")
    assert rv.status_code == 200
    res = rv.json
    assert "distribution" in res
    assert "flashDistribution" in res
    assert res["distribution"]["BOULDER"]["FB"] == {"22": 1}


def test_successful_get_user_statistics(client):
    rv = client.get("/api/users/admin-admin/statistics")
    assert rv.status_code == 200
    res = rv.json
    assert res["ascentsPerYear"] == {"2024": 1}
    assert res["sessions"] == [{"date": "2024-04-16", "lineType": "BOULDER", "gradeScale": "FB", "grades": [22]}]
    totals = res["ascentTotals"]
    assert totals["total"] == 1
    assert totals["flashCount"] == 0
    assert totals["flashPercent"] == 0.0
    assert totals["faCount"] == 1
    assert totals["upgradeCount"] == 0
    assert totals["downgradeCount"] == 0
    assert totals["biggestUpgradeGrades"] == 0
    assert totals["biggestDowngradeGrades"] == 0
    assert totals["softPercent"] == 0.0
    assert totals["hardPercent"] == 100.0
    assert totals["hardestAscentGrades"] == [{"lineType": "BOULDER", "gradeScale": "FB", "gradeValue": 22}]
    assert totals["hardestFlashGrades"] == []
    assert totals["hardestFaGrades"] == [{"lineType": "BOULDER", "gradeScale": "FB", "gradeValue": 22}]
    assert res["globalRankByLineType"]["BOULDER"] == 1
    assert res["globalRankTop50ByLineType"]["BOULDER"] == 1
    assert res["globalRankTotalCountByLineType"]["BOULDER"] == 1
    assert res["globalRanks"] == [
        {
            "lineType": "BOULDER",
            "gradeScale": "FB",
            "rankTop10": 1,
            "rankTop50": 1,
            "rankTotalCount": 1,
        }
    ]
    assert "social" in res
    assert "galleryImagesUploaded" in res["social"]
    assert "moderation" in res
    assert res["moderation"]["cragsCreated"] >= 0


def test_user_statistics_excludes_secret_creations(client, user_token, member_token):
    from models.area import Area
    from models.crag import Crag
    from models.line import Line
    from models.sector import Sector

    admin = User.find_by_email("admin@localcrag.invalid.org")
    crag = Crag.find_by_slug("brione")
    sector = Sector.find_by_slug("pampelmousse")
    area = Area.find_by_slug("shark-attack")
    line = Line.find_by_slug("super-spreader")
    for entity in (crag, sector, area, line):
        entity.created_by_id = admin.id
    db.session.commit()

    before = client.get(f"/api/users/{admin.slug}/statistics").json["moderation"]

    for entity in (crag, sector, area, line):
        entity.secret = True
    db.session.commit()

    for token in (None, user_token):
        public = client.get(f"/api/users/{admin.slug}/statistics", token=token).json["moderation"]
        assert public["cragsCreated"] == before["cragsCreated"] - 1
        assert public["sectorsCreated"] == before["sectorsCreated"] - 1
        assert public["areasCreated"] == before["areasCreated"] - 1
        assert public["linesCreated"] == before["linesCreated"] - 1

    member = client.get(f"/api/users/{admin.slug}/statistics", token=member_token).json["moderation"]
    assert member["cragsCreated"] == before["cragsCreated"]
    assert member["sectorsCreated"] == before["sectorsCreated"]
    assert member["areasCreated"] == before["areasCreated"]
    assert member["linesCreated"] == before["linesCreated"]


def test_user_statistics_sessions_group_ranking_points(client):
    """A session is one day. Points are the ranking grade, not the personal opinion."""
    from models.area import Area
    from models.ascent import Ascent
    from models.enums.line_type_enum import LineTypeEnum
    from models.enums.starting_position_enum import StartingPositionEnum
    from models.line import Line

    admin = User.find_by_email("admin@localcrag.invalid.org")
    area_id = Area.get_id_by_slug("shark-attack")

    def add_ascent(name, line_type, scale, author_grade, user_grade, ascent_date):
        line = Line()
        line.name = name
        line.type = line_type
        line.area_id = area_id
        line.grade_scale = scale
        line.author_grade_value = author_grade
        line.user_grade_value = user_grade
        line.starting_position = StartingPositionEnum.STAND
        db.session.add(line)
        db.session.flush()

        ascent = Ascent()

        ascent.rating = 3
        ascent.grade_value = 1
        ascent.date = ascent_date
        ascent.ascent_date = ascent_date
        ascent.created_by_id = admin.id
        ascent.line_id = line.id
        db.session.add(ascent)

    add_ascent("Session Hard", LineTypeEnum.BOULDER, "FB", 18, 8, "2024-05-01")
    add_ascent("Session Easy", LineTypeEnum.BOULDER, "FB", 10, 4, "2024-05-01")
    add_ascent("Session Project", LineTypeEnum.BOULDER, "FB", -1, -1, "2024-05-01")
    add_ascent("Session Route", LineTypeEnum.SPORT, "UIAA", 15, 12, "2024-05-01")
    add_ascent("Session Later", LineTypeEnum.BOULDER, "FB", 30, 30, "2024-06-02")
    db.session.commit()

    sessions = {
        (row["date"], row["lineType"], row["gradeScale"]): row["grades"]
        for row in client.get(f"/api/users/{admin.slug}/statistics").json["sessions"]
    }
    assert sessions[("2024-04-16", "BOULDER", "FB")] == [22]
    assert sessions[("2024-05-01", "BOULDER", "FB")] == [18, 10]
    assert sessions[("2024-05-01", "SPORT", "UIAA")] == [15]
    assert sessions[("2024-06-02", "BOULDER", "FB")] == [30]


def test_user_statistics_shared_ranks_on_tied_scores(client):
    """Equal primary scores share a competition rank; next score skips (1,1,3)."""
    from models.enums.line_type_enum import LineTypeEnum
    from models.ranking import Ranking
    from util.build_rankings import assign_competition_ranks

    admin = User.find_by_email("admin@localcrag.invalid.org")
    member = User.find_by_email("member@localcrag.invalid.org")
    other = User.find_by_email("user@localcrag.invalid.org")

    # Admin already has global BOULDER ranking (top_10=22) from seed data.
    # Member ties admin on top_10; other places third with a lower score.
    for user, top_10, top_50, total_count in (
        (member, 22, 10, 1),
        (other, 15, 15, 2),
    ):
        ranking = Ranking()
        ranking.user_id = user.id
        ranking.top_10 = top_10
        ranking.top_50 = top_50
        ranking.top_values = [top_10]
        ranking.total_count = total_count
        ranking.type = LineTypeEnum.BOULDER
        ranking.scale = "FB"
        ranking.secret = False
        db.session.add(ranking)
    db.session.commit()
    assign_competition_ranks()

    admin_stats = client.get(f"/api/users/{admin.slug}/statistics").json
    member_stats = client.get(f"/api/users/{member.slug}/statistics").json
    other_stats = client.get(f"/api/users/{other.slug}/statistics").json

    assert admin_stats["globalRankByLineType"]["BOULDER"] == 1
    assert member_stats["globalRankByLineType"]["BOULDER"] == 1
    assert other_stats["globalRankByLineType"]["BOULDER"] == 3


def _register(client, email, password="chosen-password-1", firstname="Thorsten"):
    return client.post(
        "/api/users",
        json={"firstname": firstname, "lastname": "Test", "email": email, "password": password},
    )


def test_register_replaces_an_unactivated_account(client, smtp_mock):
    email = "squatted@example.com"
    assert _register(client, email, "squatter-password-1", firstname="Squatter").status_code == 200
    squatter = User.find_by_email(email)
    squatter_id = squatter.id
    squatter_hash = mailed_token(smtp_mock, email, "activate-account#")

    assert _register(client, email, "owner-password-1", firstname="Owner").status_code == 200
    db.session.expire_all()
    owner = User.find_by_email(email)
    assert owner.id != squatter_id
    assert owner.firstname == "Owner"
    assert owner.activated is False
    assert User.query.filter_by(email=email).count() == 1
    assert db.session.get(User, squatter_id) is None
    assert User.verify_hash("owner-password-1", owner.password)

    # The squatter's link no longer works, the new one does.
    stale = client.post(
        "/api/activate-account",
        json={"activationHash": squatter_hash, "email": email, "password": "squatter-password-1"},
    )
    assert stale.status_code == 401
    activated = client.post(
        "/api/activate-account",
        json={
            "activationHash": mailed_token(smtp_mock, email, "activate-account#"),
            "email": email,
            "password": "owner-password-1",
        },
    )
    assert activated.status_code == 202


def test_register_keeps_the_unactivated_superadmin(client, mocker, smtp_mock):
    notice = mocker.patch("resources.user_resources.send_registration_attempt_email")
    superadmin = User.query.filter_by(superadmin=True).first()
    superadmin.activated = False
    db.session.add(superadmin)
    db.session.commit()

    assert _register(client, superadmin.email, "other-password-1").status_code == 200
    db.session.expire_all()
    assert User.find_by_email(superadmin.email).id == superadmin.id
    notice.assert_called_once()


def test_promote_rejects_an_unactivated_user(client, admin_token, smtp_mock):
    email = "not-yet-active@example.com"
    assert _register(client, email).status_code == 200
    pending = User.find_by_email(email)

    rv = client.put(f"/api/users/{pending.id}/promote", token=admin_token, json={"promotionTarget": "MEMBER"})
    assert rv.status_code == 400
    assert rv.json["message"] == ResponseMessage.USER_NOT_ACTIVATED.value
    db.session.expire_all()
    assert User.find_by_email(email).member is False


def test_update_account_with_unknown_avatar_returns_404(client, member_token):
    data = {
        "firstname": "Thorsten",
        "lastname": "Test",
        "email": "member@localcrag.invalid.org",
        "avatar": str(uuid4()),
    }
    rv = client.put("/api/account", token=member_token, json=data)
    assert rv.status_code == 404
    db.session.rollback()
    user = User.find_by_email("member@localcrag.invalid.org")
    assert user.avatar_id is None
    assert user.firstname != "Thorsten"


def test_user_statistics_sessions_leave_out_ascents_logged_with_only_a_year(client):
    import datetime

    from models.area import Area
    from models.enums.line_type_enum import LineTypeEnum
    from models.enums.starting_position_enum import StartingPositionEnum
    from models.line import Line

    admin = User.find_by_email("admin@localcrag.invalid.org")
    before = client.get(f"/api/users/{admin.slug}/statistics").json
    line = Line()
    line.name = "Year Only Session"
    line.type = LineTypeEnum.BOULDER
    line.area_id = Area.get_id_by_slug("shark-attack")
    line.grade_scale = "FB"
    line.author_grade_value = 12
    line.user_grade_value = 12
    line.starting_position = StartingPositionEnum.STAND
    db.session.add(line)
    db.session.flush()
    ascent = Ascent()
    ascent.rating = 3
    ascent.grade_value = 12
    ascent.year = 2023
    ascent.date = None
    # Stored for sorting. It is not a day the user climbed on.
    ascent.ascent_date = datetime.date(2023, 1, 1)
    ascent.created_by_id = admin.id
    ascent.line_id = line.id
    db.session.add(ascent)
    db.session.commit()

    after = client.get(f"/api/users/{admin.slug}/statistics").json
    assert after["sessions"] == before["sessions"]
    assert all(row["date"] != "2023-01-01" for row in after["sessions"])
    assert after["ascentsPerYear"].get("2023", 0) == before["ascentsPerYear"].get("2023", 0) + 1
