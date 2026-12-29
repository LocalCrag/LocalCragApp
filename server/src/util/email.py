import os
import smtplib
import ssl
from concurrent.futures import Future, ThreadPoolExecutor
from email.message import Message
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import getaddresses

import html2text
from flask import current_app, render_template

from i18n.change_email_address_mail import change_email_address_mail
from i18n.create_user_mail import create_user_mail
from i18n.credential_change_notice_mail import credential_change_notice_mail
from i18n.email_change_notice_mail import email_change_notice_mail
from i18n.mail_common import merge_mail_translations
from i18n.notification_digest_mail import notification_digest_mail
from i18n.registration_attempt_mail import registration_attempt_mail
from i18n.reset_password_mail import reset_password_mail
from i18n.two_factor_mail import two_factor_mail
from i18n.user_registered_mail import user_registered_mail
from models.enums.notification_digest_frequency_enum import (
    NotificationDigestFrequencyEnum,
)
from models.instance_settings import InstanceSettings
from models.notification import Notification
from models.user import User
from util.email_helpers import NOTIFICATION_MAIL_SETTINGS_PATH
from util.email_helpers import frontend_url as _frontend_url
from util.notification_digest_builder import build_digest_items
from util.validators import has_control_characters


def build_i18n_keyword_arg_dict(locale, i18n_source_dict):
    """
    Builds a dictionary of i18n keys for email template rendering.
    :param locale: Locale to use in the mail.
    :param i18n_source_dict: Source dictionary that contains the translations.
    :return: Dictionary that has keys in the format of 'i18n_<key>' and translated string as values.
    """
    i18n_keyword_arg_dict = {}
    for key, value in merge_mail_translations(locale, i18n_source_dict[locale]).items():
        i18n_keyword_arg_dict["i18n_{}".format(key)] = value
    return i18n_keyword_arg_dict


def _single_line(value):
    """Settings saved before control characters were rejected must not break the subject header."""
    if not isinstance(value, str):
        return value
    return " ".join("".join(" " if has_control_characters(char) else char for char in value).split())


def _instance_branding():
    settings = InstanceSettings.return_it()
    return {
        "instance_name": _single_line(settings.instance_name),
        "copyright_owner": _single_line(settings.copyright_owner),
        "mail_greeting": _single_line(settings.mail_greeting),
    }


def _apply_instance_branding(i18n_keyword_arg_dict):
    branding = _instance_branding()
    for key, value in list(i18n_keyword_arg_dict.items()):
        if isinstance(value, str) and ("{instance_name}" in value or "{copyright_owner}" in value):
            i18n_keyword_arg_dict[key] = value.format(**branding)
    i18n_keyword_arg_dict["i18n_thanks"] = branding["mail_greeting"]
    i18n_keyword_arg_dict.update(branding)
    return i18n_keyword_arg_dict


def _is_reserved_invalid_recipient(header_value) -> bool:
    """True when every address uses the reserved ``.invalid`` TLD.

    Those addresses are seed and test accounts. Skipping them keeps a deployed
    instance from handing them to SMTP while real recipients, including the
    superadmin, are still delivered.
    """
    if not header_value:
        return False
    addresses = [address.strip().lower() for _, address in getaddresses([header_value]) if address and address.strip()]
    if not addresses:
        return header_value.strip().lower().endswith(".invalid")
    return all(address.endswith(".invalid") for address in addresses)


def send_generic_mail(msg) -> Future | None:
    """
    Sends the passed mail, by default on a background thread.
    :param msg: Mail to send.
    :return: The pending delivery when sent in the background, else None.
    """

    if _is_reserved_invalid_recipient(msg["To"]):
        current_app.logger.info("Skipping mail to reserved address %s", msg["To"])
        return None

    if current_app.config["PRINT_MAILS_TO_CONSOLE"]:
        log_decoded_email_parts(msg)
        return None

    smtp_type = current_app.config.get("SMTP_TYPE", "").lower()
    if smtp_type not in ["smtps", "starttls", "plain", "disabled"]:
        current_app.logger.warning("Invalid SMTP_TYPE set (%r), defaulting to 'disabled'", smtp_type)
        smtp_type = "disabled"
    if smtp_type == "disabled":
        return None

    smtp = {
        "type": smtp_type,
        "host": current_app.config.get("SMTP_HOST"),
        "port": current_app.config.get("SMTP_PORT"),
        "user": current_app.config.get("SMTP_USER"),
        "password": current_app.config.get("SMTP_PASSWORD"),
    }
    envelope = (msg["From"], msg["To"], msg.as_string())
    logger = current_app.logger
    if current_app.config.get("MAIL_SEND_IN_BACKGROUND", True):
        # The request neither waits for the mail server nor fails with it, so a slow or
        # broken server holds no worker, and the response does not reveal whether a mail
        # was sent (for example to a registered address on "forgot password").
        return _mail_executor().submit(_deliver, smtp, envelope, logger)
    _deliver(smtp, envelope, logger)
    return None


