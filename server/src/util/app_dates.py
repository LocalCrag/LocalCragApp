import datetime

# Same numeric dates as the client date pipe (date-fns "P") for each app language.
_FORMATS = {
    "de": "%d.%m.%Y",
    "en": "%d/%m/%Y",
    "fr": "%d/%m/%Y",
    "it": "%d/%m/%Y",
    "nl": "%d-%m-%Y",
}


def format_app_date(value: datetime.date, language: str | None) -> str:
    code = (language or "en").replace("_", "-").split("-")[0]
    return value.strftime(_FORMATS.get(code, _FORMATS["en"]))


def format_iso_date(value: str, language: str | None) -> str:
    try:
        day = datetime.date.fromisoformat(value)
    except ValueError:
        return value
    return format_app_date(day, language)
