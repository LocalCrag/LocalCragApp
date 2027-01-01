import math
import re

_NUMBER = r"(\d*\.?\d+)"
_SEP = r"\s*[,\s]\s*"
_ALPHA = rf"(?:\s*[,/]\s*{_NUMBER}%?)?"
_HEX_RE = re.compile(r"^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$")
_RGB_RE = re.compile(rf"^rgba?\(\s*{_NUMBER}{_SEP}{_NUMBER}{_SEP}{_NUMBER}{_ALPHA}\s*\)$")
_HSL_RE = re.compile(rf"^hsla?\(\s*{_NUMBER}(?:deg)?{_SEP}{_NUMBER}%{_SEP}{_NUMBER}%{_ALPHA}\s*\)$")
_HSV_RE = re.compile(rf"^hsva?\(\s*{_NUMBER}(?:deg)?{_SEP}{_NUMBER}%{_SEP}{_NUMBER}%{_ALPHA}\s*\)$")
_CMYK_RE = re.compile(rf"^cmyk\(\s*{_NUMBER}%?{_SEP}{_NUMBER}%?{_SEP}{_NUMBER}%?{_SEP}{_NUMBER}%?\s*\)$")


def _unit(value: str) -> float:
    """A percentage as a number between 0 and 1."""
    return min(1.0, float(value) / 100)


def _to_hex(red: float, green: float, blue: float) -> str:
    """Channels between 0 and 255, rounded half up like the color picker does."""
    channels = (min(255, max(0, math.floor(channel + 0.5))) for channel in (red, green, blue))
    return "#" + "".join(f"{channel:02x}" for channel in channels)


def _hsl_to_rgb(hue: float, saturation: float, lightness: float) -> tuple[float, float, float]:
    chroma = (1 - abs(2 * lightness - 1)) * saturation
    second = chroma * (1 - abs((hue / 60) % 2 - 1))
    base = lightness - chroma / 2
    sextants = (
        (chroma, second, 0),
        (second, chroma, 0),
        (0, chroma, second),
        (0, second, chroma),
        (second, 0, chroma),
        (chroma, 0, second),
    )
    red, green, blue = sextants[int(hue // 60) % 6]
    return (red + base) * 255, (green + base) * 255, (blue + base) * 255


def _hsv_to_rgb(hue: float, saturation: float, value: float) -> tuple[float, float, float]:
    sextant = math.floor(hue / 60)
    fraction = hue / 60 - sextant
    low = value * (1 - saturation)
    falling = value * (1 - fraction * saturation)
    rising = value * (1 - (1 - fraction) * saturation)
    sextants = (
        (value, rising, low),
        (falling, value, low),
        (low, value, rising),
        (low, falling, value),
        (rising, low, value),
        (value, low, falling),
    )
    red, green, blue = sextants[sextant % 6]
    return red * 255, green * 255, blue * 255


def bracket_color_to_hex(color) -> str | None:
    """
    Convert a color string of the scale form's color picker (ngx-colors) to `#rrggbb`.

    The picker could store hex with 3, 4, 6 or 8 digits, `rgb()`/`rgba()`, `hsl()`/`hsla()`, `hsv()`/`hsva()` and
    `cmyk()` with percentages. The conversion uses the picker's own formulas, so the result is the color the picker
    showed. Alpha is dropped.

    :param color: The stored color.
    :return: The color as `#rrggbb`, or None if the value is in none of these formats.
    """
    if not isinstance(color, str):
        return None
    value = color.strip().lower()

    if match := _HEX_RE.match(value):
        digits = match.group(1)
        if len(digits) <= 4:
            return "#" + "".join(digit * 2 for digit in digits[:3])
        return color.strip() if len(digits) == 6 else "#" + digits[:6]
    if match := _RGB_RE.match(value):
        return _to_hex(*(float(channel) for channel in match.group(1, 2, 3)))
    if match := _HSL_RE.match(value):
        hue, saturation, lightness = match.group(1, 2, 3)
        return _to_hex(*_hsl_to_rgb(float(hue) % 360, _unit(saturation), _unit(lightness)))
    if match := _HSV_RE.match(value):
        hue, saturation, brightness = match.group(1, 2, 3)
        return _to_hex(*_hsv_to_rgb(float(hue) % 360, _unit(saturation), _unit(brightness)))
    if match := _CMYK_RE.match(value):
        cyan, magenta, yellow, key = (_unit(part) for part in match.group(1, 2, 3, 4))
        return _to_hex(*((1 - ink) * (1 - key) * 255 for ink in (cyan, magenta, yellow)))
    return None
