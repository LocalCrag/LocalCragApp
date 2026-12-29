"""CondiCaster lookup, inheritance, and cached condition refresh."""

from __future__ import annotations

import http.client
import json
import logging
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from zoneinfo import ZoneInfo

from flask import current_app, g

from extensions import db
from models.area import Area
from models.condicaster_cache import CondicasterCache
from models.crag import Crag
from models.sector import Sector

logger = logging.getLogger(__name__)

_SEARCH_CACHE_SECONDS = 60 * 60
_search_cache: dict[tuple, tuple[float, list]] = {}
_DISTANCE_NUMBER = re.compile(r"(\d+(?:[.,]\d+)?)")

# The developer API (/api/v1) has its own domain. The public location catalogue stays on the website.
API_ROOT = "https://condicaster-api.wtf"
WEBSITE_ROOT = "https://condicaster.wtf"
FORECAST_DAYS = 11
# Hourly rows after today. Today itself is refreshed each hour outside quiet hours.
HOURLY_FORECAST_DAYS = 7
# Keep the last hourly snapshot of each of the previous days, then drop it.
HISTORY_DAYS = 4
# Later days, hourly and daily, are fetched at most once a day.
FORECAST_MAX_AGE = timedelta(hours=24)
# Local hours [23:00, 05:00) skip the hourly refresh.
QUIET_START_HOUR = 23
QUIET_END_HOUR = 5
# Leave room for the next hour's hourly fetches after a larger refresh.
DAILY_QUOTA_RESERVE = 24
# A 429 with a short Retry-After is the burst limit. Wait and try the same
# request again. A wait longer than this is the daily allowance resetting,
# which the hourly job must not sleep through.
_RATE_LIMIT_WAIT_CAP = 120
_RATE_LIMIT_RETRIES = 3
_RATE_LIMIT_DEFAULT_WAIT = 2


class CondicasterError(Exception):
    def __init__(self, status: int):
        super().__init__(f"CondiCaster request failed ({status})")
        self.status = status


class CondicasterRateLimited(CondicasterError):
    def __init__(self, retry_after: float | None = None):
        super().__init__(429)
        self.retry_after = retry_after


class CondicasterQuotaExceeded(Exception):
    """Linking this crag would exceed the daily request budget."""


class CondicasterQuotaUnknown(Exception):
    """The daily budget could not be read, so a new link is refused."""


class CondicasterApiKeyInvalid(Exception):
    """The API key could not read the developer quota."""


def apply_condicaster_link(entity, crag_id: int | None, name: str | None) -> None:
    """Store the CondiCaster id for fetching and the name for display."""
    cleaned = (name or "").strip() or None
    entity.condicaster_crag_id = crag_id
    entity.condicaster_crag_name = cleaned if crag_id else None


def effective_condicaster_crag_id(entity) -> int | None:
    """Own CondiCaster id, otherwise the nearest ancestor's id."""
    if isinstance(entity, Area):
        if entity.condicaster_crag_id:
            return entity.condicaster_crag_id
        return effective_condicaster_crag_id(entity.sector) if entity.sector is not None else None
    if isinstance(entity, Sector):
        if entity.condicaster_crag_id:
            return entity.condicaster_crag_id
        return entity.crag.condicaster_crag_id if entity.crag is not None else None
    if isinstance(entity, Crag):
        return entity.condicaster_crag_id
    return None


def condicaster_enabled() -> bool:
    """True when this instance has a CondiCaster API key.

    Cached for the request so list payloads do not look the key up per row.
    """
    enabled = getattr(g, "_condicaster_enabled", None)
    if enabled is None:
        enabled = bool(_api_key())
        g._condicaster_enabled = enabled
    return enabled