# Seconds to wait for the mail server to connect or answer before giving up.
SMTP_TIMEOUT_SECONDS = 10

_executor: ThreadPoolExecutor | None = None
_executor_pid: int | None = None


def _mail_executor() -> ThreadPoolExecutor:
    """One small pool per process. Gunicorn forks workers, and threads do not survive a fork."""
    global _executor, _executor_pid
    if _executor is None or _executor_pid != os.getpid():
        _executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="mail")
        _executor_pid = os.getpid()
    return _executor


def _deliver(smtp: dict, envelope: tuple[str, str, str], logger) -> None:
    """Hands one mail to the SMTP server. Logs failures instead of raising them."""
    sender, recipient, body = envelope
    try:
        if smtp["type"] == "starttls":  # pragma: no cover
            context = ssl.create_default_context()
            with smtplib.SMTP(smtp["host"], smtp["port"], timeout=SMTP_TIMEOUT_SECONDS) as server:
                server.ehlo()
                server.starttls(context=context)
                server.ehlo()
                server.login(smtp["user"], smtp["password"])
                server.sendmail(sender, recipient, body)
        elif smtp["type"] == "smtps":
            # Without an explicit context, SMTP_SSL accepts any certificate for any host name.
            context = ssl.create_default_context()
            with smtplib.SMTP_SSL(smtp["host"], smtp["port"], context=context, timeout=SMTP_TIMEOUT_SECONDS) as server:
                server.login(smtp["user"], smtp["password"])
                server.sendmail(sender, recipient, body)
                server.quit()
        elif smtp["type"] == "plain":
            with smtplib.SMTP(smtp["host"], smtp["port"], timeout=SMTP_TIMEOUT_SECONDS) as server:
                server.login(smtp["user"], smtp["password"])
                server.sendmail(sender, recipient, body)
                server.quit()
    except (smtplib.SMTPException, OSError):
        # OSError covers refused connections, DNS failures and timeouts.
        logger.exception("Failed to send mail to %s", recipient)
    except Exception:
        # In the background nothing else would ever see this.
        logger.exception("Unexpected error while sending mail to %s", recipient)


def prepare_message(user: User, i18n_dict_source):
    """
    Prepares the default message.
    :param user: Mail recipient; language is taken from this user's account settings.
    :param i18n_dict_source: Translation source dict.
    :return: Tuple of message object and translation dict.
    """
    i18n_keyword_arg_dict = build_i18n_keyword_arg_dict(user.account_settings.language, i18n_dict_source)
    _apply_instance_branding(i18n_keyword_arg_dict)
    msg = MIMEMultipart("alternative")
    msg["Subject"] = i18n_keyword_arg_dict["i18n_subject"]
    msg["From"] = current_app.config["SYSTEM_EMAIL"]
    return msg, i18n_keyword_arg_dict


def send_registration_attempt_email(user: User):
    """
    Tells an existing account that someone tried to register with their address.
    The public registration response stays the same either way.
    """
    if user.account_settings is None:
        return
    msg, i18n_keyword_arg_dict = prepare_message(user, registration_attempt_mail)
    msg["To"] = user.email
    action_link = _frontend_url("forgot-password")
    template = render_template(
        "registration-attempt-mail.html",
        name="{} {}".format(user.firstname, user.lastname),
        action_link=action_link,
        frontend_host=current_app.config["FRONTEND_HOST"],
        **i18n_keyword_arg_dict,
    )
    msg.attach(MIMEText(template, "html"))
    send_generic_mail(msg)


def send_forgot_password_email(user: User, token: str):
    """
    Sends a reset password mail to the user.
    :param user: User to send the reset mail to.
    :param token: The reset token. Only its hash is stored.
    """
    msg, i18n_keyword_arg_dict = prepare_message(user, reset_password_mail)
    msg["To"] = user.email
    # The fragment is not sent to the server and is removed from the address bar on arrival,
    # so the reset id does not sit in access logs or browser history.
    action_link = _frontend_url(f"reset-password#{token}")
    template = render_template(
        "reset-password-mail.html",
        name="{} {}".format(user.firstname, user.lastname),
        action_link=action_link,
        frontend_host=current_app.config["FRONTEND_HOST"],
        **i18n_keyword_arg_dict,
    )
    msg.attach(MIMEText(template, "html"))

    send_generic_mail(msg)


