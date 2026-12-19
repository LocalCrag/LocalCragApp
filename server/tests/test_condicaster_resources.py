from datetime import datetime, timedelta, timezone
from email.utils import formatdate
from zoneinfo import ZoneInfo

from extensions import db
from models.area import Area
from models.condicaster_cache import CondicasterCache
from models.crag import Crag
from models.instance_settings import InstanceSettings
from models.sector import Sector
from util.condicaster import (
    CondicasterError,
    CondicasterRateLimited,
    _in_quiet_hours,
    _job_request,
    _retry_after_seconds,
    quota_overview,
    refresh_one,
    requests_per_entry,
)


def _set_api_key(value="test-key"):
    settings = InstanceSettings.return_it()
    settings.condicaster_api_key = value
    db.session.commit()


def _cache(crag_id, **kwargs):
    existing = db.session.get(CondicasterCache, crag_id)
    if existing is not None:
        db.session.delete(existing)
        db.session.flush()
    db.session.add(CondicasterCache(condicaster_crag_id=crag_id, **kwargs))


def _clear(area, sector, crag):
    area.condicaster_crag_id = None
    sector.condicaster_crag_id = None
    crag.condicaster_crag_id = None
    db.session.add_all([area, sector, crag])
    db.session.commit()


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def test_conditions_for_area_prefer_area(client):
    area: Area = Area.find_by_slug("shark-attack")
    sector: Sector = area.sector
    crag: Crag = sector.crag
    area.condicaster_crag_id = 11
    sector.condicaster_crag_id = 22
    crag.condicaster_crag_id = 33
    db.session.add_all([area, sector, crag])
    _cache(
        11,
        timezone="Europe/Zurich",
        current_condiscore=4.2,
        current_valid_at=_now(),
        hourly_json=[{"condiscore": 4.2}],
        daily_json=[{"daytime_condiscore": 3.5}],
    )
    db.session.commit()

    rv = client.get(f"/api/condicaster/conditions/area/{area.slug}")
    assert rv.status_code == 200
    assert rv.json["condicasterCragId"] == 11
    assert rv.json["currentCondiscore"] == 4.2
    assert rv.json["timezone"] == "Europe/Zurich"
    assert rv.json["hourly"][0]["condiscore"] == 4.2


def test_conditions_for_area_fall_back_to_sector(client):
    area: Area = Area.find_by_slug("shark-attack")
    sector: Sector = area.sector
    crag: Crag = sector.crag
    _clear(area, sector, crag)
    sector.condicaster_crag_id = 22
    crag.condicaster_crag_id = 33
    _cache(22, current_condiscore=2.4, current_valid_at=_now())
    db.session.commit()

    rv = client.get(f"/api/condicaster/conditions/area/{area.slug}")
    assert rv.status_code == 200
    assert rv.json["condicasterCragId"] == 22
    assert rv.json["currentCondiscore"] == 2.4


def test_conditions_for_area_fall_back_to_crag(client):
    area: Area = Area.find_by_slug("shark-attack")
    sector: Sector = area.sector
    crag: Crag = sector.crag
    _clear(area, sector, crag)
    crag.condicaster_crag_id = 33
    _cache(33, current_condiscore=1.1, current_valid_at=_now())
    db.session.commit()

    rv = client.get(f"/api/condicaster/conditions/area/{area.slug}")
    assert rv.status_code == 200
    assert rv.json["condicasterCragId"] == 33
    assert rv.json["currentCondiscore"] == 1.1


def test_conditions_for_sector_prefer_sector(client):
    sector: Sector = Sector.find_by_slug("pampelmousse")
    crag: Crag = sector.crag
    sector.condicaster_crag_id = 44
    crag.condicaster_crag_id = 55
    db.session.commit()

    rv = client.get(f"/api/condicaster/conditions/sector/{sector.slug}")
    assert rv.status_code == 200
    assert rv.json["condicasterCragId"] == 44