def displayed_current_score(cache: CondicasterCache) -> float | None:
    """Score for chips and the weather header.

    The stored current hour is only today's reading when its timestamp falls on
    the crag's local today. An older hour, such as the last successful refresh
    several days ago, falls back to today's daytime score.
    """
    if _current_reading_is_today(cache):
        return float(cache.current_condiscore)
    today = _local_today(cache.timezone).isoformat()
    for day in cache.daily_json or []:
        if day.get("local_date") != today:
            continue
        score = day.get("daytime_condiscore")
        if score is None:
            return None
        return float(score)
    return None


def _current_reading_is_today(cache: CondicasterCache) -> bool:
    if cache.current_condiscore is None or cache.current_valid_at is None:
        return False
    return _as_local_date(cache.current_valid_at, cache.timezone) == _local_today(cache.timezone)


def cached_scores() -> dict[int, float | None]:
    """Request-scoped map of crag id to the score shown on crag chips."""
    scores = getattr(g, "_condicaster_scores", None)
    if scores is None:
        scores = {row.condicaster_crag_id: displayed_current_score(row) for row in CondicasterCache.query.all()}
        g._condicaster_scores = scores
    return scores


def resolve_entity(level: str, slug: str):
    if level == "area":
        return Area.find_by_slug(slug)
    if level == "sector":
        return Sector.find_by_slug(slug)
    if level == "crag":
        return Crag.find_by_slug(slug)
    return None


def conditions_payload(entity) -> dict:
    crag_id = effective_condicaster_crag_id(entity)
    empty = {
        "condicasterCragId": crag_id,
        "timezone": None,
        "currentCondiscore": None,
        "currentValidAt": None,
        "hourly": [],
        "daily": [],
        "hourlyFetchedAt": None,
        "dailyFetchedAt": None,
    }
    if crag_id is None:
        return empty
    cache = db.session.get(CondicasterCache, crag_id)
    if cache is None:
        return empty
    return {
        "condicasterCragId": crag_id,
        "timezone": cache.timezone,
        "currentCondiscore": displayed_current_score(cache),
        "currentValidAt": _iso(cache.current_valid_at) if _current_reading_is_today(cache) else None,
        "hourly": cache.hourly_json or [],
        "daily": cache.daily_json or [],
        "hourlyFetchedAt": _iso(cache.hourly_fetched_at),
        "dailyFetchedAt": _iso(cache.daily_fetched_at),
    }


def search_locations(query: str, limit: int = 8) -> list[dict]:
    """CondiCaster spots whose name matches a typed query.

    The public location catalogue is what condicaster.wtf itself searches.
    The developer crag endpoint only accepts a GPS radius, so a name such as
    "kottenheim" never reaches Kottenheimer Winfeld through that route.
    """
    query = " ".join((query or "").split())
    if len(query) < 2:
        return []
    limit = min(20, max(1, int(limit)))
    cache_key = ("q", query.casefold(), limit)
    cached = _search_cache.get(cache_key)
    now = time.time()
    if cached is not None and now - cached[0] < _SEARCH_CACHE_SECONDS:
        return cached[1]

    payload = _public_json(f"/locations?q={urllib.parse.quote(query)}")
    if not isinstance(payload, list):
        raise CondicasterError(0)
    hits = []
    for item in payload:
        hit = _location_hit(item)
        if hit is None:
            continue
        hits.append(hit)
        if len(hits) >= limit:
            break
    _search_cache[cache_key] = (now, hits)
    return hits


def search_crags(lat: float, lon: float, radius_km: int = 10, limit: int = 8) -> list[dict]:
    """Nearby CondiCaster crags for a GPS point.

    Identical searches are reused for an hour. Each uncached search counts as
    one CondiCaster request.
    """
    if not _api_key():
        raise CondicasterError(0)

    radius_km = min(10, max(1, int(radius_km)))
    limit = min(20, max(1, int(limit)))
    cache_key = (round(lat, 3), round(lon, 3), radius_km, limit)
    cached = _search_cache.get(cache_key)
    now = time.time()
    if cached is not None and now - cached[0] < _SEARCH_CACHE_SECONDS:
        return cached[1]

    payload = _request(f"/api/v1/crags?lat={lat}&lon={lon}&radius_km={radius_km}&limit={limit}")
    crags = [_search_hit(item) for item in payload.get("data") or []]
    _search_cache[cache_key] = (now, crags)
    return crags


