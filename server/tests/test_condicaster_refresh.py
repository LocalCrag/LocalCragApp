"""CondiCaster refresh job, quota guards, HTTP error mapping and pure helpers.

Every test replaces the HTTP layer (`_request` or `urllib.request.urlopen`), so no request leaves the test run.
"""

import io
import json
import urllib.error
from datetime import date, datetime, timedelta

import pytest

from extensions import db
from models.area import Area
from models.condicaster_cache import CondicasterCache
from models.crag import Crag
from models.sector import Sector
from scheduler_jobs import condicaster as condicaster_job
from util import condicaster
from util.condicaster import (
    DAILY_QUOTA_RESERVE,
    FORECAST_DAYS,
    HOURLY_FORECAST_DAYS,
    CondicasterError,
    CondicasterRateLimited,
    _daily_quota_allows,
    _distance_km,
    _in_quiet_hours,
    _merged_days,
    _merged_hours,
    _public_json,
    _quota_allows,
    _request,
    _usage_numbers,
    refresh_all,
    refresh_one,
)

# 2026-01-15 12:00 UTC, outside quiet hours in UTC.
NOON = datetime(2026, 1, 15, 12, 0)
TODAY = NOON.date()


@pytest.fixture
def api_key(monkeypatch):
    # Patched rather than stored, because a rate-limited refresh rolls the session back.
    monkeypatch.setattr("util.condicaster._api_key", lambda: "test-key")


@pytest.fixture
def no_sleep(monkeypatch):
    slept = []
    monkeypatch.setattr("util.condicaster.time.sleep", lambda seconds: slept.append(seconds))
    return slept


@pytest.fixture
def frozen_noon(monkeypatch):
    monkeypatch.setattr("util.condicaster._utcnow", lambda: NOON)


def _clear_cache(crag_id):
    existing = db.session.get(CondicasterCache, crag_id)
    if existing is not None:
        db.session.delete(existing)
        db.session.commit()


def _day(path):
    return date.fromisoformat(path.split("date=")[1].split("&")[0])


class FakeApi:
    """Answers CondiCaster paths and records them.

    `remaining` is the daily allowance. Each conditions request spends one, like the real API.
    `fail` maps a predicate on the path to the exception to raise.
    """

    def __init__(self, remaining=1000, timezone_name="UTC", fail=None):
        self.remaining = remaining
        self.timezone_name = timezone_name
        self.fail = fail or []
        self.calls = []

    def __call__(self, path, api_key=None):
        self.calls.append(path)
        for predicate, error in self.fail:
            if predicate(path):
                raise error
        if path == "/api/v1/developer/usage":
            return {"remaining": self.remaining}
        assert self.remaining > 0, f"request past the exhausted quota: {path}"
        self.remaining -= 1
        day = _day(path).isoformat()
        if "resolution=hourly" in path:
            return {
                "timezone": self.timezone_name,
                "data": [{"local_date": day, "valid_at": f"{day}T10:00:00Z", "condiscore": 3.0}],
            }
        return {"timezone": self.timezone_name, "data": [{"local_date": day, "daytime_condiscore": 2.5}]}

    def paths(self, kind):
        return [path for path in self.calls if kind in path]


def _install(monkeypatch, api):
    monkeypatch.setattr("util.condicaster._request", api)
    return api


def test_refresh_all_without_api_key_sends_nothing(client, monkeypatch):
    monkeypatch.setattr("util.condicaster._api_key", lambda: "")
    api = _install(monkeypatch, FakeApi())
    refreshed = []
    monkeypatch.setattr("util.condicaster.refresh_one", refreshed.append)
    crag = Crag.find_by_slug("brione")
    crag.condicaster_crag_id = 5
    db.session.commit()

    refresh_all()
    refresh_one(5)

    assert api.calls == []
    assert refreshed == []
    assert db.session.get(CondicasterCache, 5) is None


def test_refresh_all_refreshes_each_distinct_linked_crag_once(client, api_key, monkeypatch):
    Crag.find_by_slug("brione").condicaster_crag_id = 30
    Crag.find_by_slug("chironico").condicaster_crag_id = 10
    Sector.find_by_slug("pampelmousse").condicaster_crag_id = 20
    Area.find_by_slug("shark-attack").condicaster_crag_id = 10
    db.session.commit()
    refreshed = []
    monkeypatch.setattr("util.condicaster.refresh_one", refreshed.append)

    refresh_all()

    assert refreshed == [10, 20, 30]


