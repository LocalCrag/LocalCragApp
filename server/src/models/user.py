import secrets
from base64 import b64decode, b64encode
from datetime import datetime
from hashlib import pbkdf2_hmac
from typing import Optional, Self

import pytz
from sqlalchemy.dialects.postgresql import UUID

from extensions import db
from models.base_entity import BaseEntity
from models.enums.searchable_item_type_enum import SearchableItemTypeEnum
from models.mixins.has_slug import HasSlug
from models.mixins.is_searchable import IsSearchable
from util.token_hash import hash_token


class User(HasSlug, IsSearchable, BaseEntity):
    """
    Model of a user.
    """

    __tablename__ = "users"
    slug_target_columns = "firstname, lastname"
    search_name_target_columns = ["firstname", "lastname"]
    searchable_type = SearchableItemTypeEnum.USER

    password = db.Column(db.String(120), nullable=True)
    # Encrypted with TOTP_ENCRYPTION_KEY, see util/totp_secret_box.py.
    totp_secret = db.Column(db.String(255), nullable=True)
    totp_pending_secret = db.Column(db.String(255), nullable=True)
    totp_last_counter = db.Column(db.Integer, nullable=True)
    email_two_factor_enabled = db.Column(db.Boolean, nullable=False, default=False, server_default="false")
    email_two_factor_setup_hash = db.Column(db.String(120), nullable=True)
    email_two_factor_setup_expires = db.Column(db.DateTime(timezone=True), nullable=True)
    # Emailed code that confirms a sensitive account change, see util.two_factor.require_second_factor.
    step_up_email_code_hash = db.Column(db.String(120), nullable=True)
    step_up_email_code_expires = db.Column(db.DateTime(timezone=True), nullable=True)
    email = db.Column(db.String(120), nullable=False, unique=True)
    new_email = db.Column(db.String(120), nullable=True, unique=True)
    # Mailed to the new address. Confirms the change.
    new_email_hash = db.Column(db.String(120), nullable=True, default=None)
    # Mailed to the current address. Only cancels the change.
    new_email_cancel_hash = db.Column(db.String(120), nullable=True, default=None)
    new_email_hash_created = db.Column(db.DateTime(timezone=True), default=None, nullable=True)
    firstname = db.Column(db.String(120), nullable=True)
    lastname = db.Column(db.String(120), nullable=True)
    activated = db.Column(db.Boolean, default=False)
    activated_at = db.Column(db.DateTime(), nullable=True)
    activation_hash = db.Column(db.String(120), nullable=True, default=None)
    activation_hash_created = db.Column(db.DateTime(timezone=True), default=None, nullable=True)
    last_login_at = db.Column(db.DateTime(), nullable=True)
    last_seen_at = db.Column(db.DateTime(), nullable=True)
    # Empty for accounts that existed before this was recorded. The UI then shows activated_at.
    password_changed_at = db.Column(db.DateTime(), nullable=True)
    reset_password_hash = db.Column(db.String(120), nullable=True, default=None)
    reset_password_hash_created = db.Column(db.DateTime(timezone=True), default=None, nullable=True)
    avatar_id = db.Column(UUID(), db.ForeignKey("files.id", name="fk_user_avatar_id"), nullable=True)
    avatar = db.relationship("File", foreign_keys=avatar_id)
    superadmin = db.Column(db.Boolean, nullable=False, default=False, server_default="0")
    admin = db.Column(db.Boolean, nullable=False, default=False, server_default="0")
    moderator = db.Column(db.Boolean, nullable=False, default=False, server_default="0")
    member = db.Column(db.Boolean, nullable=False, default=False, server_default="0")
    ascents = db.relationship("Ascent", cascade="all,delete", lazy="select", overlaps="created_by")
    rankings = db.relationship("Ranking", cascade="all,delete", lazy="select")
    account_settings = db.relationship("AccountSettings", uselist=False, back_populates="user", cascade="all,delete")
    passkeys = db.relationship("PasskeyCredential", back_populates="user", cascade="all,delete")
    webauthn_challenges = db.relationship("WebAuthnChallenge", back_populates="user", cascade="all,delete")
    two_factor_challenges = db.relationship("TwoFactorChallenge", back_populates="user", cascade="all,delete")

    def mark_password_changed(self) -> None:
        """Records this password change. Older accounts stay empty until one happens."""
        self.password_changed_at = datetime.now(pytz.utc)

    @staticmethod
    def generate_hash(password):
        # recommended iteration count by OWASP cheat sheet
        # https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#pbkdf2
        iterations = 600_000
        salt = secrets.token_bytes(16)
        hash_value = pbkdf2_hmac("sha256", password.encode(), salt, iterations)

        salt_encoded = b64encode(salt, altchars=b"./").decode().rstrip("=")
        hash_encoded = b64encode(hash_value, altchars=b"./").decode().rstrip("=")

        return f"$pbkdf2-sha256${iterations}${salt_encoded}${hash_encoded}"

    @staticmethod
    def verify_hash(password, password_hash):
        if not password_hash.startswith("$pbkdf2-sha256$") or password_hash.count("$") != 4:
            raise ValueError("Invalid password hash")

        details = password_hash[15:].split("$")  # Remove known prefix
        iterations = int(details[0])

        # base64 padding is required
        # this workaround is probably CPython specific, but simplifies the code
        salt = b64decode(details[1] + "===", altchars=b"./")
        known_hash = b64decode(details[2] + "===", altchars=b"./")

        new_hash = pbkdf2_hmac("sha256", password.encode(), salt, iterations)

        return secrets.compare_digest(new_hash, known_hash)

    @classmethod
    def find_by_reset_password_hash(cls, password_hash) -> Optional[Self]:
        return cls.query.filter_by(reset_password_hash=hash_token(password_hash)).first()

    @classmethod
    def find_by_activation_hash(cls, activation_hash) -> Optional[Self]:
        return cls.query.filter_by(activation_hash=hash_token(activation_hash)).first()

    @classmethod
    def find_by_new_email_hash(cls, new_email_hash) -> Optional[Self]:
        return cls.query.filter_by(new_email_hash=hash_token(new_email_hash)).first()

    @classmethod
    def find_by_new_email_cancel_hash(cls, new_email_cancel_hash) -> Optional[Self]:
        return cls.query.filter_by(new_email_cancel_hash=hash_token(new_email_cancel_hash)).first()

    @classmethod
    def find_by_email(cls, email) -> Optional[Self]:
        user = cls.query.filter_by(email=email).first()
        return user

    @classmethod
    def get_admins(cls) -> list[Self]:
        return cls.query.filter_by(admin=True)

    @classmethod
    def get_user_count(cls):
        """Every user account, including accounts that have not signed in yet."""
        return cls.query.count()