def test_conditions_for_sector_fall_back_to_crag(client):
    sector: Sector = Sector.find_by_slug("pampelmousse")
    crag: Crag = sector.crag
    sector.condicaster_crag_id = None
    crag.condicaster_crag_id = 55
    db.session.commit()

    rv = client.get(f"/api/condicaster/conditions/sector/{sector.slug}")
    assert rv.status_code == 200
    assert rv.json["condicasterCragId"] == 55


def test_conditions_for_crag_without_cache(client):
    crag: Crag = Crag.find_by_slug("brione")
    crag.condicaster_crag_id = 66
    db.session.commit()

    rv = client.get(f"/api/condicaster/conditions/crag/{crag.slug}")
    assert rv.status_code == 200
    assert rv.json["condicasterCragId"] == 66
    assert rv.json["currentCondiscore"] is None
    assert rv.json["hourly"] == []


def test_stale_current_score_uses_todays_daytime_score(client):
    crag: Crag = Crag.find_by_slug("brione")
    crag.condicaster_crag_id = 88
    today = datetime.now(timezone.utc).date().isoformat()
    _cache(
        88,
        timezone="UTC",
        current_condiscore=4.45,
        current_valid_at=(datetime.now(timezone.utc) - timedelta(days=6)).replace(tzinfo=None),
        daily_json=[{"local_date": today, "daytime_condiscore": 0.14}],
    )
    _set_api_key()
    db.session.commit()

    rv = client.get(f"/api/condicaster/conditions/crag/{crag.slug}")
    assert rv.status_code == 200
    assert rv.json["currentCondiscore"] == 0.14
    assert rv.json["currentValidAt"] is None

    crag_rv = client.get(f"/api/crags/{crag.slug}")
    assert crag_rv.status_code == 200
    assert crag_rv.json["condiscore"] == 0.14


def test_current_score_of_zero_is_still_returned(client):
    crag: Crag = Crag.find_by_slug("brione")
    crag.condicaster_crag_id = 89
    _cache(
        89,
        timezone="UTC",
        current_condiscore=0,
        current_valid_at=_now(),
        daily_json=[{"local_date": datetime.now(timezone.utc).date().isoformat(), "daytime_condiscore": 0.4}],
    )
    db.session.commit()

    rv = client.get(f"/api/condicaster/conditions/crag/{crag.slug}")
    assert rv.status_code == 200
    assert rv.json["currentCondiscore"] == 0
    assert rv.json["currentValidAt"] is not None


def test_conditions_invalid_level(client):
    rv = client.get("/api/condicaster/conditions/nope/brione")
    assert rv.status_code == 400


def test_conditions_reject_secret_slug(client, user_token, member_token):
    area: Area = Area.find_by_slug("shark-attack")
    sector: Sector = area.sector
    crag: Crag = sector.crag
    _clear(area, sector, crag)
    crag.condicaster_crag_id = 33
    area.secret = True
    sector.secret = True
    crag.secret = True
    _cache(33, current_condiscore=1.1, current_valid_at=_now())
    db.session.commit()

    for level, slug in (("area", area.slug), ("sector", sector.slug), ("crag", crag.slug)):
        assert client.get(f"/api/condicaster/conditions/{level}/{slug}").status_code == 404
        assert client.get(f"/api/condicaster/conditions/{level}/{slug}", token=user_token).status_code == 404
        rv = client.get(f"/api/condicaster/conditions/{level}/{slug}", token=member_token)
        assert rv.status_code == 200
        assert rv.json["condicasterCragId"] == 33
        assert rv.json["currentCondiscore"] == 1.1