def test_refresh_all_stops_at_the_first_rate_limit(client, api_key, monkeypatch):
    Crag.find_by_slug("brione").condicaster_crag_id = 1
    Crag.find_by_slug("chironico").condicaster_crag_id = 2
    Sector.find_by_slug("pampelmousse").condicaster_crag_id = 3
    db.session.commit()
    refreshed = []

    def fake_refresh(crag_id):
        refreshed.append(crag_id)
        if crag_id == 2:
            raise CondicasterRateLimited(retry_after=3600)

    monkeypatch.setattr("util.condicaster.refresh_one", fake_refresh)

    refresh_all()

    assert refreshed == [1, 2]


@pytest.mark.parametrize("status", [0, 404, 500, 503])
def test_refresh_one_records_an_hourly_error_and_stops(client, api_key, frozen_noon, no_sleep, monkeypatch, status):
    _clear_cache(41)
    api = _install(monkeypatch, FakeApi(fail=[(lambda path: "resolution=hourly" in path, CondicasterError(status))]))

    refresh_one(41)

    cache = db.session.get(CondicasterCache, 41)
    assert cache.last_error == str(status)
    assert cache.hourly_json is None
    assert api.calls == [f"/api/v1/crags/41/conditions?date={TODAY.isoformat()}&resolution=hourly"]


def test_refresh_one_keeps_the_old_cache_when_the_hourly_fetch_is_rate_limited(
    client, api_key, frozen_noon, no_sleep, monkeypatch
):
    _clear_cache(42)
    api = _install(
        monkeypatch,
        FakeApi(fail=[(lambda path: "resolution=hourly" in path, CondicasterRateLimited(retry_after=3600))]),
    )

    with pytest.raises(CondicasterRateLimited):
        refresh_one(42)

    assert len(api.calls) == 1
    assert no_sleep == []
    assert db.session.get(CondicasterCache, 42) is None


def test_refresh_one_retries_a_short_rate_limit_and_then_succeeds(client, api_key, frozen_noon, no_sleep, monkeypatch):
    _clear_cache(43)
    api = FakeApi()
    attempts = []

    def flaky(path, api_key=None):
        if "resolution=hourly" in path and path.count(TODAY.isoformat()) and not attempts:
            attempts.append(path)
            raise CondicasterRateLimited(retry_after=5)
        return api(path)

    monkeypatch.setattr("util.condicaster._request", flaky)

    refresh_one(43)

    cache = db.session.get(CondicasterCache, 43)
    assert no_sleep[0] == 5
    assert cache.last_error is None
    assert float(cache.current_condiscore) == 3.0
    assert len(cache.daily_json) == FORECAST_DAYS


def test_refresh_one_refetches_today_when_the_crag_timezone_is_on_another_date(client, api_key, no_sleep, monkeypatch):
    _clear_cache(44)
    late = datetime(2026, 1, 15, 23, 30)
    monkeypatch.setattr("util.condicaster._utcnow", lambda: late)
    # Kiribati is UTC+14, so it is already 2026-01-16 there.
    api = _install(monkeypatch, FakeApi(timezone_name="Pacific/Kiritimati"))
    monkeypatch.setattr("util.condicaster._quota_allows", lambda needed: False)

    refresh_one(44)

    assert api.calls == [
        "/api/v1/crags/44/conditions?date=2026-01-15&resolution=hourly",
        "/api/v1/crags/44/conditions?date=2026-01-16&resolution=hourly",
    ]
    cache = db.session.get(CondicasterCache, 44)
    assert cache.timezone == "Pacific/Kiritimati"
    assert cache.hourly_date == date(2026, 1, 16)
    assert [hour["local_date"] for hour in cache.hourly_json] == ["2026-01-16"]


