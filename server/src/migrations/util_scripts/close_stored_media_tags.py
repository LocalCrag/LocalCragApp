"""Repair editor HTML that was stored with `iframe` and `video` left open."""

import html
import re

from util.suggestion_html import restrict_suggestion_html

_FRAME_TAG = re.compile(r"<iframe\b[^>]*>", re.IGNORECASE)
_FRAME_END = re.compile(r"</iframe\s*>", re.IGNORECASE)
# Markup that was read as frame content and stored as escaped text, once per save.
_ESCAPED_END_TAG = re.compile(r"&(?:amp;)*lt;/")
_END_TAGS = re.compile(r"(?:</[a-zA-Z0-9]+>)*")


def close_stored_media_tags(value):
    """Return the HTML with every frame and video closed and the text after it restored."""
    if not value or not isinstance(value, str):
        return value
    return restrict_suggestion_html(_unescape_swallowed_tail(value))


def _unescape_swallowed_tail(value: str) -> str:
    """Undo the escaping of the markup behind the first frame that has no end tag.

    A save of such a field read everything behind the frame as text. It stored that
    text escaped and appended the end tags of the elements still open. Each further
    save added one more layer. Anything that does not have exactly this shape is
    returned unchanged.
    """
    frame = _FRAME_TAG.search(value)
    if frame is None or _FRAME_END.search(value, frame.end()) is not None:
        return value
    end = frame.end()
    head, tail = value[:end], value[end:]
    while _ESCAPED_END_TAG.match(tail):
        escaped, bracket, appended = tail.partition("<")
        if _END_TAGS.fullmatch(bracket + appended) is None:
            return value
        tail = html.unescape(escaped)
    return head + tail