def test_refresh_one_stores_today_and_the_next_seven_days(client, monkeypatch):
    crag: Crag = Crag.find_by_slug("brione")
    crag.condicaster_crag_id = 77
    existing = db.session.get(CondicasterCache, 77)
    if existing is not None:
        db.session.delete(existing)
    db.session.commit()
    _set_api_key()
    calls = []

    def fake_request(path: str):
        calls.append(path)
        if path.endswith("/developer/usage"):
            return {"remaining": 400}
        if "resolution=hourly" in path:
            day = path.split("date=")[1].split("&")[0]
            return {
                "crag_id": 77,
                "timezone": "UTC",
                "data": [
                    {
                        "local_date": day,
                        "valid_at": f"{day}T00:00:00Z",
                        "condiscore": 3.6,
                        "temperature_c": 8.0,
                    }
                ],
            }
        if "resolution=daily" in path:
            day = path.split("date=")[1].split("&")[0]
            return {
                "crag_id": 77,
                "timezone": "UTC",
                "data": [{"local_date": day, "daytime_condiscore": 3.2}],
            }
        raise AssertionError(path)

    monkeypatch.setattr("util.condicaster.time.sleep", lambda *_args, **_kwargs: None)
    monkeypatch.setattr("util.condicaster._request", fake_request)
    monkeypatch.setattr("util.condicaster._in_quiet_hours", lambda *_args, **_kwargs: False)
    with client.application.app_context():
        refresh_one(77)

    cache = db.session.get(CondicasterCache, 77)
    today = datetime.now(timezone.utc).date()
    hourly_dates = [hour["local_date"] for hour in cache.hourly_json]
    assert float(cache.current_condiscore) == 3.6
    assert cache.timezone == "UTC"
    assert hourly_dates == [(today + timedelta(days=offset)).isoformat() for offset in range(8)]
    assert cache.forecast_hourly_fetched_at is not None
    assert len(cache.daily_json) == 11
    assert len([path for path in calls if "resolution=hourly" in path]) == 8

    calls.clear()
    with client.application.app_context():
        refresh_one(77)

    cache = db.session.get(CondicasterCache, 77)
    assert [path for path in calls if "resolution=hourly" in path] == [
        f"/api/v1/crags/77/conditions?date={today.isoformat()}&resolution=hourly"
    ]
    assert [hour["local_date"] for hour in cache.hourly_json] == hourly_dates

    cache.forecast_hourly_fetched_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=1)
    db.session.commit()
    calls.clear()
    with client.application.app_context():
        refresh_one(77)

    assert len([path for path in calls if "resolution=hourly" in path]) == 8
    assert not any("resolution=daily" in path for path in calls)


def test_quiet_hours_run_from_23_until_5(monkeypatch):
    def at(hour: int) -> bool:
        moment = datetime(2026, 1, 15, hour, 30, tzinfo=timezone.utc).replace(tzinfo=None)
        monkeypatch.setattr("util.condicaster._utcnow", lambda: moment)
        return _in_quiet_hours("UTC")

    assert at(23) is True
    assert at(0) is True
    assert at(4) is True
    assert at(5) is False
    assert at(22) is False
    assert _in_quiet_hours(None) is False


def test_refresh_skips_hourly_during_quiet_hours(client, monkeypatch):
    crag: Crag = Crag.find_by_slug("brione")
    crag.condicaster_crag_id = 78
    existing = db.session.get(CondicasterCache, 78)
    if existing is not None:
        db.session.delete(existing)
    db.session.commit()
    _set_api_key()
    calls = []

    def fake_request(path: str):
        calls.append(path)
        if path.endswith("/developer/usage"):
            return {"remaining": 400}
        if "resolution=hourly" in path:
            day = path.split("date=")[1].split("&")[0]
            return {
                "crag_id": 78,
                "timezone": "Europe/Berlin",
                "data": [{"local_date": day, "valid_at": f"{day}T12:00:00Z", "condiscore": 2.0}],
            }
        if "resolution=daily" in path:
            day = path.split("date=")[1].split("&")[0]
            return {
                "crag_id": 78,
                "timezone": "Europe/Berlin",
                "data": [{"local_date": day, "daytime_condiscore": 2.0}],
            }
        raise AssertionError(path)

    monkeypatch.setattr("util.condicaster.time.sleep", lambda *_args, **_kwargs: None)
    monkeypatch.setattr("util.condicaster._request", fake_request)
    monkeypatch.setattr("util.condicaster._in_quiet_hours", lambda *_args, **_kwargs: False)
    with client.application.app_context():
        refresh_one(78)

    today = datetime.now(timezone.utc).astimezone(ZoneInfo("Europe/Berlin")).date()
    today_hourly = f"/api/v1/crags/78/conditions?date={today.isoformat()}&resolution=hourly"
    assert today_hourly in calls

    monkeypatch.setattr("util.condicaster._in_quiet_hours", lambda *_args, **_kwargs: True)
    calls.clear()
    with client.application.app_context():
        refresh_one(78)
    assert calls == []

    cache = db.session.get(CondicasterCache, 78)
    stale = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(hours=24)
    cache.forecast_hourly_fetched_at = stale
    cache.daily_fetched_at = stale
    db.session.commit()
    calls.clear()
    with client.application.app_context():
        refresh_one(78)

    assert today_hourly not in calls
    assert len([path for path in calls if "resolution=hourly" in path]) == 7
    assert len([path for path in calls if "resolution=daily" in path]) == 11