@pytest.mark.parametrize(
    "error,raises",
    [(CondicasterError(502), False), (CondicasterRateLimited(retry_after=3600), True)],
)
def test_refresh_one_handles_errors_on_the_timezone_corrected_fetch(
    client, api_key, no_sleep, monkeypatch, error, raises
):
    _clear_cache(45)
    monkeypatch.setattr("util.condicaster._utcnow", lambda: datetime(2026, 1, 15, 23, 30))
    api = _install(
        monkeypatch,
        FakeApi(timezone_name="Pacific/Kiritimati", fail=[(lambda path: "date=2026-01-16" in path, error)]),
    )

    if raises:
        with pytest.raises(CondicasterRateLimited):
            refresh_one(45)
        assert db.session.get(CondicasterCache, 45) is None
    else:
        refresh_one(45)
        cache = db.session.get(CondicasterCache, 45)
        assert cache.last_error == "502"
        assert cache.hourly_json is None
    assert len(api.calls) == 2


@pytest.mark.parametrize(
    "remaining,forecast_requests,daily_requests",
    [
        # Today's fetch spends the last request: only the two usage checks follow, and no forecast request.
        (1, 0, 0),
        # Today's fetch leaves 29, below the 7 + 24 needed for the hourly forecast and the 11 + 24 for the daily one.
        (30, 0, 0),
        # Room for the hourly forecast (39 >= 31), which leaves 32: too little for the daily forecast (35).
        (40, HOURLY_FORECAST_DAYS, 0),
        # 49 - 7 = 42 is enough for both.
        (50, HOURLY_FORECAST_DAYS, FORECAST_DAYS),
    ],
)
def test_refresh_one_skips_forecasts_when_the_quota_reserve_is_reached(
    client, api_key, frozen_noon, no_sleep, monkeypatch, remaining, forecast_requests, daily_requests
):
    _clear_cache(46)
    api = _install(monkeypatch, FakeApi(remaining=remaining))

    refresh_one(46)

    hourly = api.paths("resolution=hourly")
    assert len(hourly) == 1 + forecast_requests
    assert len(api.paths("resolution=daily")) == daily_requests
    assert api.paths("/developer/usage") == ["/api/v1/developer/usage"] * 2
    cache = db.session.get(CondicasterCache, 46)
    assert (cache.forecast_hourly_fetched_at is not None) is (forecast_requests > 0)
    assert (cache.daily_fetched_at is not None) is (daily_requests > 0)


def test_refresh_one_skips_forecasts_when_usage_cannot_be_read(client, api_key, frozen_noon, no_sleep, monkeypatch):
    _clear_cache(47)
    api = _install(
        monkeypatch,
        FakeApi(fail=[(lambda path: path.endswith("/developer/usage"), CondicasterError(500))]),
    )

    refresh_one(47)

    assert len(api.paths("resolution=hourly")) == 1
    assert api.paths("resolution=daily") == []


def test_hourly_forecast_error_keeps_the_days_fetched_so_far(client, api_key, frozen_noon, no_sleep, monkeypatch):
    _clear_cache(48)
    third_day = (TODAY + timedelta(days=3)).isoformat()
    api = _install(
        monkeypatch,
        FakeApi(fail=[(lambda path: f"date={third_day}&resolution=hourly" in path, CondicasterError(500))]),
    )

    refresh_one(48)

    cache = db.session.get(CondicasterCache, 48)
    stored = [hour["local_date"] for hour in cache.hourly_json]
    assert stored == [(TODAY + timedelta(days=offset)).isoformat() for offset in range(3)]
    # The series is incomplete, so the next run fetches the forecast again.
    assert cache.forecast_hourly_fetched_at is None
    assert len(api.paths("resolution=daily")) == FORECAST_DAYS


def test_hourly_forecast_rate_limit_stores_partial_days_and_stops(client, api_key, frozen_noon, no_sleep, monkeypatch):
    _clear_cache(49)
    third_day = (TODAY + timedelta(days=3)).isoformat()
    api = _install(
        monkeypatch,
        FakeApi(
            fail=[(lambda path: f"date={third_day}&resolution=hourly" in path, CondicasterRateLimited(retry_after=999))]
        ),
    )

    with pytest.raises(CondicasterRateLimited):
        refresh_one(49)

    cache = db.session.get(CondicasterCache, 49)
    assert [hour["local_date"] for hour in cache.hourly_json] == [
        (TODAY + timedelta(days=offset)).isoformat() for offset in range(3)
    ]
    assert cache.forecast_hourly_fetched_at is None
    assert api.paths("resolution=daily") == []


