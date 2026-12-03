"""Keep comment text and mention buttons. Drop every other kind of markup."""

import html
import re
from html.parser import HTMLParser

_HTML_TAG = re.compile(r"</?[a-zA-Z]")
_UUID = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)
_MENTION_TYPES = {
    "line",
    "area",
    "sector",
    "crag",
    "user",
    "rock_explorer_feature",
}
_IGNORED_TAGS = {"script", "style"}


def sanitize_comment_message(message: str | None) -> str:
    """Return comment text safe to store and render.

    Plain comments stay plain text. Editor HTML keeps paragraphs, line breaks,
    and mention buttons. Bold, links, images, and scripts are removed.
    """
    if not message:
        return ""
    text = message.strip()
    if not text or _HTML_TAG.search(text) is None:
        return text
    cleaned = _CommentSanitizer().feed_text(text).strip()
    if not _visible_text(cleaned):
        return ""
    return cleaned


def comment_plain_text(message: str | None) -> str:
    """Comment text without tags, for mail and other plain contexts."""
    if not message:
        return ""
    if _HTML_TAG.search(message) is None:
        return " ".join(message.split())
    return " ".join(_visible_text(message).split())


def _visible_text(value: str) -> str:
    without_tags = re.sub(r"<[^>]+>", " ", value)
    return html.unescape(without_tags).strip()


class _CommentSanitizer(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.ignore = 0
        self.paragraphs = 0
        self.button: dict[str, str] | None = None
        self.button_text: list[str] = []

    def feed_text(self, value: str) -> str:
        self.feed(value)
        self.close()
        while self.paragraphs:
            self.parts.append("</p>")
            self.paragraphs -= 1
        return "".join(self.parts)

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if tag in _IGNORED_TAGS:
            self.ignore += 1
            return
        if self.ignore or self.button is not None:
            return
        if tag == "br":
            self.parts.append("<br>")
            return
        if tag == "p":
            self.parts.append("<p>")
            self.paragraphs += 1
            return
        if tag == "button":
            self.button = {name.lower(): value or "" for name, value in attrs}
            self.button_text = []

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag in _IGNORED_TAGS and self.ignore:
            self.ignore -= 1
            return
        if self.ignore:
            return
        if tag == "button" and self.button is not None:
            self.parts.append(_mention_or_text(self.button, "".join(self.button_text)))
            self.button = None
            self.button_text = []
            return
        if tag == "p" and self.paragraphs:
            self.parts.append("</p>")
            self.paragraphs -= 1

    def handle_data(self, data):
        if self.ignore or not data:
            return
        if self.button is not None:
            self.button_text.append(data)
            return
        self.parts.append(html.escape(data))

    def handle_entityref(self, name):
        self.handle_data(f"&{name};")

    def handle_charref(self, name):
        self.handle_data(f"&#{name};")


def _mention_or_text(attrs: dict[str, str], label: str) -> str:
    mention_type = attrs.get("data-mention-type", "").strip().lower()
    mention_id = attrs.get("data-mention-id", "").strip()
    text = " ".join(label.split())
    if mention_type not in _MENTION_TYPES or _UUID.fullmatch(mention_id) is None or not text:
        return html.escape(text)
    return (
        '<button type="button" class="lc-wysiwyg-link lc-mention" '
        f'data-mention-type="{html.escape(mention_type, quote=True)}" '
        f'data-mention-id="{html.escape(mention_id, quote=True)}">'
        f"{html.escape(text)}</button>"
    )