def send_two_factor_email(user: User, code: str):
    """
    Sends a one-time code for password two-factor authentication or for turning email codes on.
    """
    msg, i18n_keyword_arg_dict = prepare_message(user, two_factor_mail)
    msg["To"] = user.email
    template = render_template(
        "two-factor-mail.html",
        name="{} {}".format(user.firstname, user.lastname),
        code=code,
        frontend_host=current_app.config["FRONTEND_HOST"],
        **i18n_keyword_arg_dict,
    )
    msg.attach(MIMEText(template, "html"))
    send_generic_mail(msg)


def send_change_email_address_email(user: User, token: str):
    """
    Sends the confirmation link to the new address.
    The caller only invokes this when that address has no account yet.
    """
    msg, i18n_keyword_arg_dict = prepare_message(user, change_email_address_mail)
    msg["To"] = user.new_email
    action_link = _frontend_url(f"change-email#{token}")
    template = render_template(
        "change-email-address-mail.html",
        name="{} {}".format(user.firstname, user.lastname),
        action_link=action_link,
        frontend_host=current_app.config["FRONTEND_HOST"],
        **i18n_keyword_arg_dict,
    )
    msg.attach(MIMEText(template, "html"))

    send_generic_mail(msg)


def send_email_change_notice(user: User, token: str):
    """
    Tells the current inbox that a change was requested.
    The link cancels the change. It does not confirm it.
    """
    msg, i18n_keyword_arg_dict = prepare_message(user, email_change_notice_mail)
    msg["To"] = user.email
    action_link = _frontend_url(f"change-email/cancel#{token}")
    template = render_template(
        "email-change-notice-mail.html",
        name="{} {}".format(user.firstname, user.lastname),
        new_email=user.new_email,
        action_link=action_link,
        frontend_host=current_app.config["FRONTEND_HOST"],
        **i18n_keyword_arg_dict,
    )
    msg.attach(MIMEText(template, "html"))

    send_generic_mail(msg)


# Sign-in changes that send a notice. Each has a "change_<name>" text in credential_change_notice_mail.
CREDENTIAL_CHANGES = (
    "password_set",
    "password_changed",
    "password_removed",
    "password_reset",
    "passkey_added",
    "passkey_removed",
    "authenticator_enabled",
    "authenticator_replaced",
    "authenticator_disabled",
    "authenticator_cleared",
    "email_codes_enabled",
    "email_codes_disabled",
)


def send_credential_change_notice(user: User, change: str):
    """
    Tells the account's address that a way to sign in was added, changed or removed.
    The link leads to the forgot-password page in case the change was not the owner's.
    """
    if change not in CREDENTIAL_CHANGES:
        raise ValueError(f"Unknown credential change: {change}")
    msg, i18n_keyword_arg_dict = prepare_message(user, credential_change_notice_mail)
    msg["To"] = user.email
    action_link = _frontend_url("forgot-password")
    template = render_template(
        "credential-change-notice-mail.html",
        name="{} {}".format(user.firstname, user.lastname),
        change_text=i18n_keyword_arg_dict[f"i18n_change_{change}"],
        action_link=action_link,
        frontend_host=current_app.config["FRONTEND_HOST"],
        **i18n_keyword_arg_dict,
    )
    msg.attach(MIMEText(template, "html"))
    send_generic_mail(msg)


def notify_credential_change(user: User, change: str):
    """
    Sends the credential change notice once the change is committed.
    A failure is logged and not raised, so the change stands even when the mail cannot go out.
    """
    try:
        send_credential_change_notice(user, change)
    except Exception:
        current_app.logger.exception("Failed to send a credential change notice to user %s", user.id)