def test_daily_forecast_error_stores_the_days_before_it(client, api_key, frozen_noon, no_sleep, monkeypatch):
    _clear_cache(50)
    fifth_day = (TODAY + timedelta(days=5)).isoformat()
    _install(
        monkeypatch,
        FakeApi(fail=[(lambda path: f"date={fifth_day}&resolution=daily" in path, CondicasterError(500))]),
    )

    refresh_one(50)

    cache = db.session.get(CondicasterCache, 50)
    assert [day["local_date"] for day in cache.daily_json] == [
        (TODAY + timedelta(days=offset)).isoformat() for offset in range(5)
    ]
    assert cache.daily_fetched_at is not None


def test_daily_forecast_rate_limit_keeps_the_days_fetched_so_far(client, api_key, frozen_noon, no_sleep, monkeypatch):
    _clear_cache(51)
    fifth_day = (TODAY + timedelta(days=4)).isoformat()
    api = _install(
        monkeypatch,
        FakeApi(
            fail=[(lambda path: f"date={fifth_day}&resolution=daily" in path, CondicasterRateLimited(retry_after=999))]
        ),
    )

    with pytest.raises(CondicasterRateLimited):
        refresh_one(51)

    cache = db.session.get(CondicasterCache, 51)
    assert [day["local_date"] for day in cache.daily_json] == [
        (TODAY + timedelta(days=offset)).isoformat() for offset in range(4)
    ]
    assert cache.daily_fetched_at is not None
    assert len(cache.hourly_json) == 1 + HOURLY_FORECAST_DAYS
    assert len(api.paths("resolution=daily")) == 5


def test_daily_forecast_rate_limit_on_the_first_day_stops_the_refresh(
    client, api_key, frozen_noon, no_sleep, monkeypatch
):
    # With nothing collected the job rolls back. Inside the test transaction that rollback also drops the
    # hourly rows committed earlier, so this test only checks that the job stops.
    _clear_cache(52)
    api = _install(
        monkeypatch,
        FakeApi(fail=[(lambda path: "resolution=daily" in path, CondicasterRateLimited(retry_after=999))]),
    )

    with pytest.raises(CondicasterRateLimited):
        refresh_one(52)

    assert len(api.paths("resolution=daily")) == 1
    assert no_sleep == [0.4] * HOURLY_FORECAST_DAYS


@pytest.mark.parametrize(
    "usage,needed,allowed",
    [
        ({"remaining": None}, FORECAST_DAYS, True),
        ({}, FORECAST_DAYS, True),
        ({"remaining": FORECAST_DAYS + DAILY_QUOTA_RESERVE}, FORECAST_DAYS, True),
        ({"remaining": FORECAST_DAYS + DAILY_QUOTA_RESERVE - 1}, FORECAST_DAYS, False),
        ({"remaining": 0}, 1, False),
        ({"remaining": HOURLY_FORECAST_DAYS + DAILY_QUOTA_RESERVE}, HOURLY_FORECAST_DAYS, True),
        (CondicasterError(500), 1, False),
        (CondicasterError(0), 1, False),
    ],
)
def test_quota_allows(monkeypatch, no_sleep, usage, needed, allowed):
    def fake(path, api_key=None):
        assert path == "/api/v1/developer/usage"
        if isinstance(usage, Exception):
            raise usage
        return usage

    monkeypatch.setattr("util.condicaster._request", fake)

    assert _quota_allows(needed) is allowed


@pytest.mark.parametrize("remaining,allowed", [(35, True), (34, False)])
def test_daily_quota_allows_needs_eleven_days_plus_the_reserve(monkeypatch, remaining, allowed):
    monkeypatch.setattr("util.condicaster._request", lambda path, api_key=None: {"remaining": remaining})
    assert _daily_quota_allows() is allowed


def test_quota_allows_is_false_when_rate_limited_past_the_retries(monkeypatch, no_sleep):
    calls = []

    def limited(path, api_key=None):
        calls.append(path)
        raise CondicasterRateLimited(retry_after=1)

    monkeypatch.setattr("util.condicaster._request", limited)

    assert _quota_allows(1) is False
    assert len(calls) == condicaster._RATE_LIMIT_RETRIES + 1


class _FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False


def _http_error(code, headers=None):
    return urllib.error.HTTPError("https://condicaster.invalid", code, "error", headers or {}, None)


