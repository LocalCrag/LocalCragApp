from extensions import db


class RateLimitHit(db.Model):
    """One counted request inside a rate-limit window.

    Rows are shared by every Gunicorn worker. They are deleted once they fall
    outside the window, so the table stays small. client_key is an HMAC of the
    client address, not the address itself.
    """

    __tablename__ = "rate_limit_hits"
    __table_args__ = (
        db.Index("ix_rate_limit_hits_bucket_client_hit_at", "bucket", "client_key", "hit_at"),
        db.Index("ix_rate_limit_hits_hit_at", "hit_at"),
    )

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    bucket = db.Column(db.String(64), nullable=False)
    client_key = db.Column(db.String(64), nullable=False)
    hit_at = db.Column(db.DateTime(timezone=True), nullable=False)
