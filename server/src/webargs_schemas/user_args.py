from marshmallow import validate
from webargs import fields

from models.enums.user_promotion_enum import UserPromotionEnum
from util.person_names import validate_person_name
from webargs_schemas.uuid_string import UUIDString

user_args = {
    "firstname": fields.String(required=True, validate=[validate.Length(max=120), validate_person_name]),
    "lastname": fields.String(required=True, validate=[validate.Length(max=120), validate_person_name]),
    "email": fields.String(required=True, validate=validate.Length(max=120)),
    "avatar": UUIDString(required=True, allow_none=True),
    # Present only when the email address is changing.
    "currentPassword": fields.String(required=False, load_default=None, allow_none=True),
    "passkey": fields.Dict(required=False, load_default=None, allow_none=True),
    "secondFactorCode": fields.String(
        required=False, load_default=None, allow_none=True, validate=validate.Length(max=12)
    ),
}

user_registration_args = {
    "firstname": fields.String(required=True, validate=[validate.Length(max=120), validate_person_name]),
    "lastname": fields.String(required=True, validate=[validate.Length(max=120), validate_person_name]),
    "email": fields.String(required=True, validate=validate.Length(max=120)),
    # Set on password signup. Passkey signup omits it.
    "password": fields.String(required=False, load_default=None, allow_none=True, validate=validate.Length(max=120)),
}


user_promotion_args = {
    "promotionTarget": fields.Enum(UserPromotionEnum, required=True, allow_none=False),
}