def _urlopen_raising(error, seen=None):
    def fake(request, timeout=None):
        if seen is not None:
            seen.append(request)
        raise error

    return fake


def test_public_json_returns_the_parsed_body(monkeypatch):
    seen = []

    def fake(request, timeout=None):
        seen.append(request)
        return _FakeResponse(json.dumps([{"name": "Spot"}]).encode())

    monkeypatch.setattr("util.condicaster.urllib.request.urlopen", fake)

    assert _public_json("/locations?q=spot") == [{"name": "Spot"}]
    assert seen[0].full_url == "https://condicaster.wtf/locations?q=spot"
    assert seen[0].get_header("Authorization") is None


@pytest.mark.parametrize("fetch", [_public_json, _request])
@pytest.mark.parametrize(
    "error,expected_type,expected_status,retry_after",
    [
        (_http_error(429, {"Retry-After": "7"}), CondicasterRateLimited, 429, 7),
        (_http_error(429), CondicasterRateLimited, 429, None),
        (_http_error(401), CondicasterError, 401, None),
        (_http_error(500), CondicasterError, 500, None),
        (urllib.error.URLError("no route"), CondicasterError, 0, None),
    ],
)
def test_http_errors_map_to_condicaster_errors(
    client, api_key, monkeypatch, fetch, error, expected_type, expected_status, retry_after
):
    monkeypatch.setattr("util.condicaster.urllib.request.urlopen", _urlopen_raising(error))

    with pytest.raises(expected_type) as caught:
        fetch("/api/v1/developer/usage")

    assert caught.value.status == expected_status
    if expected_type is CondicasterRateLimited:
        assert caught.value.retry_after == retry_after
    # Errors are raised `from None` for HTTP failures so the request (with its key) is not chained.
    if isinstance(error, urllib.error.HTTPError):
        assert caught.value.__cause__ is None


@pytest.mark.parametrize("error", [TimeoutError(), ConnectionResetError()])
def test_request_maps_timeouts_and_dropped_connections(client, api_key, monkeypatch, error):
    monkeypatch.setattr("util.condicaster.urllib.request.urlopen", _urlopen_raising(error))

    with pytest.raises(CondicasterError) as caught:
        _request("/api/v1/developer/usage")

    assert caught.value.status == 0
    assert caught.value.__cause__ is None


def _read_timeout(request, timeout=None):
    raise TimeoutError()


def _html_body(request, timeout=None):
    return _FakeResponse(b"<html>maintenance</html>")


@pytest.mark.xfail(
    strict=True,
    reason="_public_json only maps HTTPError and URLError. A read timeout or a non-JSON body escapes as a 500, "
    "while _request maps both to CondicasterError(0).",
)
@pytest.mark.parametrize("urlopen", [_read_timeout, _html_body])
def test_name_search_maps_timeouts_and_non_json_bodies_to_unavailable(client, moderator_token, monkeypatch, urlopen):
    condicaster._search_cache.clear()
    monkeypatch.setattr("util.condicaster.urllib.request.urlopen", urlopen)

    rv = client.get("/api/condicaster/crags?q=kottenheim", token=moderator_token)

    assert rv.status_code == 503
    assert rv.json["message"] == "CONDICASTER_UNAVAILABLE"


def test_request_sends_the_key_and_maps_a_non_json_body(client, api_key, monkeypatch):
    seen = []

    def fake(request, timeout=None):
        seen.append(request)
        return _FakeResponse(b"<html>not json</html>")

    monkeypatch.setattr("util.condicaster.urllib.request.urlopen", fake)

    with pytest.raises(CondicasterError) as caught:
        _request("/api/v1/developer/usage")

    assert caught.value.status == 0
    assert caught.value.__cause__ is None
    assert seen[0].full_url == "https://condicaster-api.wtf/api/v1/developer/usage"
    assert seen[0].get_header("Authorization") == "Bearer test-key"