def test_refresh_keeps_four_past_days_and_drops_older(client, monkeypatch):
    crag: Crag = Crag.find_by_slug("brione")
    crag.condicaster_crag_id = 79
    existing = db.session.get(CondicasterCache, 79)
    if existing is not None:
        db.session.delete(existing)
    db.session.commit()
    _set_api_key()

    today = datetime.now(timezone.utc).date()
    fresh = datetime.now(timezone.utc).replace(tzinfo=None)
    calls = []

    def local_day(offset: int) -> str:
        return (today + timedelta(days=offset)).isoformat()

    def fake_request(path: str):
        calls.append(path)
        if path.endswith("/developer/usage"):
            return {"remaining": 400}
        day = path.split("date=")[1].split("&")[0]
        if "resolution=hourly" in path:
            return {
                "crag_id": 79,
                "timezone": "UTC",
                "data": [
                    {
                        "local_date": day,
                        "valid_at": f"{day}T15:00:00Z",
                        "condiscore": 3.6,
                    }
                ],
            }
        if "resolution=daily" in path:
            return {
                "crag_id": 79,
                "timezone": "UTC",
                "data": [{"local_date": day, "daytime_condiscore": 2.2}],
            }
        raise AssertionError(path)

    _cache(
        79,
        timezone="UTC",
        hourly_json=[
            {
                "local_date": local_day(offset),
                "valid_at": f"{local_day(offset)}T12:00:00Z",
                "condiscore": 10 + offset,
            }
            for offset in range(-6, 3)
        ],
        daily_json=[{"local_date": local_day(offset), "daytime_condiscore": 10 + offset} for offset in range(-6, 3)],
        hourly_fetched_at=fresh,
        forecast_hourly_fetched_at=fresh,
        daily_fetched_at=fresh,
    )
    db.session.commit()

    monkeypatch.setattr("util.condicaster.time.sleep", lambda *_args, **_kwargs: None)
    monkeypatch.setattr("util.condicaster._request", fake_request)
    monkeypatch.setattr("util.condicaster._in_quiet_hours", lambda *_args, **_kwargs: False)
    with client.application.app_context():
        refresh_one(79)

    cache = db.session.get(CondicasterCache, 79)
    kept = [local_day(offset) for offset in range(-4, 3)]
    assert [hour["local_date"] for hour in cache.hourly_json] == kept
    hourly = {hour["local_date"]: hour for hour in cache.hourly_json}
    assert hourly[local_day(0)]["condiscore"] == 3.6
    assert hourly[local_day(0)]["valid_at"] == f"{local_day(0)}T15:00:00Z"
    assert hourly[local_day(-1)]["condiscore"] == 9
    assert hourly[local_day(-1)]["valid_at"] == f"{local_day(-1)}T12:00:00Z"
    assert hourly[local_day(-4)]["condiscore"] == 6
    assert [day["local_date"] for day in cache.daily_json] == kept
    assert {day["local_date"]: day["daytime_condiscore"] for day in cache.daily_json}[local_day(-4)] == 6
    assert calls == [f"/api/v1/crags/79/conditions?date={local_day(0)}&resolution=hourly"]

    cache.daily_fetched_at = fresh - timedelta(days=2)
    db.session.commit()
    calls.clear()
    with client.application.app_context():
        refresh_one(79)

    cache = db.session.get(CondicasterCache, 79)
    daily = {day["local_date"]: day["daytime_condiscore"] for day in cache.daily_json}
    assert local_day(-5) not in daily
    assert daily[local_day(-1)] == 9
    assert daily[local_day(-4)] == 6
    assert daily[local_day(0)] == 2.2
    assert daily[local_day(10)] == 2.2
    assert [hour["local_date"] for hour in cache.hourly_json] == kept
    assert not any(local_day(-1) in path for path in calls)


