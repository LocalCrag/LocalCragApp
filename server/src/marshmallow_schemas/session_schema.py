from marshmallow import fields

from extensions import ma


class SessionSchema(ma.Schema):
    """A logged-in browser or device in the account's session list.

    The id is the stored SHA-256 of the session cookie, not the cookie itself, so it cannot
    be used to sign in.
    """

    id = fields.String()
    browser = fields.String(allow_none=True)
    operatingSystem = fields.String(attribute="operating_system", allow_none=True)
    createdAt = fields.DateTime(attribute="created_at")
    lastUsedAt = fields.DateTime(attribute="last_used_at")
    current = fields.Boolean(attribute="is_current")


sessions_schema = SessionSchema(many=True)
