import smtplib
import threading
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

import pytest
from flask import render_template

from app import app
from extensions import db
from i18n.mail_common import merge_mail_translations
from i18n.reset_password_mail import reset_password_mail
from models.enums.notification_type_enum import NotificationTypeEnum
from models.instance_settings import InstanceSettings
from models.notification import Notification
from models.user import User
from util.email import (
    SMTP_TIMEOUT_SECONDS,
    _apply_instance_branding,
    _html_to_plain_text,
    _is_reserved_invalid_recipient,
    build_i18n_keyword_arg_dict,
    log_decoded_email_parts,
    send_generic_mail,
    send_notification_digest_email,
    send_user_registered_email,
)


def test_mail_common_provides_shared_translations():
    merged = merge_mail_translations("en", reset_password_mail["en"])
    assert merged["hello"] == "Hello"
    assert merged["copyright"] == "© {copyright_owner} - All rights reserved."
    assert merged["greetings"] == "Your {instance_name} team"
    assert merged["subject"] == "Reset {instance_name} password"


def test_apply_instance_branding_injects_instance_name_and_copyright_owner():
    with app.app_context():
        settings = InstanceSettings.return_it()
        i18n_keyword_arg_dict = build_i18n_keyword_arg_dict("en", reset_password_mail)
        _apply_instance_branding(i18n_keyword_arg_dict)

        assert i18n_keyword_arg_dict["instance_name"] == settings.instance_name
        assert i18n_keyword_arg_dict["copyright_owner"] == settings.copyright_owner
        assert settings.copyright_owner in i18n_keyword_arg_dict["i18n_copyright"]
        assert settings.instance_name in i18n_keyword_arg_dict["i18n_subject"]
        assert settings.instance_name in i18n_keyword_arg_dict["i18n_greetings"]
        assert i18n_keyword_arg_dict["i18n_thanks"] == settings.mail_greeting
        assert "{instance_name}" not in i18n_keyword_arg_dict["i18n_subject"]
        assert "{instance_name}" not in i18n_keyword_arg_dict["i18n_greetings"]


def test_reset_password_mail_template_uses_instance_branding():
    with app.app_context():
        settings = InstanceSettings.return_it()
        i18n_keyword_arg_dict = build_i18n_keyword_arg_dict("en", reset_password_mail)
        _apply_instance_branding(i18n_keyword_arg_dict)

        html = render_template(
            "reset-password-mail.html",
            name="Jane Doe",
            action_link="https://example.com/reset",
            frontend_host="https://example.com",
            **i18n_keyword_arg_dict,
        )

        assert settings.instance_name in html
        assert settings.copyright_owner in html
        assert settings.mail_greeting in html
        assert 'class="email-masthead_name"' in html
        assert "account#notification-mails" not in html
        assert "Turn off notification emails" not in html


def test_html_to_plain_text_strips_tags_and_script():
    html = "<p>Pass: <strong>secret123</strong></p><script>evil()</script><style>.x{}</style>"
    plain = _html_to_plain_text(html)
    assert "secret123" in plain
    assert "evil()" not in plain
    assert "<p>" not in plain


def test_log_decoded_email_parts_logs_markup_then_plain(caplog):
    import logging

    with app.app_context():
        # app.logger has propagate=False; attach caplog handler to capture its output.
        app.logger.addHandler(caplog.handler)
        caplog.set_level(logging.INFO, logger=app.logger.name)
        try:
            msg = MIMEMultipart("alternative")
            msg["Subject"] = "x"
            msg.attach(MIMEText("<p>a <b>b</b></p>", "html", "utf-8"))
            log_decoded_email_parts(msg)
            out = caplog.text
            assert "--- Mail (with markup) ---" in out
            assert "<p>a <b>b</b></p>" in out
            assert "--- Mail (plain text) ---" in out
            plain_section = out.split("--- Mail (plain text) ---", 1)[1]
            assert "a" in plain_section and "b" in plain_section
            assert "<p>" not in plain_section
            assert "Could not decode part" not in out
        finally:
            app.logger.removeHandler(caplog.handler)