def test_search_locations_by_name(client, moderator_token, monkeypatch):
    from util.condicaster import _search_cache

    _search_cache.clear()
    calls = []

    def fake_public(path: str):
        calls.append(path)
        return [
            {
                "condicaster_id": 1000047626,
                "loc_id": 1000047626,
                "name": "Kottenheimer Winfeld",
                "area": "Koblenz",
                "country": "Germany",
            },
            {"name": "Missing id"},
        ]

    monkeypatch.setattr("util.condicaster._public_json", fake_public)
    first = client.get("/api/condicaster/crags?q=kottenheim", token=moderator_token)
    second = client.get("/api/condicaster/crags?q=Kottenheim", token=moderator_token)

    assert first.status_code == 200
    assert first.json["crags"] == [
        {
            "cragId": 1000047626,
            "name": "Kottenheimer Winfeld",
            "areaName": "Koblenz",
            "countryName": "Germany",
            "distanceKm": None,
        }
    ]
    assert second.json == first.json
    assert calls == ["/locations?q=kottenheim"]

    short = client.get("/api/condicaster/crags?q=k", token=moderator_token)
    assert short.status_code == 400


def test_search_crags_requires_moderator(client):
    rv = client.get("/api/condicaster/crags?lat=46.34&lon=9.34")
    assert rv.status_code == 401


def test_search_crags_rejects_bad_coordinates(client, moderator_token):
    rv = client.get("/api/condicaster/crags?lat=nope&lon=9.34", token=moderator_token)
    assert rv.status_code == 400


def test_search_crags_returns_hits_and_reuses_them(client, moderator_token, monkeypatch):
    _set_api_key()
    calls = []

    def fake_request(path: str):
        calls.append(path)
        return {
            "data": [
                {
                    "crag_id": 1000044430,
                    "crag_name": "Magic Wood",
                    "area_name": "Averstal",
                    "country_name": "Switzerland",
                    "distance_km": 1.26,
                }
            ]
        }

    monkeypatch.setattr("util.condicaster._request", fake_request)
    first = client.get("/api/condicaster/crags?lat=46.3404&lon=9.3404", token=moderator_token)
    second = client.get("/api/condicaster/crags?lat=46.3401&lon=9.3402", token=moderator_token)

    assert first.status_code == 200
    assert first.json["crags"] == [
        {
            "cragId": 1000044430,
            "name": "Magic Wood",
            "areaName": "Averstal",
            "countryName": "Switzerland",
            "distanceKm": 1.3,
        }
    ]
    assert second.json == first.json
    assert len(calls) == 1


def test_search_crags_accepts_text_distances(client, moderator_token, monkeypatch):
    from util.condicaster import _search_cache

    _search_cache.clear()
    _set_api_key()

    def fake_request(path: str):
        return {
            "data": [
                {
                    "crag_id": 1,
                    "crag_name": "Close",
                    "area_name": "Eifel",
                    "country_name": "Germany",
                    "distance_km": "<1 km",
                },
                {
                    "crag_id": 2,
                    "crag_name": "Far",
                    "area_name": None,
                    "country_name": None,
                    "distance_km": "2.24 km",
                },
                {
                    "crag_id": 3,
                    "crag_name": "Unknown",
                    "distance_km": "nearby",
                },
            ]
        }

    monkeypatch.setattr("util.condicaster._request", fake_request)
    rv = client.get("/api/condicaster/crags?lat=50.424&lon=7.189", token=moderator_token)

    assert rv.status_code == 200
    assert rv.json["crags"] == [
        {
            "cragId": 1,
            "name": "Close",
            "areaName": "Eifel",
            "countryName": "Germany",
            "distanceKm": "<1",
        },
        {
            "cragId": 2,
            "name": "Far",
            "areaName": None,
            "countryName": None,
            "distanceKm": 2.2,
        },
        {
            "cragId": 3,
            "name": "Unknown",
            "areaName": None,
            "countryName": None,
            "distanceKm": None,
        },
    ]


