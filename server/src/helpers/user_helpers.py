from datetime import datetime, timedelta

import pytz
from sqlalchemy import and_, or_

from extensions import db
from models.account_settings import AccountSettings
from models.instance_settings import InstanceSettings
from models.passkey_credential import PasskeyCredential
from models.session import Session
from models.two_factor_challenge import TwoFactorChallenge
from models.user import User
from models.webauthn_challenge import WebAuthnChallenge
from util.email import send_create_user_email
from util.password_util import generate_password
from util.token_hash import issue_link_token


def _signup_can_replace(user: User) -> bool:
    """An account nobody activated can be taken over by a new signup.

    The superadmin from the bootstrap stays even before activation. Other roles cannot
    be given before activation, so they never block a signup.
    """
    return not (user.activated or user.superadmin)


# Activation links last a day. Accounts still unactivated a week after their last
# activation mail are deleted, so addresses nobody confirmed are not kept.
UNACTIVATED_ACCOUNT_RETENTION = timedelta(days=7)


def purge_unactivated_accounts(now: datetime | None = None) -> int:
    """
    Deletes accounts that were never activated and whose last activation mail is
    older than UNACTIVATED_ACCOUNT_RETENTION. The superadmin from the bootstrap stays.
    Returns the number of deleted accounts.
    """
    cutoff = (now or datetime.now(pytz.utc)) - UNACTIVATED_ACCOUNT_RETENTION
    stale = User.query.filter(
        User.activated.isnot(True),
        User.superadmin.is_(False),
        or_(
            User.activation_hash_created < cutoff,
            and_(User.activation_hash_created.is_(None), User.time_created < cutoff.replace(tzinfo=None)),
        ),
    ).all()
    for user in stale:
        db.session.delete(user)
    db.session.commit()
    return len(stale)


def account_blocking_signup(email: str, replace: bool = True) -> User | None:
    """
    Returns the account that keeps a new signup from using this address, or None.

    Anyone can sign up with an address they do not own, and that account can never be
    activated by the real owner. A new signup therefore replaces an unactivated account.
    With ``replace`` the old account is deleted (not committed), otherwise it is only ignored.
    """
    existing = User.find_by_email(email.lower())
    if existing is None:
        return None
    if not _signup_can_replace(existing):
        return existing
    if replace:
        db.session.delete(existing)
        db.session.flush()
    return None


def drop_pre_activation_sign_ins(user: User) -> None:
    """
    Removes every way into an unactivated account except its password. The caller commits.

    Anyone can sign up with an address they do not own and register their own passkey.
    Activating with the password the real owner got by mail must not keep that passkey,
    or any second factor or session set up before activation, alive.
    """
    PasskeyCredential.query.filter_by(user_id=user.id).delete(synchronize_session=False)
    WebAuthnChallenge.query.filter_by(user_id=user.id).delete(synchronize_session=False)
    TwoFactorChallenge.query.filter_by(user_id=user.id).delete(synchronize_session=False)
    Session.revoke_all_for_user(user.id)
    user.totp_secret = None
    user.totp_pending_secret = None
    user.totp_last_counter = None
    user.email_two_factor_enabled = False
    user.email_two_factor_setup_hash = None
    user.email_two_factor_setup_expires = None
    db.session.add(user)


def create_user(user_data, created_by=None) -> User:
    """
    Creates a new user.

    A password in user_data is one the person chose. It is stored and left out of the
    activation mail. Without one, a generated password is stored and included in the mail
    (superadmin bootstrap).
    """
    chosen_password = user_data.get("password")
    password = chosen_password or generate_password()

    new_user = User()
    new_user.firstname = user_data["firstname"]
    new_user.lastname = user_data["lastname"]
    new_user.email = user_data["email"].lower()
    new_user.password = User.generate_hash(password)
    token, new_user.activation_hash, new_user.activation_hash_created = issue_link_token("activation", new_user.email)
    if created_by:
        new_user.created_by_id = created_by.id

    db.session.add(new_user)
    db.session.flush()  # ensure ID available
    account_settings = AccountSettings()
    account_settings.user_id = new_user.id
    account_settings.language = InstanceSettings.return_it().language
    db.session.add(account_settings)
    db.session.commit()

    send_create_user_email(None if chosen_password else password, new_user, token)

    return new_user
