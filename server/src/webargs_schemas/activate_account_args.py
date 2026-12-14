from marshmallow import validate
from webargs import fields

activate_account_args = {
    "email": fields.Str(required=True, validate=validate.Length(max=120)),
    "password": fields.Str(required=False, allow_none=True, validate=validate.Length(max=120)),
    "credential": fields.Dict(required=False, allow_none=True),
}