def _clear_links():
    for model in (Area, Sector, Crag):
        for row in model.query.filter(model.condicaster_crag_id.isnot(None)):
            row.condicaster_crag_id = None
            row.condicaster_crag_name = None
    db.session.commit()


def _crag_payload(**overrides):
    payload = {
        "name": "Brione",
        "description": "Kept",
        "shortDescription": None,
        "rules": None,
        "rulesTitle": None,
        "portraitImage": None,
        "mapMarkers": [],
        "secret": False,
        "condicasterCragId": None,
        "condicasterCragName": None,
        "closureSchedules": [],
    }
    payload.update(overrides)
    return payload


def _usage(monkeypatch, payload):
    def fake_request(path: str):
        assert path == "/api/v1/developer/usage"
        if isinstance(payload, Exception):
            raise payload
        return payload

    monkeypatch.setattr("util.condicaster._request", fake_request)


def test_requests_per_entry_is_one_full_day():
    # 18 hourly refreshes outside 23:00–05:00, plus 7 forecast hours and 11 daily rows.
    assert requests_per_entry() == 36


def test_quota_page_lists_every_link_and_counts_distinct_crags(client, moderator_token, monkeypatch):
    _clear_links()
    _set_api_key()
    crag = Crag.find_by_slug("brione")
    sector = Sector.find_by_slug("pampelmousse")
    area = Area.find_by_slug("shark-attack")
    crag.condicaster_crag_id = 77
    crag.condicaster_crag_name = "Brione rock"
    sector.condicaster_crag_id = 77
    sector.condicaster_crag_name = "Shared rock"
    area.condicaster_crag_id = 88
    area.condicaster_crag_name = "Shark rock"
    db.session.commit()
    _usage(monkeypatch, {"daily_limit": 360, "used": 350, "remaining": 10})

    rv = client.get("/api/condicaster/quota", token=moderator_token)

    assert rv.status_code == 200
    body = rv.json
    assert body["enabled"] is True
    assert body["requestsPerEntry"] == 36
    assert body["entryCount"] == 2
    assert body["linkCount"] == 3
    assert body["projectedDailyRequests"] == 72
    assert body["used"] == 350
    assert body["limit"] == 360
    assert body["remaining"] == 10
    # Room follows the limit and the calculated spend, not the 10 requests left today.
    # 360 holds 10 crags and 2 are linked, so 8 more fit.
    assert body["roomForMore"] == 8
    found = {(entry["level"], entry["slug"], entry["condicasterCragId"]) for entry in body["entries"]}
    assert found == {
        ("crag", crag.slug, 77),
        ("sector", sector.slug, 77),
        ("area", area.slug, 88),
    }
    by_slug = {entry["slug"]: entry for entry in body["entries"]}
    assert by_slug[crag.slug]["cragSlug"] == crag.slug
    assert by_slug[sector.slug]["sectorSlug"] == sector.slug
    assert by_slug[area.slug]["areaSlug"] == area.slug
    assert by_slug[area.slug]["cragSlug"] == area.sector.crag.slug


def test_quota_room_needs_the_daily_limit(client, monkeypatch):
    _clear_links()
    _set_api_key()
    _usage(monkeypatch, {"remaining": 400})

    with client.application.app_context():
        overview = quota_overview()

    assert overview["limit"] is None
    assert overview["remaining"] == 400
    assert overview["roomForMore"] is None


def test_quota_page_without_an_api_key_is_hidden(client, moderator_token):
    _clear_links()
    _set_api_key("")

    rv = client.get("/api/condicaster/quota", token=moderator_token)

    assert rv.status_code == 404