@pytest.mark.parametrize(
    "path,error,status,message",
    [
        ("q=kottenheim", CondicasterRateLimited(retry_after=9), 429, "CONDICASTER_RATE_LIMITED"),
        ("q=kottenheim", CondicasterError(500), 503, "CONDICASTER_UNAVAILABLE"),
        ("lat=46.1&lon=9.1", CondicasterRateLimited(retry_after=9), 429, "CONDICASTER_RATE_LIMITED"),
        ("lat=46.1&lon=9.1", CondicasterError(0), 503, "CONDICASTER_UNAVAILABLE"),
    ],
)
def test_search_maps_upstream_errors(client, moderator_token, api_key, monkeypatch, path, error, status, message):
    condicaster._search_cache.clear()

    def failing(*_args, **_kwargs):
        raise error

    monkeypatch.setattr("util.condicaster._public_json", failing)
    monkeypatch.setattr("util.condicaster._request", failing)

    rv = client.get(f"/api/condicaster/crags?{path}", token=moderator_token)

    assert rv.status_code == status
    assert rv.json["message"] == message


def test_gps_search_without_api_key_is_unavailable_and_sends_nothing(client, moderator_token, monkeypatch):
    condicaster._search_cache.clear()
    monkeypatch.setattr("util.condicaster._api_key", lambda: "")
    calls = []
    monkeypatch.setattr("util.condicaster._request", lambda path, api_key=None: calls.append(path))

    rv = client.get("/api/condicaster/crags?lat=46.1&lon=9.1", token=moderator_token)

    assert rv.status_code == 503
    assert calls == []


@pytest.mark.parametrize(
    "query",
    ["lat=91&lon=9", "lat=-91&lon=9", "lat=46&lon=181", "lat=46&lon=-181", "lat=46", "q=" + "x" * 81],
)
def test_search_rejects_out_of_range_input(client, moderator_token, query):
    rv = client.get(f"/api/condicaster/crags?{query}", token=moderator_token)
    assert rv.status_code == 400


@pytest.mark.parametrize(
    "utc_hour,timezone_name,quiet",
    [
        # Zurich is UTC+1 in January.
        (21, "Europe/Zurich", False),
        (22, "Europe/Zurich", True),
        (3, "Europe/Zurich", True),
        (4, "Europe/Zurich", False),
        # New York is UTC-5 in January.
        (3, "America/New_York", False),
        (4, "America/New_York", True),
        (9, "America/New_York", True),
        (10, "America/New_York", False),
        # An unknown zone falls back to UTC.
        (23, "Not/AZone", True),
        (12, "Not/AZone", False),
        (23, "", False),
    ],
)
def test_quiet_hours_use_the_crag_timezone(monkeypatch, utc_hour, timezone_name, quiet):
    monkeypatch.setattr("util.condicaster._utcnow", lambda: datetime(2026, 1, 15, utc_hour, 30))
    assert _in_quiet_hours(timezone_name) is quiet


@pytest.mark.parametrize(
    "value,expected",
    [
        (None, None),
        ("", None),
        (True, None),
        (False, None),
        (3, 3.0),
        (2.26, 2.3),
        (0, 0.0),
        ("<1 km", "<1"),
        ("< 0,5 km", "<0.5"),
        ("<2.0km", "<2"),
        ("2,46 km", 2.5),
        ("12 km", 12.0),
        ("nearby", None),
    ],
)
def test_distance_km(value, expected):
    assert _distance_km(value) == expected


def test_merged_hours_keeps_history_replaces_dates_and_sorts():
    today = date(2026, 1, 15)
    existing = [
        {"local_date": "2026-01-10", "valid_at": "2026-01-10T12:00:00Z", "v": "too old"},
        {"local_date": "2026-01-11", "valid_at": "2026-01-11T12:00:00Z", "v": "oldest kept"},
        {"local_date": "2026-01-15", "valid_at": "2026-01-15T09:00:00Z", "v": "stale today"},
        {"local_date": "2026-01-16", "valid_at": "2026-01-16T09:00:00Z", "v": "forecast"},
        {"valid_at": "2026-01-14T09:00:00Z", "v": "no date"},
    ]
    incoming = [
        {"local_date": "2026-01-15", "valid_at": "2026-01-15T11:00:00Z", "v": "new today 11"},
        {"local_date": "2026-01-15", "valid_at": "2026-01-15T10:00:00Z", "v": "new today 10"},
    ]

    merged = _merged_hours(existing, incoming, {"2026-01-15"}, today)

    assert [hour["v"] for hour in merged] == ["oldest kept", "new today 10", "new today 11", "forecast"]


