"""Extract GPS coordinates from Pillow image EXIF data."""

from __future__ import annotations

from typing import Optional, Tuple

from PIL.ExifTags import IFD


def _direction(ref) -> str:
    if ref is None:
        return ""
    if isinstance(ref, bytes):
        ref = ref.decode("ascii", "ignore")
    text = str(ref).strip("\x00 ").upper()
    return text[:1]


def _component(value) -> Optional[float]:
    try:
        if isinstance(value, tuple) and len(value) == 2:
            denominator = float(value[1])
            if denominator == 0:
                return None
            number = float(value[0]) / denominator
        else:
            number = float(value)
    except (TypeError, ValueError, IndexError, ZeroDivisionError):
        return None
    if number != number or number in (float("inf"), float("-inf")):
        return None
    return number


def _dms_to_decimal(dms, ref) -> Optional[float]:
    try:
        degrees = _component(dms[0])
        minutes = _component(dms[1])
        seconds = _component(dms[2])
    except (TypeError, IndexError):
        return None
    if degrees is None or minutes is None or seconds is None:
        return None
    decimal = degrees + minutes / 60.0 + seconds / 3600.0
    if _direction(ref) in ("S", "W"):
        decimal = -decimal
    return decimal


def _gps_ifd(exif):
    # Pillow 11 names this GPSInfo. Older releases used GPS.
    marker = getattr(IFD, "GPSInfo", None)
    if marker is None:
        marker = getattr(IFD, "GPS", None)
    if marker is None:
        return None
    return exif.get_ifd(marker)


def extract_gps_from_image(img) -> Tuple[Optional[float], Optional[float]]:
    """
    Reads lat/lng from image EXIF GPS IFD.

    Must be called before the image is re-encoded without EXIF (e.g. before
    ImageOps.exif_transpose + save), otherwise GPS metadata is lost.
    """
    try:
        exif = img.getexif()
        if not exif:
            return None, None
        gps = _gps_ifd(exif)
        if not gps:
            return None, None
        lat = _dms_to_decimal(gps.get(2), gps.get(1))
        lng = _dms_to_decimal(gps.get(4), gps.get(3))
        if lat is None or lng is None:
            return None, None
        if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
            return None, None
        return lat, lng
    except Exception:
        return None, None