def test_quota_page_reports_when_usage_cannot_be_read(client, moderator_token, monkeypatch):
    _clear_links()
    _set_api_key()
    _usage(monkeypatch, CondicasterError(503))

    rv = client.get("/api/condicaster/quota", token=moderator_token)

    assert rv.status_code == 200
    assert rv.json["usageError"] == "unavailable"
    assert rv.json["roomForMore"] is None


def test_quota_page_is_for_moderators(client, member_token):
    rv = client.get("/api/condicaster/quota", token=member_token)
    assert rv.status_code == 401

    rv = client.get("/api/condicaster/quota")
    assert rv.status_code == 401


def test_new_condicaster_link_is_blocked_when_no_room_is_left(client, moderator_token, monkeypatch):
    _clear_links()
    _set_api_key()
    _usage(monkeypatch, {"daily_limit": 35, "used": 0, "remaining": 35})
    crag = Crag.find_by_slug("brione")
    assert crag.condicaster_crag_id is None

    rv = client.put(
        "/api/crags/brione",
        token=moderator_token,
        json=_crag_payload(name="Quota blocked name", condicasterCragId=77, condicasterCragName="Brione rock"),
    )

    assert rv.status_code == 400
    assert rv.json["message"] == "CONDICASTER_QUOTA_EXHAUSTED"
    db.session.refresh(crag)
    assert crag.condicaster_crag_id is None
    assert crag.name != "Quota blocked name"


def test_saving_an_existing_link_is_allowed_when_no_room_is_left(client, moderator_token, monkeypatch):
    _clear_links()
    _set_api_key()
    crag = Crag.find_by_slug("brione")
    crag.condicaster_crag_id = 77
    crag.condicaster_crag_name = "Brione rock"
    db.session.commit()
    _usage(monkeypatch, {"daily_limit": 36, "used": 36, "remaining": 0})

    rv = client.put(
        "/api/crags/brione",
        token=moderator_token,
        json=_crag_payload(name="Brione kept", condicasterCragId=77, condicasterCragName="Brione rock"),
    )

    assert rv.status_code == 200
    assert rv.json["condicasterCragId"] == 77


def test_reusing_a_linked_crag_is_allowed_when_no_room_is_left(client, moderator_token, monkeypatch):
    _clear_links()
    _set_api_key()
    crag = Crag.find_by_slug("brione")
    sector = Sector.find_by_slug("pampelmousse")
    crag.condicaster_crag_id = 77
    db.session.commit()
    _usage(monkeypatch, {"daily_limit": 36, "used": 36, "remaining": 0})

    rv = client.put(
        f"/api/sectors/{sector.slug}",
        token=moderator_token,
        json={
            "name": sector.name,
            "description": sector.description,
            "shortDescription": sector.short_description,
            "rules": sector.rules,
            "rulesTitle": sector.rules_title,
            "portraitImage": None,
            "mapMarkers": [],
            "secret": False,
            "condicasterCragId": 77,
            "condicasterCragName": "Shared rock",
            "closureSchedules": [],
        },
    )

    assert rv.status_code == 200
    assert rv.json["condicasterCragId"] == 77


def test_replacing_the_only_link_does_not_need_extra_room(client, moderator_token, monkeypatch):
    _clear_links()
    _set_api_key()
    crag = Crag.find_by_slug("brione")
    crag.condicaster_crag_id = 77
    db.session.commit()
    _usage(monkeypatch, {"daily_limit": 36, "used": 36, "remaining": 0})

    rv = client.put(
        "/api/crags/brione",
        token=moderator_token,
        json=_crag_payload(condicasterCragId=88, condicasterCragName="Replacement"),
    )

    assert rv.status_code == 200
    assert rv.json["condicasterCragId"] == 88


