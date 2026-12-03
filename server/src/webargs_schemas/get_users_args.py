from webargs import fields, validate

USER_LIST_ROLES = ("superadmin", "admin", "moderator", "member", "user")
USER_LIST_SORTS = ("name", "role", "lastLogin", "ascents", "comments", "gallery", "reactions")

get_users_args = {
    "page": fields.Int(load_default=1, validate=validate.Range(min=1)),
    "perPage": fields.Int(load_default=20, validate=validate.Range(min=1, max=100)),
    "q": fields.Str(load_default=""),
    "role": fields.Str(load_default="", validate=validate.OneOf(("", *USER_LIST_ROLES))),
    "sort": fields.Str(load_default="name", validate=validate.OneOf(USER_LIST_SORTS)),
    "order": fields.Str(load_default="asc", validate=validate.OneOf(("asc", "desc"))),
}