def _location_hit(item: dict) -> dict | None:
    if not isinstance(item, dict):
        return None
    raw_id = item.get("condicaster_id") or item.get("loc_id")
    name = str(item.get("name") or "").strip()
    try:
        crag_id = int(raw_id)
    except (TypeError, ValueError):
        return None
    if crag_id <= 0 or not name:
        return None
    area = item.get("area") or None
    country = item.get("country") or None
    return {
        "cragId": crag_id,
        "name": name,
        "areaName": area,
        "countryName": country,
        "distanceKm": None,
    }


def _search_hit(item: dict) -> dict:
    return {
        "cragId": item.get("crag_id"),
        "name": item.get("crag_name"),
        "areaName": item.get("area_name"),
        "countryName": item.get("country_name"),
        "distanceKm": _distance_km(item.get("distance_km")),
    }


def _distance_km(value) -> float | str | None:
    """CondiCaster sends a number, or a label such as '<1 km' for a close crag."""
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return round(float(value), 1)
    text = str(value).strip()
    match = _DISTANCE_NUMBER.search(text)
    if match is None:
        return None
    number = round(float(match.group(1).replace(",", ".")), 1)
    if "<" in text:
        shown = str(int(number)) if number == int(number) else f"{number:.1f}"
        return f"<{shown}"
    return number


def enqueue_condicaster_refresh(crag_id: int | None) -> None:
    if not crag_id:
        return
    from scheduler_jobs.condicaster import enqueue

    enqueue(current_app._get_current_object(), crag_id)


def refresh_all() -> None:
    if not _api_key():
        logger.info("CondiCaster refresh skipped: no API key is configured.")
        return

    ids = _configured_crag_ids()
    for crag_id in ids:
        try:
            refresh_one(crag_id)
        except CondicasterRateLimited:
            logger.warning("CondiCaster rate limit reached. Keeping the existing cache.")
            return


def refresh_one(crag_id: int) -> None:
    if not _api_key():
        return

    cache = db.session.get(CondicasterCache, crag_id)
    if cache is None:
        cache = CondicasterCache(condicaster_crag_id=crag_id)
        db.session.add(cache)

    local_date = _local_today(cache.timezone)
    if cache.hourly_json and _in_quiet_hours(cache.timezone):
        logger.info("CondiCaster hourly refresh skipped for %s: quiet hours.", crag_id)
    else:
        try:
            hourly = _job_request(f"/api/v1/crags/{crag_id}/conditions?date={local_date.isoformat()}&resolution=hourly")
        except CondicasterRateLimited:
            db.session.rollback()
            raise
        except CondicasterError as exc:
            cache.last_error = str(exc.status)
            db.session.commit()
            return

        timezone_name = hourly.get("timezone") or cache.timezone
        corrected = _local_today(timezone_name)
        if corrected != local_date:
            local_date = corrected
            try:
                hourly = _job_request(
                    f"/api/v1/crags/{crag_id}/conditions?date={local_date.isoformat()}&resolution=hourly"
                )
            except CondicasterRateLimited:
                db.session.rollback()
                raise
            except CondicasterError as exc:
                cache.last_error = str(exc.status)
                db.session.commit()
                return

        _apply_hourly(cache, hourly, local_date)
        db.session.commit()

    _refresh_forecast_hourly(cache, crag_id, local_date)

    if not _daily_is_fresh(cache):
        if not _daily_quota_allows():
            logger.info("CondiCaster daily forecast skipped for %s: quota reserve reached.", crag_id)
        else:
            days = []
            for offset in range(FORECAST_DAYS):
                day = local_date + timedelta(days=offset)
                try:
                    payload = _job_request(
                        f"/api/v1/crags/{crag_id}/conditions?date={day.isoformat()}&resolution=daily"
                    )
                except CondicasterRateLimited:
                    if days:
                        _store_days(cache, days, local_date)
                        db.session.commit()
                    else:
                        db.session.rollback()
                    raise
                except CondicasterError:
                    break
                days.extend(_days_for_date(payload.get("data") or [], day))
                time.sleep(0.4)
                if payload.get("timezone"):
                    cache.timezone = payload["timezone"]

            if days:
                _store_days(cache, days, local_date)
                cache.last_error = None
                db.session.commit()

    if _trim_history(cache, _local_today(cache.timezone)):
        db.session.commit()


