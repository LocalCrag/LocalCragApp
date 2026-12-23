from marshmallow import validate
from webargs import fields

# The token travels in the body, not the URL path, so it stays out of access logs.
activation_details_args = {
    "activationHash": fields.Str(required=True, validate=validate.Length(max=120)),
}

activate_account_args = {
    "activationHash": fields.Str(required=True, validate=validate.Length(max=120)),
    "email": fields.Str(required=True, validate=validate.Length(max=120)),
    "password": fields.Str(required=False, allow_none=True, validate=validate.Length(max=120)),
    "credential": fields.Dict(required=False, allow_none=True),
}