def test_merged_hours_and_days_accept_an_empty_cache():
    today = date(2026, 1, 15)
    hour = {"local_date": "2026-01-15", "valid_at": "2026-01-15T10:00:00Z"}
    day = {"local_date": "2026-01-15"}

    assert _merged_hours(None, [hour], {"2026-01-15"}, today) == [hour]
    assert _merged_days(None, [day], {"2026-01-15"}, today) == [day]
    assert _merged_hours(None, [], set(), today) == []
    assert _merged_days([], [], set(), today) == []


def test_merged_days_keeps_history_replaces_dates_and_sorts():
    today = date(2026, 1, 15)
    existing = [
        {"local_date": "2026-01-10", "score": "too old"},
        {"local_date": "2026-01-12", "score": "kept"},
        {"local_date": "2026-01-16", "score": "replaced"},
        {"local_date": None, "score": "no date"},
    ]
    incoming = [
        {"local_date": "2026-01-17", "score": "new 17"},
        {"local_date": "2026-01-16", "score": "new 16"},
    ]

    merged = _merged_days(existing, incoming, {"2026-01-16", "2026-01-17"}, today)

    assert [day["score"] for day in merged] == ["kept", "new 16", "new 17"]


@pytest.mark.parametrize(
    "payload,expected",
    [
        (None, (None, None, None)),
        ([1, 2], (None, None, None)),
        ({}, (None, None, None)),
        ({"used": 10, "limit": 100}, (10, 100, 90)),
        ({"used": 10, "limit": 5}, (10, 5, 0)),
        ({"limit": 100, "remaining": 30}, (70, 100, 30)),
        ({"limit": 10, "remaining": 30}, (0, 10, 30)),
        ({"used": 5, "remaining": 5}, (5, 10, 5)),
        ({"requests_today": 3, "daily_limit": 50, "remaining_today": 47}, (3, 50, 47)),
        ({"data": {"request_count": 4, "allowance": 40}}, (4, 40, 36)),
        ({"quota": {"max": 20}, "usage": {"used_today": 2}}, (2, 20, 18)),
        # The top level wins over nested objects.
        ({"used": 1, "data": {"used": 9, "limit": 10}}, (1, 10, 9)),
        # Booleans and strings are not numbers, negative values clamp to 0, floats are cut.
        ({"used": True, "limit": "100", "quota": 50}, (None, 50, None)),
        ({"used": -3, "limit": 10.9}, (0, 10, 10)),
        ({"data": "not a dict", "daily": {"remaining": 8}}, (None, None, 8)),
    ],
)
def test_usage_numbers(payload, expected):
    assert _usage_numbers(payload) == expected


def test_scheduler_registers_an_hourly_job():
    class FakeScheduler:
        def __init__(self):
            self.jobs = []

        def add_job(self, **kwargs):
            self.jobs.append(kwargs)

    scheduler = FakeScheduler()

    assert condicaster_job.register(object(), scheduler) == condicaster_job.JOB_ID
    job = scheduler.jobs[0]
    assert job["id"] == condicaster_job.JOB_ID
    assert job["trigger"].interval == timedelta(hours=1)
    assert job["max_instances"] == 1
    assert job["coalesce"] is True


def test_scheduler_job_runs_refresh_all_under_the_advisory_lock(monkeypatch):
    runs = []
    monkeypatch.setattr(
        "schedulers.run_with_advisory_lock",
        lambda app, lock, func, **kwargs: runs.append((app, lock, func)),
    )
    app = object()

    condicaster_job._run_with_lock(app)

    assert runs == [(app, "condicaster_refresh_job_lock", refresh_all)]


def test_enqueue_schedules_a_locked_refresh_of_one_crag(monkeypatch):
    scheduled = []
    locked = []
    refreshed = []
    monkeypatch.setattr(
        "schedulers.schedule_immediate_job",
        lambda job_id, func: scheduled.append((job_id, func)) or True,
    )
    monkeypatch.setattr(
        "schedulers.run_with_advisory_lock",
        lambda app, lock, func, **kwargs: locked.append(lock) or func(),
    )
    monkeypatch.setattr("util.condicaster.refresh_one", refreshed.append)

    assert condicaster_job.enqueue(object(), 1234) is True
    job_id, func = scheduled[0]
    assert job_id == "condicaster_refresh_1234"
    assert refreshed == []

    func()

    assert locked == ["condicaster_refresh_job_lock"]
    assert refreshed == [1234]