def test_a_second_distinct_crag_is_blocked_when_the_first_id_stays_in_use(client, moderator_token, monkeypatch):
    _clear_links()
    _set_api_key()
    crag = Crag.find_by_slug("brione")
    sector = Sector.find_by_slug("pampelmousse")
    crag.condicaster_crag_id = 77
    sector.condicaster_crag_id = 77
    db.session.commit()
    _usage(monkeypatch, {"daily_limit": 36, "used": 36, "remaining": 0})

    rv = client.put(
        "/api/crags/brione",
        token=moderator_token,
        json=_crag_payload(condicasterCragId=88),
    )

    assert rv.status_code == 400
    assert rv.json["message"] == "CONDICASTER_QUOTA_EXHAUSTED"
    db.session.refresh(crag)
    assert crag.condicaster_crag_id == 77


def test_low_remaining_still_allows_a_link_when_the_limit_has_room(client, moderator_token, monkeypatch):
    _clear_links()
    _set_api_key()
    _usage(monkeypatch, {"daily_limit": 500, "used": 490, "remaining": 10})

    rv = client.put(
        "/api/crags/brione",
        token=moderator_token,
        json=_crag_payload(condicasterCragId=77, condicasterCragName="Brione rock"),
    )

    assert rv.status_code == 200
    assert rv.json["condicasterCragId"] == 77


def test_new_link_is_blocked_when_the_quota_cannot_be_read(client, moderator_token, monkeypatch):
    _clear_links()
    _set_api_key()
    _usage(monkeypatch, CondicasterError(0))

    rv = client.put(
        "/api/crags/brione",
        token=moderator_token,
        json=_crag_payload(condicasterCragId=77),
    )

    assert rv.status_code == 400
    assert rv.json["message"] == "CONDICASTER_QUOTA_UNAVAILABLE"


def test_retry_after_reads_a_delay_and_an_http_date():
    assert _retry_after_seconds({"Retry-After": "12"}) == 12
    assert _retry_after_seconds({"Retry-After": "  "}) is None
    assert _retry_after_seconds({"Retry-After": "not-a-date"}) is None
    moment = datetime.now(timezone.utc) + timedelta(seconds=30)
    header = formatdate(moment.timestamp(), usegmt=True)
    wait = _retry_after_seconds({"Retry-After": header})
    assert wait is not None
    assert 25 <= wait <= 35


def test_job_request_waits_for_retry_after(monkeypatch):
    calls = []
    slept = []

    def fake_request(path, api_key=None):
        calls.append(path)
        if len(calls) == 1:
            raise CondicasterRateLimited(retry_after=4)
        return {"ok": True}

    monkeypatch.setattr("util.condicaster._request", fake_request)
    monkeypatch.setattr("util.condicaster.time.sleep", lambda seconds: slept.append(seconds))

    assert _job_request("/api/v1/developer/usage") == {"ok": True}
    assert slept == [4]


def test_job_request_uses_a_short_wait_when_retry_after_is_missing(monkeypatch):
    calls = []
    slept = []

    def fake_request(path, api_key=None):
        calls.append(path)
        if len(calls) == 1:
            raise CondicasterRateLimited()
        return {"ok": True}

    monkeypatch.setattr("util.condicaster._request", fake_request)
    monkeypatch.setattr("util.condicaster.time.sleep", lambda seconds: slept.append(seconds))

    assert _job_request("/api/v1/crags/1/conditions") == {"ok": True}
    assert slept == [2]


def test_job_request_does_not_wait_out_a_long_retry_after(monkeypatch):
    slept = []

    def fake_request(path, api_key=None):
        raise CondicasterRateLimited(retry_after=3600)

    monkeypatch.setattr("util.condicaster._request", fake_request)
    monkeypatch.setattr("util.condicaster.time.sleep", lambda seconds: slept.append(seconds))

    try:
        _job_request("/api/v1/crags/1/conditions")
    except CondicasterRateLimited as exc:
        assert exc.retry_after == 3600
    else:
        raise AssertionError("expected the rate limit to stop the job")
    assert slept == []


def test_new_link_is_allowed_when_condicaster_is_off(client, moderator_token):
    _clear_links()
    _set_api_key("")

    rv = client.put(
        "/api/crags/brione",
        token=moderator_token,
        json=_crag_payload(condicasterCragId=77, condicasterCragName="Brione rock"),
    )

    assert rv.status_code == 200
    assert rv.json["condicasterCragId"] == 77
