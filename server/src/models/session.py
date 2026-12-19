import secrets
from datetime import datetime, timedelta

import pytz
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import joinedload

from extensions import db
from util.token_hash import hash_token


class Session(db.Model):
    """
    Server-side browser session. The cookie holds an opaque token and the id is its SHA-256,
    so a database read does not yield working sessions.
    """

    # The raw cookie value. Set only on a session created in this request, never stored.
    cookie_value = None

    __tablename__ = "sessions"

    id = db.Column(db.String(64), primary_key=True)
    user_id = db.Column(UUID(), db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    csrf_token = db.Column(db.String(64), nullable=False)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False, index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=lambda: datetime.now(pytz.utc))

    user = db.relationship("User", foreign_keys=[user_id])

    @staticmethod
    def generate_id() -> str:
        return secrets.token_urlsafe(32)

    @staticmethod
    def generate_csrf_token() -> str:
        return secrets.token_urlsafe(32)

    @classmethod
    def create_for_user(cls, user, lifetime: timedelta) -> "Session":
        token = cls.generate_id()
        session = cls(
            id=hash_token(token),
            user_id=user.id,
            csrf_token=cls.generate_csrf_token(),
            expires_at=datetime.now(pytz.utc) + lifetime,
        )
        session.cookie_value = token
        db.session.add(session)
        db.session.flush()
        return session

    @classmethod
    def find_valid(cls, session_id: str | None) -> "Session | None":
        if not session_id:
            return None
        session = cls.query.options(joinedload(cls.user)).filter_by(id=hash_token(session_id)).first()
        if not session:
            return None
        if session.expires_at < datetime.now(pytz.utc):
            db.session.delete(session)
            db.session.flush()
            return None
        return session

    def delete(self):
        db.session.delete(self)
        db.session.flush()

    @classmethod
    def revoke_all_for_user(cls, user_id):
        cls.query.filter_by(user_id=user_id).delete(synchronize_session=False)

    @classmethod
    def revoke_others_for_user(cls, user_id, keep_session_id: str | None):
        """End every session except the browser that just changed the password."""
        query = cls.query.filter(cls.user_id == user_id)
        if keep_session_id is not None:
            query = query.filter(cls.id != keep_session_id)
        query.delete(synchronize_session=False)
