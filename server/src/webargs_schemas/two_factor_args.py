from marshmallow import validate
from webargs import fields

from webargs_schemas.passkey_args import step_up_fields

two_factor_code_args = {
    "code": fields.Str(required=True, validate=validate.Length(min=6, max=6)),
    "currentCode": fields.Str(required=False, allow_none=True, validate=validate.Length(max=12)),
    **step_up_fields(),
}

two_factor_setup_args = {
    "currentCode": fields.Str(required=False, allow_none=True, validate=validate.Length(max=12)),
    **step_up_fields(),
}

two_factor_login_args = {
    "challengeToken": fields.Str(required=True, validate=validate.Length(max=64)),
    "code": fields.Str(required=True, validate=validate.Length(min=6, max=12)),
}

two_factor_token_args = {
    "challengeToken": fields.Str(required=True, validate=validate.Length(max=64)),
}

two_factor_disable_args = step_up_fields()

two_factor_totp_disable_args = {
    "currentCode": fields.Str(required=False, allow_none=True, validate=validate.Length(max=12)),
    **step_up_fields(),
}