def test_reserved_invalid_tld_is_not_handed_to_smtp(smtp_mock):
    assert _is_reserved_invalid_recipient("migration-user-000@localcrag.invalid")
    assert _is_reserved_invalid_recipient("User <Migration-User-000@LocalCrag.INVALID>")
    assert not _is_reserved_invalid_recipient("member@localcrag.invalid.org")
    assert not _is_reserved_invalid_recipient("person@example.com")

    reserved = MIMEMultipart()
    reserved["From"] = "noreply@example.com"
    reserved["To"] = "migration-user-000@localcrag.invalid"
    reserved["Subject"] = "should not send"
    fixture_domain = MIMEMultipart()
    fixture_domain["From"] = "noreply@example.com"
    fixture_domain["To"] = "member@localcrag.invalid.org"
    fixture_domain["Subject"] = "should send"
    deliverable = MIMEMultipart()
    deliverable["From"] = "noreply@example.com"
    deliverable["To"] = "person@example.com"
    deliverable["Subject"] = "should send"

    with app.app_context():
        config_keys = ("PRINT_MAILS_TO_CONSOLE", "SMTP_TYPE", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD")
        previous = {key: app.config.get(key) for key in config_keys}
        app.config["PRINT_MAILS_TO_CONSOLE"] = False
        app.config["SMTP_TYPE"] = "smtps"
        app.config["SMTP_HOST"] = "smtp.example.com"
        app.config["SMTP_PORT"] = 465
        app.config["SMTP_USER"] = "user"
        app.config["SMTP_PASSWORD"] = "password"
        try:
            send_generic_mail(reserved)
            assert smtp_mock.call_count == 0
            send_generic_mail(fixture_domain)
            send_generic_mail(deliverable)
            assert smtp_mock.call_count == 2
        finally:
            app.config.update(previous)


def test_smtp_recipient_refusal_does_not_raise(smtp_mock):
    smtp_mock.return_value.__enter__.return_value.sendmail.side_effect = smtplib.SMTPRecipientsRefused({})
    refused = MIMEMultipart()
    refused["From"] = "noreply@example.com"
    refused["To"] = "person@example.com"
    refused["Subject"] = "refused"

    with app.app_context():
        config_keys = ("PRINT_MAILS_TO_CONSOLE", "SMTP_TYPE", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD")
        previous = {key: app.config.get(key) for key in config_keys}
        app.config["PRINT_MAILS_TO_CONSOLE"] = False
        app.config["SMTP_TYPE"] = "smtps"
        app.config["SMTP_HOST"] = "smtp.example.com"
        app.config["SMTP_PORT"] = 465
        app.config["SMTP_USER"] = "user"
        app.config["SMTP_PASSWORD"] = "password"
        try:
            send_generic_mail(refused)
        finally:
            app.config.update(previous)


def _assert_mail_uses_german_subject(smtp_mock, expected_subject: str, english_subject: str):
    from email import message_from_string

    raw = smtp_mock.return_value.__enter__.return_value.sendmail.call_args[0][2]
    mail = message_from_string(raw)
    assert mail["Subject"] == expected_subject
    assert english_subject not in mail["Subject"]


def test_user_registered_email_uses_receiver_language(client, smtp_mock):
    registered_user = User.find_by_email("member@localcrag.invalid.org")
    receiver = User.find_by_email("admin@localcrag.invalid.org")
    registered_user.account_settings.language = "en"
    receiver.account_settings.language = "de"
    db.session.commit()

    send_user_registered_email(registered_user, receiver, user_count=42)
    _assert_mail_uses_german_subject(smtp_mock, "Neuer Benutzer!", "New user")


def _sent_mail_html(smtp_mock) -> str:
    from email import message_from_string

    raw = smtp_mock.return_value.__enter__.return_value.sendmail.call_args[0][2]
    mail = message_from_string(raw)
    html_part = mail.get_payload()[0]
    return html_part.get_payload(decode=True).decode(html_part.get_content_charset() or "utf-8")


def test_notification_digest_email_footer_links_to_account_notification_settings(client, smtp_mock):
    receiver = User.find_by_email("member@localcrag.invalid.org")
    receiver.account_settings.language = "en"
    note = Notification()
    note.user_id = receiver.id
    note.type = NotificationTypeEnum.REACTION
    db.session.add(note)
    db.session.commit()

    send_notification_digest_email(receiver, [note])

    html = _sent_mail_html(smtp_mock)
    assert "http://localhost:4200/account#notification-mails" in html
    assert "Turn off notification emails" in html
    assert 'class="email-footer"' in html


def test_notification_digest_email_footer_uses_receiver_language(client, smtp_mock):
    receiver = User.find_by_email("member@localcrag.invalid.org")
    receiver.account_settings.language = "de"
    note = Notification()
    note.user_id = receiver.id
    note.type = NotificationTypeEnum.REACTION
    db.session.add(note)
    db.session.commit()

    send_notification_digest_email(receiver, [note])

    html = _sent_mail_html(smtp_mock)
    assert "Benachrichtigungs-E-Mails deaktivieren" in html
    assert "Turn off notification emails" not in html
    assert "/account#notification-mails" in html


def test_smtps_verifies_the_server_certificate(smtp_mock):
    import ssl

    deliverable = MIMEMultipart()
    deliverable["From"] = "noreply@example.com"
    deliverable["To"] = "person@example.com"
    deliverable["Subject"] = "verified"

    with app.app_context():
        config_keys = ("PRINT_MAILS_TO_CONSOLE", "SMTP_TYPE", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD")
        previous = {key: app.config.get(key) for key in config_keys}
        app.config["PRINT_MAILS_TO_CONSOLE"] = False
        app.config["SMTP_TYPE"] = "smtps"
        app.config["SMTP_HOST"] = "smtp.example.com"
        app.config["SMTP_PORT"] = 465
        app.config["SMTP_USER"] = "user"
        app.config["SMTP_PASSWORD"] = "password"
        try:
            send_generic_mail(deliverable)
        finally:
            app.config.update(previous)

    assert smtp_mock.call_count == 1
    context = smtp_mock.call_args.kwargs.get("context")
    assert isinstance(context, ssl.SSLContext)
    assert context.verify_mode == ssl.CERT_REQUIRED
    assert context.check_hostname is True


@pytest.fixture
def smtps_settings():
    """Real SMTP settings instead of printing mails, restored afterwards."""
    keys = ("PRINT_MAILS_TO_CONSOLE", "SMTP_TYPE", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD")
    previous = {key: app.config.get(key) for key in keys}
    app.config.update(
        PRINT_MAILS_TO_CONSOLE=False,
        SMTP_TYPE="smtps",
        SMTP_HOST="smtp.example.com",
        SMTP_PORT=465,
        SMTP_USER="user",
        SMTP_PASSWORD="password",
    )
    yield
    app.config.update(previous)


def _deliverable_mail():
    mail = MIMEMultipart()
    mail["From"] = "noreply@example.com"
    mail["To"] = "person@example.com"
    mail["Subject"] = "hello"
    return mail


def test_smtp_connection_has_a_timeout(smtp_mock, smtps_settings):
    with app.app_context():
        send_generic_mail(_deliverable_mail())
    assert smtp_mock.call_args.kwargs["timeout"] == SMTP_TIMEOUT_SECONDS


@pytest.mark.parametrize("error", [ConnectionRefusedError("refused"), TimeoutError("timed out")])
def test_unreachable_mail_server_is_logged_not_raised(smtp_mock, smtps_settings, error, caplog):
    smtp_mock.side_effect = error
    # app.logger does not propagate; attach caplog's handler directly.
    app.logger.addHandler(caplog.handler)
    try:
        with app.app_context():
            send_generic_mail(_deliverable_mail())
    finally:
        app.logger.removeHandler(caplog.handler)
    assert "Failed to send mail to person@example.com" in caplog.text


def test_forgot_password_answers_the_same_while_the_mail_server_is_down(client, smtp_mock, smtps_settings):
    member = User.find_by_email("member@localcrag.invalid.org")
    member.email = "member@example.com"
    db.session.commit()
    smtp_mock.side_effect = ConnectionRefusedError("refused")

    registered = client.post("/api/forgot-password", json={"email": "member@example.com"})
    unknown = client.post("/api/forgot-password", json={"email": "nobody@example.com"})

    assert smtp_mock.call_count == 1
    assert registered.status_code == unknown.status_code == 200
    assert registered.json == unknown.json


def test_mail_is_sent_after_the_request_returns(smtp_mock, smtps_settings):
    server_answers = threading.Event()
    smtp_mock.return_value.__enter__.return_value.sendmail.side_effect = lambda *args: server_answers.wait(5)
    app.config["MAIL_SEND_IN_BACKGROUND"] = True
    try:
        with app.app_context():
            pending = send_generic_mail(_deliverable_mail())
        # The caller is back while the mail server has not answered yet.
        assert pending is not None and not pending.done()
        server_answers.set()
        pending.result(timeout=5)
        assert smtp_mock.return_value.__enter__.return_value.sendmail.call_count == 1
    finally:
        server_answers.set()
        app.config["MAIL_SEND_IN_BACKGROUND"] = False
