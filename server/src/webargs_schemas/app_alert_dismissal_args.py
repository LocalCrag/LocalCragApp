from webargs_schemas.uuid_string import UUIDString

mark_app_alert_dismissed_args = {
    "alertId": UUIDString(required=True),
}
