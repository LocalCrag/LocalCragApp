from marshmallow import validate
from webargs import fields


def step_up_fields():
    """Fresh field instances. A webargs field can only belong to one schema."""
    return {
        "password": fields.Str(required=False, allow_none=True, validate=validate.Length(max=120)),
        "stepUpCredential": fields.Dict(required=False, allow_none=True),
        # Authenticator or emailed code. Required when the account has a second factor.
        "secondFactorCode": fields.Str(required=False, allow_none=True, validate=validate.Length(max=12)),
    }


step_up_args = step_up_fields()

passkey_registration_args = {
    "credential": fields.Dict(required=True),
    "name": fields.Str(required=False, allow_none=True, validate=validate.Length(max=120)),
    **step_up_fields(),
}

passkey_authentication_args = {
    "credential": fields.Dict(required=True),
}

passkey_rename_args = {
    "name": fields.Str(required=True, validate=validate.Length(min=1, max=120)),
}
