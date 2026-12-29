"""Mail transport in util/email.py: SMTP types, failures, the .invalid guard and console output."""

import html
import logging
import smtplib
import ssl
from contextlib import contextmanager
from email.mime.base import MIMEBase
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from unittest.mock import MagicMock, patch

import pytest

import util.email as email_util
from app import app
from extensions import db
from i18n.notification_digest_mail import notification_digest_mail
from models.enums.notification_digest_frequency_enum import (
    NotificationDigestFrequencyEnum,
)
from models.enums.notification_type_enum import NotificationTypeEnum
from models.user import User
from util.email import (
    SMTP_TIMEOUT_SECONDS,
    _is_reserved_invalid_recipient,
    _mail_executor,
    _single_line,
    log_decoded_email_parts,
    notify_credential_change,
    send_credential_change_notice,
    send_generic_mail,
    send_notification_digest_email,
    send_registration_attempt_email,
)
from util.notifications import create_notification_for_user

CONFIG_KEYS = ("PRINT_MAILS_TO_CONSOLE", "SMTP_TYPE", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD")


@pytest.fixture
def smtp_config():
    """Set the mail settings for one test and restore them afterwards."""
    previous = {key: app.config.get(key) for key in CONFIG_KEYS}

    def apply(smtp_type, **overrides):
        app.config.update(
            PRINT_MAILS_TO_CONSOLE=False,
            SMTP_TYPE=smtp_type,
            SMTP_HOST="smtp.example.com",
            SMTP_PORT=2525,
            SMTP_USER="mailer",
            SMTP_PASSWORD="mail-password",
        )
        app.config.update(overrides)

    yield apply
    app.config.update(previous)


@pytest.fixture
def plain_smtp():
    with patch("util.email.smtplib.SMTP") as smtp:
        yield smtp


@pytest.fixture
def app_log(caplog):
    # app.logger does not propagate; attach caplog's handler directly.
    app.logger.addHandler(caplog.handler)
    caplog.set_level(logging.INFO, logger=app.logger.name)
    yield caplog
    app.logger.removeHandler(caplog.handler)


def _mail(to="person@example.com"):
    mail = MIMEMultipart()
    mail["From"] = "noreply@example.com"
    if to is not None:
        mail["To"] = to
    mail["Subject"] = "hello"
    mail.attach(MIMEText("<p>Hi</p>", "html"))
    return mail


@contextmanager
def _context():
    with app.app_context():
        yield


# SMTP types


@pytest.mark.parametrize("smtp_type", ["plain", "PLAIN", "Plain"])
def test_plain_smtp_logs_in_and_sends_without_tls(smtp_config, plain_smtp, smtp_mock, smtp_type):
    smtp_config(smtp_type)
    mail = _mail()

    with _context():
        assert send_generic_mail(mail) is None

    plain_smtp.assert_called_once_with("smtp.example.com", 2525, timeout=SMTP_TIMEOUT_SECONDS)
    server = plain_smtp.return_value.__enter__.return_value
    server.login.assert_called_once_with("mailer", "mail-password")
    server.starttls.assert_not_called()
    sender, recipient, body = server.sendmail.call_args.args
    assert (sender, recipient) == ("noreply@example.com", "person@example.com")
    assert "Subject: hello" in body
    server.quit.assert_called_once_with()
    smtp_mock.assert_not_called()


def test_starttls_upgrades_the_connection_before_login(smtp_config, plain_smtp, smtp_mock):
    smtp_config("starttls")

    with _context():
        send_generic_mail(_mail())

    plain_smtp.assert_called_once_with("smtp.example.com", 2525, timeout=SMTP_TIMEOUT_SECONDS)
    server = plain_smtp.return_value.__enter__.return_value
    names = [call[0] for call in server.method_calls]
    assert names == ["ehlo", "starttls", "ehlo", "login", "sendmail"]
    context = server.starttls.call_args.kwargs["context"]
    assert isinstance(context, ssl.SSLContext)
    assert context.verify_mode == ssl.CERT_REQUIRED
    smtp_mock.assert_not_called()


@pytest.mark.parametrize("smtp_type", ["", "smtp-ssl", "tls", "none"])
def test_unknown_smtp_type_disables_sending_with_a_warning(smtp_config, plain_smtp, smtp_mock, app_log, smtp_type):
    smtp_config(smtp_type)

    with _context():
        assert send_generic_mail(_mail()) is None

    plain_smtp.assert_not_called()
    smtp_mock.assert_not_called()
    assert f"Invalid SMTP_TYPE set ({smtp_type!r}), defaulting to 'disabled'" in app_log.text


def test_missing_smtp_type_disables_sending(smtp_config, plain_smtp, smtp_mock):
    smtp_config("smtps")
    del app.config["SMTP_TYPE"]

    with _context():
        assert send_generic_mail(_mail()) is None

    plain_smtp.assert_not_called()
    smtp_mock.assert_not_called()


def test_disabled_smtp_sends_nothing_and_does_not_warn(smtp_config, plain_smtp, smtp_mock, app_log):
    smtp_config("disabled")

    with _context():
        assert send_generic_mail(_mail()) is None

    plain_smtp.assert_not_called()
    smtp_mock.assert_not_called()
    assert "Invalid SMTP_TYPE" not in app_log.text


# Failures


@pytest.mark.parametrize("smtp_type", ["plain", "smtps", "starttls"])
@pytest.mark.parametrize(
    "error",
    [
        smtplib.SMTPAuthenticationError(535, b"bad credentials"),
        smtplib.SMTPServerDisconnected("gone"),
        OSError("network unreachable"),
    ],
    ids=["auth", "disconnected", "oserror"],
)
def test_smtp_errors_are_logged_not_raised(smtp_config, plain_smtp, smtp_mock, app_log, smtp_type, error):
    smtp_config(smtp_type)
    for mock in (plain_smtp, smtp_mock):
        server = mock.return_value.__enter__.return_value
        server.login.side_effect = error

    with _context():
        send_generic_mail(_mail())

    assert "Failed to send mail to person@example.com" in app_log.text
    assert "Unexpected error" not in app_log.text


def test_unexpected_errors_are_logged_not_raised(smtp_config, smtp_mock, app_log):
    smtp_config("smtps")
    smtp_mock.return_value.__enter__.return_value.sendmail.side_effect = ValueError("broken message")

    with _context():
        send_generic_mail(_mail())

    assert "Unexpected error while sending mail to person@example.com" in app_log.text


def test_background_delivery_failure_does_not_surface(smtp_config, smtp_mock, app_log):
    smtp_config("smtps")
    smtp_mock.side_effect = ConnectionRefusedError("refused")
    app.config["MAIL_SEND_IN_BACKGROUND"] = True
    try:
        with _context():
            pending = send_generic_mail(_mail())
        assert pending is not None
        assert pending.result(timeout=5) is None
    finally:
        app.config["MAIL_SEND_IN_BACKGROUND"] = False

    assert "Failed to send mail to person@example.com" in app_log.text


def test_mail_executor_is_reused_per_process_and_replaced_after_fork():
    first = _mail_executor()
    assert _mail_executor() is first

    with patch("util.email.os.getpid", return_value=email_util._executor_pid + 1):
        forked = _mail_executor()

    assert forked is not first
    forked.shutdown(wait=False)
    email_util._executor = None
    email_util._executor_pid = None


# Reserved .invalid recipients


@pytest.mark.parametrize(
    "header,reserved",
    [
        (None, False),
        ("", False),
        ("seed@localcrag.invalid", True),
        ("Seed <SEED@LOCALCRAG.INVALID>", True),
        ("a@one.invalid, B <b@two.invalid>", True),
        ("a@one.invalid, person@example.com", False),
        ("member@localcrag.invalid.org", False),
        ("<>", False),
        ('"x" <> seed.invalid', True),
    ],
)
def test_reserved_invalid_recipient_detection(header, reserved):
    assert _is_reserved_invalid_recipient(header) is reserved


@pytest.mark.parametrize(
    "to,sent",
    [
        ("a@one.invalid, B <b@two.invalid>", False),
        ("a@one.invalid, person@example.com", True),
    ],
)
def test_mail_is_skipped_only_when_every_recipient_is_reserved(smtp_config, smtp_mock, app_log, to, sent):
    smtp_config("smtps")

    with _context():
        send_generic_mail(_mail(to))

    assert smtp_mock.called is sent
    assert ("Skipping mail to reserved address" in app_log.text) is not sent


# Console output


def test_console_mode_logs_the_mail_instead_of_sending(smtp_config, plain_smtp, smtp_mock, app_log):
    smtp_config("smtps", PRINT_MAILS_TO_CONSOLE=True)

    with _context():
        assert send_generic_mail(_mail()) is None

    smtp_mock.assert_not_called()
    plain_smtp.assert_not_called()
    assert "--- Mail (with markup) ---" in app_log.text
    assert "<p>Hi</p>" in app_log.text


def test_console_log_handles_single_part_attachments_and_bad_parts(app_log):
    single = MIMEText("<p>Code <b>123456</b></p>", "html", "utf-8")
    empty = MIMEBase("text", "plain")
    mixed = MIMEMultipart("mixed")
    mixed.attach(MIMEText("hello", "plain", "utf-8"))
    attachment = MIMEText("data", "plain", "utf-8")
    attachment.add_header("Content-Disposition", "attachment", filename="topo.txt")
    mixed.attach(attachment)
    bad = MIMEText("x", "plain", "utf-8")
    bad.set_payload(b"\xff\xfe")
    del bad["Content-Transfer-Encoding"]
    bad.set_param("charset", "ascii")
    mixed.attach(bad)

    with _context():
        log_decoded_email_parts(single)
        log_decoded_email_parts(empty)
        log_decoded_email_parts(mixed)

    text = app_log.text
    assert "<p>Code <b>123456</b></p>" in text
    plain_section = text.split("--- Mail (plain text) ---", 1)[1]
    assert "Code **123456**" in plain_section
    assert "Body:\n(empty)" in text
    assert "Attachment: topo.txt" in text
    assert "Could not decode part" in text


# Mail builders


def test_unknown_credential_change_is_refused(client):
    member = User.find_by_email("member@localcrag.invalid.org")

    with pytest.raises(ValueError, match="Unknown credential change: password_stolen"):
        send_credential_change_notice(member, "password_stolen")


def test_credential_change_notice_failure_is_logged_not_raised(client, app_log):
    member = User.find_by_email("member@localcrag.invalid.org")

    with patch("util.email.send_credential_change_notice", side_effect=RuntimeError("mail broke")):
        notify_credential_change(member, "password_changed")

    assert f"Failed to send a credential change notice to user {member.id}" in app_log.text


def test_empty_digest_sends_no_mail(client):
    member = User.find_by_email("member@localcrag.invalid.org")

    with patch("util.email.send_generic_mail") as send:
        send_notification_digest_email(member, [])

    send.assert_not_called()


def test_registration_attempt_mail_needs_account_settings(client):
    user = MagicMock(spec=User)
    user.account_settings = None

    with patch("util.email.send_generic_mail") as send:
        send_registration_attempt_email(user)

    send.assert_not_called()


def _digest_mail_html(receiver, notifications):
    with patch("util.email.send_generic_mail") as send:
        send_notification_digest_email(receiver, notifications)
    [mail] = [call.args[0] for call in send.call_args_list]
    html_part = mail.get_payload()[0]
    return html_part.get_payload(decode=True).decode(html_part.get_content_charset() or "utf-8")


@pytest.mark.parametrize(
    "frequency,intro_key",
    [(NotificationDigestFrequencyEnum.DAILY, "intro"), (NotificationDigestFrequencyEnum.WEEKLY, "intro_weekly")],
)
def test_digest_intro_follows_the_digest_frequency(client, frequency, intro_key):
    member = User.find_by_email("member@localcrag.invalid.org")
    member.account_settings.notification_digest_frequency = frequency
    db.session.commit()
    note = create_notification_for_user(member.id, NotificationTypeEnum.SUGGESTION_SUBMITTED)

    body = _digest_mail_html(member, [note])

    language = member.account_settings.language
    assert html.escape(notification_digest_mail[language][intro_key]) in body


@pytest.mark.parametrize(
    "value,expected",
    [(None, None), (5, 5), ("My\nCrag\tGuide", "My Crag Guide"), ("  spaced   out ", "spaced out")],
)
def test_single_line_keeps_header_values_on_one_line(value, expected):
    assert _single_line(value) == expected