def _configured_crag_ids() -> list[int]:
    ids = set()
    for model in (Crag, Sector, Area):
        rows = db.session.query(model.condicaster_crag_id).filter(model.condicaster_crag_id.isnot(None)).all()
        ids.update(row[0] for row in rows)
    return sorted(ids)


def requests_per_entry() -> int:
    """Requests one distinct CondiCaster crag spends on a full day.

    Today's hourly fetch runs once an hour outside the quiet window
    (23:00–05:00), which is 18 hours. The next seven days of hourly data
    and the eleven-day daily forecast are each fetched once.
    """
    quiet_hours = (24 - QUIET_START_HOUR) + QUIET_END_HOUR
    return (24 - quiet_hours) + HOURLY_FORECAST_DAYS + FORECAST_DAYS


def quota_overview() -> dict:
    """Today's CondiCaster budget and every spot that has its own link."""
    entries = _linked_entries()
    entry_count = len({entry["condicasterCragId"] for entry in entries})
    per_entry = requests_per_entry()
    overview = {
        "enabled": bool(_api_key()),
        "requestsPerEntry": per_entry,
        "entryCount": entry_count,
        "linkCount": len(entries),
        "projectedDailyRequests": entry_count * per_entry,
        "used": None,
        "limit": None,
        "remaining": None,
        "roomForMore": None,
        "usageError": None,
        "entries": entries,
    }
    if not overview["enabled"]:
        return overview
    try:
        payload = _request("/api/v1/developer/usage")
    except CondicasterRateLimited:
        overview["usageError"] = "rate_limited"
        return overview
    except CondicasterError:
        overview["usageError"] = "unavailable"
        return overview
    used, limit, remaining = _usage_numbers(payload)
    overview["used"] = used
    overview["limit"] = limit
    overview["remaining"] = remaining
    overview["roomForMore"] = room_for_more(limit, entry_count, per_entry)
    if used is None and limit is None and remaining is None:
        overview["usageError"] = "unavailable"
    return overview