def send_create_user_email(password: str | None, created_user: User, token: str, *, passkey: bool = False):
    """
    Sends the activation mail. password is included only when the account was created
    with a generated password. A password the person chose is never written into the mail.
    passkey selects the copy for an account that signs in with a passkey instead.
    """
    msg, i18n_keyword_arg_dict = prepare_message(created_user, create_user_mail)
    msg["To"] = created_user.email
    # The fragment is not sent to the server and is removed from the address bar on arrival,
    # so the activation id does not sit in access logs or browser history.
    action_link = _frontend_url(f"activate-account#{token}")
    template = render_template(
        "create-user-mail.html",
        firstname=created_user.firstname,
        lastname=created_user.lastname,
        action_link=action_link,
        resend_link=_frontend_url("resend-activation"),
        password=password,
        passkey=passkey,
        email=created_user.email,
        frontend_host=current_app.config["FRONTEND_HOST"],
        **i18n_keyword_arg_dict,
    )
    msg.attach(MIMEText(template, "html"))

    send_generic_mail(msg)


def send_user_registered_email(registered_user: User, receiver: User, user_count: int):
    msg, i18n_keyword_arg_dict = prepare_message(receiver, user_registered_mail)
    msg["To"] = receiver.email
    action_link = _frontend_url(f"users/{registered_user.slug}")
    template = render_template(
        "user-registered-mail.html",
        firstname=registered_user.firstname,
        lastname=registered_user.lastname,
        action_link=action_link,
        admin=receiver.firstname,
        frontend_host=current_app.config["FRONTEND_HOST"],
        user_count=user_count,
        **i18n_keyword_arg_dict,
    )
    msg.attach(MIMEText(template, "html"))

    send_generic_mail(msg)


def send_notification_digest_email(receiver: User, notifications: list[Notification]):
    if not notifications:
        return

    msg, i18n_keyword_arg_dict = prepare_message(receiver, notification_digest_mail)
    msg["To"] = receiver.email
    if receiver.account_settings.notification_digest_frequency == NotificationDigestFrequencyEnum.WEEKLY:
        i18n_keyword_arg_dict["i18n_intro"] = i18n_keyword_arg_dict["i18n_intro_weekly"]
    language = receiver.account_settings.language
    digest_i18n = notification_digest_mail[language]
    digest_items = build_digest_items(notifications, digest_i18n, language)

    template = render_template(
        "notification-digest-mail.html",
        receiver_firstname=receiver.firstname,
        digest_items=digest_items,
        frontend_host=current_app.config["FRONTEND_HOST"],
        notifications_link=current_app.config["FRONTEND_HOST"],
        notification_settings_link=_frontend_url(NOTIFICATION_MAIL_SETTINGS_PATH),
        **i18n_keyword_arg_dict,
    )
    msg.attach(MIMEText(template, "html"))
    send_generic_mail(msg)


def _html_to_plain_text(html: str) -> str:
    """HTML email body to readable text for console (uses html2text)."""
    h = html2text.HTML2Text()
    h.body_width = 0  # keep long URLs on one line
    h.ignore_images = True
    h.single_line_break = True
    return h.handle(html).strip()


def _log_decoded_email_parts_once(email_message: Message, *, strip_html: bool) -> None:
    if email_message.is_multipart():
        for part in email_message.walk():
            content_disposition = part.get("Content-Disposition")
            if content_disposition is not None:
                # This is an attachment (may be multipart, e.g. forwarded message)
                current_app.logger.info("Attachment: %s", part.get_filename())
                continue
            content_type = part.get_content_type()
            if part.is_multipart():
                # Inner MIME containers have no single raw body; walk() yields leaves next.
                continue
            try:
                charset = part.get_content_charset() or "utf-8"
                raw = part.get_payload(decode=True)
                if raw is None:
                    continue
                body = raw.decode(charset)
                if strip_html and content_type == "text/html":
                    body = _html_to_plain_text(body)
                current_app.logger.info("Content Type: %s\nBody:\n%s\n", content_type, body)
            except Exception as e:
                current_app.logger.warning("Could not decode part: %s", e)
    else:
        charset = email_message.get_content_charset() or "utf-8"
        raw = email_message.get_payload(decode=True)
        if raw is None:
            current_app.logger.info("Body:\n(empty)\n")
            return
        body = raw.decode(charset)
        ct = email_message.get_content_type()
        if strip_html and ct == "text/html":
            body = _html_to_plain_text(body)
        current_app.logger.info("Body:\n%s\n", body)


def log_decoded_email_parts(email_message: Message):
    """
    Log all parts of an email message twice: first as decoded HTML (with markup), then the same
    bodies run through html2text so values like temporary passwords are easy to spot in the console.
    """
    current_app.logger.info("--- Mail (with markup) ---")
    _log_decoded_email_parts_once(email_message, strip_html=False)
    current_app.logger.info("--- Mail (plain text) ---")
    _log_decoded_email_parts_once(email_message, strip_html=True)
