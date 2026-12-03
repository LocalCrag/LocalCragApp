import datetime

from util.app_dates import format_app_date, format_iso_date


def test_format_iso_date_follows_the_account_language():
    assert format_iso_date("2026-11-23", "de") == "23.11.2026"
    assert format_iso_date("2026-11-23", "de-gym") == "23.11.2026"
    assert format_iso_date("2026-11-23", "en") == "23/11/2026"
    assert format_iso_date("2026-11-23", "fr") == "23/11/2026"
    assert format_iso_date("2026-11-23", "it") == "23/11/2026"
    assert format_iso_date("2026-11-23", "nl") == "23-11-2026"
    assert format_iso_date("not-a-date", "de") == "not-a-date"
    assert format_app_date(datetime.date(2026, 11, 23), None) == "23/11/2026"