def room_for_more(limit: int | None, entry_count: int, per_entry: int) -> int | None:
    """How many new distinct crags the daily limit can still hold.

    The comparison is the calculated full-day spend against the key's limit,
    not the requests already used today.
    """
    if limit is None or per_entry <= 0:
        return None
    return max(0, limit // per_entry - entry_count)


def assert_link_within_quota(entity, new_id: int | None) -> None:
    """Refuse a link that would add a distinct CondiCaster crag past the budget.

    Keeping, clearing, or reusing an id that is already linked does not add
    a crag. With no API key there is no budget to enforce.
    """
    if not new_id or not _api_key():
        return
    if not _link_adds_entry(entity, new_id):
        return
    overview = quota_overview()
    if overview["usageError"] or overview["roomForMore"] is None:
        raise CondicasterQuotaUnknown()
    if overview["roomForMore"] < 1:
        raise CondicasterQuotaExceeded()


def require_condicaster_quota(entity, new_id: int | None) -> None:
    from error_handling.http_exceptions.bad_request import BadRequest

    try:
        assert_link_within_quota(entity, new_id)
    except CondicasterQuotaExceeded:
        raise BadRequest("CONDICASTER_QUOTA_EXHAUSTED") from None
    except CondicasterQuotaUnknown:
        raise BadRequest("CONDICASTER_QUOTA_UNAVAILABLE") from None


def _link_adds_entry(entity, new_id: int) -> bool:
    if new_id in set(_configured_crag_ids()):
        return False
    old_id = getattr(entity, "condicaster_crag_id", None)
    if old_id and old_id != new_id and _link_count(old_id) <= 1:
        return False
    return True


def _link_count(crag_id: int) -> int:
    total = 0
    for model in (Crag, Sector, Area):
        total += model.query.filter(model.condicaster_crag_id == crag_id).count()
    return total


def _linked_entries() -> list[dict]:
    from sqlalchemy.orm import joinedload

    entries = []
    for crag in Crag.query.filter(Crag.condicaster_crag_id.isnot(None)).all():
        entries.append(
            _quota_entry(
                "crag",
                crag.name,
                crag.slug,
                crag,
                None,
                None,
                crag.condicaster_crag_id,
                crag.condicaster_crag_name,
            )
        )
    sectors = Sector.query.options(joinedload(Sector.crag)).filter(Sector.condicaster_crag_id.isnot(None)).all()
    for sector in sectors:
        entries.append(
            _quota_entry(
                "sector",
                sector.name,
                sector.slug,
                sector.crag,
                sector,
                None,
                sector.condicaster_crag_id,
                sector.condicaster_crag_name,
            )
        )
    areas = (
        Area.query.options(joinedload(Area.sector).joinedload(Sector.crag))
        .filter(Area.condicaster_crag_id.isnot(None))
        .all()
    )
    for area in areas:
        sector = area.sector
        crag = sector.crag if sector is not None else None
        entries.append(
            _quota_entry(
                "area",
                area.name,
                area.slug,
                crag,
                sector,
                area,
                area.condicaster_crag_id,
                area.condicaster_crag_name,
            )
        )
    entries.sort(
        key=lambda entry: (
            (entry["cragName"] or "").casefold(),
            {"crag": 0, "sector": 1, "area": 2}[entry["level"]],
            (entry["name"] or "").casefold(),
        )
    )
    return entries


def _quota_entry(level, name, slug, crag, sector, area, crag_id, crag_name) -> dict:
    return {
        "level": level,
        "name": name,
        "slug": slug,
        "cragSlug": crag.slug if crag is not None else "",
        "cragName": crag.name if crag is not None else "",
        "sectorSlug": sector.slug if sector is not None else None,
        "sectorName": sector.name if sector is not None else None,
        "areaSlug": area.slug if area is not None else None,
        "condicasterCragId": crag_id,
        "condicasterCragName": crag_name,
    }


_USED_KEYS = ("used", "requests", "request_count", "used_today", "requests_today")
_LIMIT_KEYS = ("limit", "daily_limit", "allowance", "quota", "max")
_REMAINING_KEYS = ("remaining", "remaining_today")


def _usage_numbers(payload: dict) -> tuple[int | None, int | None, int | None]:
    """Read used, limit, and remaining from a developer usage payload."""
    if not isinstance(payload, dict):
        return None, None, None
    sources = [payload]
    for key in ("data", "quota", "usage", "daily"):
        nested = payload.get(key)
        if isinstance(nested, dict):
            sources.append(nested)
    used = limit = remaining = None
    for source in sources:
        if used is None:
            used = _first_int(source, _USED_KEYS)
        if limit is None:
            limit = _first_int(source, _LIMIT_KEYS)
        if remaining is None:
            remaining = _first_int(source, _REMAINING_KEYS)
    if used is None and limit is not None and remaining is not None:
        used = max(0, limit - remaining)
    if limit is None and used is not None and remaining is not None:
        limit = used + remaining
    if remaining is None and limit is not None and used is not None:
        remaining = max(0, limit - used)
    return used, limit, remaining


def _first_int(payload: dict, keys: tuple[str, ...]) -> int | None:
    for key in keys:
        value = payload.get(key)
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            continue
        return max(0, int(value))
    return None


def _refresh_forecast_hourly(cache: CondicasterCache, crag_id: int, local_date: date) -> None:
    """Fetch hourly conditions for the next days, at most once every 24 hours."""
    if _forecast_hourly_is_fresh(cache):
        return
    if not _quota_allows(HOURLY_FORECAST_DAYS):
        logger.info("CondiCaster hourly forecast skipped for %s: quota reserve reached.", crag_id)
        return

    collected: list[tuple[date, list]] = []
    for offset in range(1, HOURLY_FORECAST_DAYS + 1):
        day = local_date + timedelta(days=offset)
        try:
            payload = _job_request(f"/api/v1/crags/{crag_id}/conditions?date={day.isoformat()}&resolution=hourly")
        except CondicasterRateLimited:
            _store_forecast_hours(cache, collected, local_date, complete=False)
            raise
        except CondicasterError:
            break
        collected.append((day, _hours_for_date(payload.get("data") or [], day)))
        time.sleep(0.4)
        if payload.get("timezone"):
            cache.timezone = payload["timezone"]

    _store_forecast_hours(cache, collected, local_date, complete=len(collected) == HOURLY_FORECAST_DAYS)


def _store_forecast_hours(
    cache: CondicasterCache,
    collected: list[tuple[date, list]],
    local_date: date,
    complete: bool,
) -> None:
    if not collected:
        db.session.rollback()
        return
    incoming = [hour for _, hours in collected for hour in hours]
    replaced = {day.isoformat() for day, _ in collected}
    cache.hourly_json = _merged_hours(cache.hourly_json, incoming, replaced, local_date)
    if complete:
        cache.forecast_hourly_fetched_at = _utcnow()
        cache.last_error = None
    db.session.commit()


def _apply_hourly(cache: CondicasterCache, payload: dict, local_date: date) -> None:
    hours = _hours_for_date(payload.get("data") or [], local_date)
    cache.timezone = payload.get("timezone") or cache.timezone
    cache.hourly_json = _merged_hours(cache.hourly_json, hours, {local_date.isoformat()}, local_date)
    cache.hourly_date = local_date
    cache.hourly_fetched_at = _utcnow()
    cache.last_error = None
    current = _current_hour(cache.hourly_json)
    if current is None:
        cache.current_condiscore = None
        cache.current_valid_at = None
        return
    cache.current_condiscore = current.get("condiscore")
    cache.current_valid_at = _naive_utc(current.get("valid_at"))


def _current_hour(hours: list[dict]) -> dict | None:
    now = datetime.now(timezone.utc)
    current = None
    for hour in hours:
        valid_at = _aware_utc(hour.get("valid_at"))
        if valid_at is None:
            continue
        if valid_at <= now:
            current = hour
        else:
            break
    if current is None and hours:
        return hours[0]
    return current


def _hours_for_date(hours: list[dict], local_date: date) -> list[dict]:
    day = local_date.isoformat()
    stamped = []
    for hour in hours:
        if hour.get("local_date") and hour.get("local_date") != day:
            continue
        stamped.append({**hour, "local_date": day})
    return stamped


def _store_days(cache: CondicasterCache, days: list[dict], local_today: date) -> None:
    replaced = {day["local_date"] for day in days if day.get("local_date")}
    cache.daily_json = _merged_days(cache.daily_json, days, replaced, local_today)
    cache.daily_fetched_at = _utcnow()


def _days_for_date(days: list[dict], local_date: date) -> list[dict]:
    day = local_date.isoformat()
    stamped = []
    for item in days:
        if item.get("local_date") and item.get("local_date") != day:
            continue
        stamped.append({**item, "local_date": day})
    return stamped


def _trim_history(cache: CondicasterCache, local_today: date) -> bool:
    """Drop hours and day summaries older than the retained history."""
    hourly = _merged_hours(cache.hourly_json, [], set(), local_today)
    daily = _merged_days(cache.daily_json, [], set(), local_today)
    changed = hourly != (cache.hourly_json or []) or daily != (cache.daily_json or [])
    if not changed:
        return False
    cache.hourly_json = hourly
    cache.daily_json = daily
    return True


def _oldest_kept(local_today: date) -> str:
    return (local_today - timedelta(days=HISTORY_DAYS)).isoformat()


def _merged_hours(existing, incoming: list[dict], replaced_dates: set[str], local_today: date) -> list[dict]:
    """Keep the newest hourly series for today, the forecast, and the past days.

    A date in ``replaced_dates`` is swapped for ``incoming``. Older dates stay as
    last stored, which is the last refresh from when that day was today.
    """
    oldest = _oldest_kept(local_today)
    kept = []
    for hour in existing or []:
        local = hour.get("local_date")
        if not local or local < oldest or local in replaced_dates:
            continue
        kept.append(hour)
    merged = kept + list(incoming)
    merged.sort(key=lambda hour: hour.get("valid_at") or "")
    return merged


def _merged_days(existing, incoming: list[dict], replaced_dates: set[str], local_today: date) -> list[dict]:
    oldest = _oldest_kept(local_today)
    kept = []
    for day in existing or []:
        local = day.get("local_date")
        if not local or local < oldest or local in replaced_dates:
            continue
        kept.append(day)
    merged = kept + list(incoming)
    merged.sort(key=lambda day: day.get("local_date") or "")
    return merged


def _forecast_hourly_is_fresh(cache: CondicasterCache) -> bool:
    return _is_fresh(cache.forecast_hourly_fetched_at, cache.hourly_json, FORECAST_MAX_AGE)


def _daily_is_fresh(cache: CondicasterCache) -> bool:
    return _is_fresh(cache.daily_fetched_at, cache.daily_json, FORECAST_MAX_AGE)


def _is_fresh(fetched_at: datetime | None, payload, max_age: timedelta) -> bool:
    if fetched_at is None or not payload:
        return False
    return _utcnow() - fetched_at < max_age


def _in_quiet_hours(timezone_name: str | None) -> bool:
    """True from 23:00 until 05:00 in the crag's timezone."""
    if not timezone_name:
        return False
    hour = _local_now(timezone_name).hour
    return hour >= QUIET_START_HOUR or hour < QUIET_END_HOUR


def _local_now(timezone_name: str | None) -> datetime:
    aware = _utcnow().replace(tzinfo=timezone.utc)
    try:
        return aware.astimezone(ZoneInfo(timezone_name))
    except Exception:
        logger.warning("Unknown CondiCaster timezone %s", timezone_name)
        return aware


def _daily_quota_allows() -> bool:
    return _quota_allows(FORECAST_DAYS)


def _quota_allows(requests_needed: int) -> bool:
    try:
        usage = _job_request("/api/v1/developer/usage")
    except CondicasterError:
        return False
    remaining = usage.get("remaining")
    if remaining is None:
        return True
    return remaining >= requests_needed + DAILY_QUOTA_RESERVE


def _public_json(path: str):
    request = urllib.request.Request(
        f"{WEBSITE_ROOT}{path}",
        headers={"Accept": "application/json", "User-Agent": "localcrag"},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        if exc.code == 429:
            raise _rate_limited(exc) from None
        raise CondicasterError(exc.code) from None
    except (ValueError, OSError, http.client.HTTPException) as exc:
        # Timeouts, dropped connections (URLError is an OSError), or a body that is not JSON.
        logger.warning("CondiCaster website request failed: %s", type(exc).__name__)
        raise CondicasterError(0) from None


def assert_api_key_can_read_quota(api_key: str) -> None:
    """Accept a key only after its developer usage can be read."""
    try:
        payload = _request("/api/v1/developer/usage", api_key=api_key)
    except CondicasterRateLimited:
        return
    except CondicasterError as exc:
        if exc.status in (401, 403):
            raise CondicasterApiKeyInvalid() from None
        raise CondicasterQuotaUnknown() from None
    used, limit, remaining = _usage_numbers(payload)
    if used is None and limit is None and remaining is None:
        raise CondicasterApiKeyInvalid()


def _request(path: str, api_key: str | None = None) -> dict:
    # The key stays in a local named `api_key`, which Sentry's scrubber redacts by name.
    # Errors are raised `from None` so no urllib or http.client frame, whose locals and
    # messages can hold the Authorization header, is attached to the reported exception.
    if api_key is None:
        api_key = _api_key()
    try:
        request = urllib.request.Request(
            f"{API_ROOT}{path}",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Accept": "application/json",
                "User-Agent": "localcrag",
            },
        )
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        if exc.code == 429:
            raise _rate_limited(exc) from None
        raise CondicasterError(exc.code) from None
    except (ValueError, OSError, http.client.HTTPException) as exc:
        # Timeouts, dropped connections, a body that is not JSON, or a key that is not a valid header value.
        # Only the error type is logged: the message can quote the Authorization header.
        logger.warning("CondiCaster request failed: %s", type(exc).__name__)
        raise CondicasterError(0) from None


def _job_request(path: str) -> dict:
    """Fetch for the refresh job, waiting out a short CondiCaster 429."""
    for attempt in range(_RATE_LIMIT_RETRIES + 1):
        try:
            return _request(path)
        except CondicasterRateLimited as exc:
            wait = _RATE_LIMIT_DEFAULT_WAIT if exc.retry_after is None else exc.retry_after
            if wait > _RATE_LIMIT_WAIT_CAP or attempt == _RATE_LIMIT_RETRIES:
                raise
            logger.info(
                "CondiCaster rate limit. Waiting %s seconds before retrying.",
                round(wait, 1),
            )
            time.sleep(wait)
    raise CondicasterRateLimited()


def _rate_limited(exc: urllib.error.HTTPError) -> CondicasterRateLimited:
    return CondicasterRateLimited(_retry_after_seconds(exc.headers))


def _retry_after_seconds(headers) -> float | None:
    """Seconds from a Retry-After delay or HTTP date. None when it is absent or unreadable."""
    if headers is None:
        return None
    raw = headers.get("Retry-After")
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    try:
        return max(0.0, float(text))
    except ValueError:
        pass
    try:
        when = parsedate_to_datetime(text)
    except (TypeError, ValueError, OSError):
        return None
    if when is None:
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=timezone.utc)
    return max(0.0, (when - datetime.now(timezone.utc)).total_seconds())


def _api_key() -> str:
    from models.instance_settings import InstanceSettings

    settings = InstanceSettings.return_it()
    if settings is None:
        return ""
    return (settings.condicaster_api_key or "").strip()


def _local_today(timezone_name: str | None) -> date:
    return _as_local_date(_utcnow(), timezone_name)


def _as_local_date(value: datetime, timezone_name: str | None) -> date:
    aware = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if timezone_name:
        try:
            return aware.astimezone(ZoneInfo(timezone_name)).date()
        except Exception:
            logger.warning("Unknown CondiCaster timezone %s", timezone_name)
    return aware.astimezone(timezone.utc).date()


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _aware_utc(value: str | None) -> datetime | None:
    if not value:
        return None
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _naive_utc(value: str | None) -> datetime | None:
    parsed = _aware_utc(value)
    if parsed is None:
        return None
    return parsed.replace(tzinfo=None)


def _iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
