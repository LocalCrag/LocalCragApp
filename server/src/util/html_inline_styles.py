"""Helpers for normalizing HTML produced by WYSIWYG editors."""

import re
from typing import Optional

from flask import has_request_context

from util.bucket_placeholders import (
    replace_live_bucket_urls_with_placeholder,
    storage_url_prefixes,
)

_STYLE_ATTR_RE = re.compile(
    r'\sstyle=(["\'])(.*?)\1',
    re.IGNORECASE | re.DOTALL,
)
_COLOR_ATTR_RE = re.compile(
    r'\scolor=(["\'])[^"\']*\1',
    re.IGNORECASE,
)
_FONT_OPEN_RE = re.compile(r"<font\b[^>]*>", re.IGNORECASE)
_FONT_CLOSE_RE = re.compile(r"</font>", re.IGNORECASE)

_COLOR_STYLE_NAMES = frozenset({"background-color", "background"})
_FONT_SIZE_STYLE_NAMES = frozenset({"font-size", "font"})
_HEADING_PAIR_RE = re.compile(
    r"<h([1-6])(\s[^>]*)?>(.*?)</h\1\s*>",
    re.IGNORECASE | re.DOTALL,
)
_FONT_PAIR_RE = re.compile(
    r"<font\b([^>]*)>((?:(?!</?font\b).)*)</font>",
    re.IGNORECASE | re.DOTALL,
)
_FONT_SIZE_ATTR_RE = re.compile(
    r"""\ssize\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)""",
    re.IGNORECASE,
)
_FONT_SIZE_HINT_RE = re.compile(
    r"font-size\s*:|\bfont\s*:|<h[1-6]\b|<font\b",
    re.IGNORECASE,
)


def _clean_style_value(style: str) -> str | None:
    """Return a cleaned style, or None when nothing was removed."""
    cleaned, removed = _strip_named_styles(style, _COLOR_STYLE_NAMES)
    if not removed:
        return None
    return cleaned


def strip_wysiwyg_inline_colors(html: Optional[str]) -> Optional[str]:
    """
    Remove pasted background colors from HTML.

    Text color and other inline styles (alignment, font-weight) are kept.
    Regex-based and not a sanitizer: run it only before `sanitize_wysiwyg_html`
    (as the f9a2b3c4d5e6 data migration does), never on its output.
    """
    if not html:
        return html

    def _replace_style(match: re.Match[str]) -> str:
        quote = match.group(1)
        cleaned = _clean_style_value(match.group(2))
        if cleaned is None:
            return match.group(0)
        if not cleaned:
            return ""
        return f" style={quote}{cleaned}{quote}"

    result = _STYLE_ATTR_RE.sub(_replace_style, html)
    result = _COLOR_ATTR_RE.sub("", result)
    result = _FONT_OPEN_RE.sub("", result)
    result = _FONT_CLOSE_RE.sub("", result)
    return result


def replace_wysiwyg_headings_and_font_size(html: Optional[str]) -> Optional[str]:
    """
    Turn headings into bold paragraphs and drop font-size styling.

    `font-size`, the `font` shorthand, and the `<font size>` attribute are
    removed. Other inline styles, including text color and alignment, stay.
    Regex-based and not a sanitizer: never run it on `sanitize_wysiwyg_html` output.
    """
    if not html or _FONT_SIZE_HINT_RE.search(html) is None:
        return html

    def _replace_style(match: re.Match[str]) -> str:
        quote = match.group(1)
        cleaned, removed = _strip_named_styles(match.group(2), _FONT_SIZE_STYLE_NAMES)
        if not removed:
            return match.group(0)
        if not cleaned:
            return ""
        return f" style={quote}{cleaned}{quote}"

    def _replace_font(match: re.Match[str]) -> str:
        attrs = _FONT_SIZE_ATTR_RE.sub("", match.group(1))
        inner = match.group(2)
        if attrs == match.group(1):
            return match.group(0)
        if not attrs.strip():
            return inner
        return f"<font{attrs}>{inner}</font>"

    def _replace_heading(match: re.Match[str]) -> str:
        attrs = match.group(2) or ""
        inner = match.group(3)
        if inner.strip():
            inner = f"<strong>{inner}</strong>"
        return f"<p{attrs}>{inner}</p>"

    result = _STYLE_ATTR_RE.sub(_replace_style, html)
    result = _HEADING_PAIR_RE.sub(_replace_heading, result)
    previous = None
    while previous != result:
        previous = result
        result = _FONT_PAIR_RE.sub(_replace_font, result)
    return result


def _strip_named_styles(style: str, names: frozenset[str]) -> tuple[str, bool]:
    kept = []
    removed = False
    for declaration in style.split(";"):
        declaration = declaration.strip()
        if not declaration or ":" not in declaration:
            continue
        name, _value = declaration.split(":", 1)
        if name.strip().lower() in names:
            removed = True
            continue
        kept.append(declaration)
    return "; ".join(kept), removed


def sanitize_wysiwyg_html(html: Optional[str], allow_external_media: Optional[bool] = None) -> Optional[str]:
    """Reduce editor markup to the allowlist before persistence.

    The parser-based allowlist already drops `background`/`background-color`,
    `font-size`, the `color` attribute, `<font>` and headings, so the string-level
    helpers in this module must not run on its output: their regexes do not know
    tag boundaries and could turn text into attributes.

    `allow_external_media` keeps `img` and `video` sources from other hosts. When it
    is None, only moderators get them during a request; other authors may only embed
    files from the app's own storage. Code outside a request counts as trusted.
    """
    from util.suggestion_html import restrict_suggestion_html

    if allow_external_media is None:
        allow_external_media = _author_may_embed_external_media()
    storage_prefixes = None if allow_external_media else storage_url_prefixes()
    return replace_live_bucket_urls_with_placeholder(restrict_suggestion_html(html, storage_prefixes))


def _author_may_embed_external_media() -> bool:
    if not has_request_context():
        return True
    from util.auth_session import request_user_is_moderator

    return request_user_is_moderator()
