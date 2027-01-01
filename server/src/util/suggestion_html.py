"""Allowlist for HTML stored from the editor.

Every saved field, including moderator edits, is reduced to the tags the editor
produces. `sanitize_wysiwyg_html` runs this as the last step that shapes markup:
no string-level rewriting may run on its output, because a regex over serialized
HTML cannot tell attribute values from text and can move text into a tag.
"""

import html
import re
from html.parser import HTMLParser
from urllib.parse import unquote, urlparse

from util.videos import embed_src_for_url

_HTML_TAG = re.compile(r"</?[a-zA-Z]")
_UUID = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)
_MENTION_TYPES = {"line", "area", "sector", "crag", "user", "rock_explorer_feature"}
_PASS_THROUGH = {"p", "strong", "b", "em", "i", "u", "s", "span", "ul", "ol", "li", "blockquote"}
_VOID = {"br", "img"}
# Emitted as an empty element with its end tag. An `iframe` or `video` left open
# makes a browser swallow the markup that follows it.
_CLOSED_EMPTY = {"iframe", "video"}
_DROP_WITH_CONTENT = {"script", "style", "noscript", "template", "svg", "math", "object", "embed", "form"}
_CLASSES = {
    "lc-wysiwyg-link",
    "lc-mention",
    "lc-wysiwyg-bold",
    "lc-wysiwyg-italic",
    "lc-wysiwyg-underline",
    "lc-wysiwyg-li",
    "lc-wysiwyg-ol",
    "lc-wysiwyg-ul",
}
_COLOR = re.compile(
    r"^(?:#[0-9a-fA-F]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)"
    r"|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\)|[a-zA-Z]{3,20})$"
)
_ALIGN = {"left", "right", "center", "justify", "start", "end"}
_WIDTH = re.compile(r"^(?:\d{1,4}px|100%)$")
# Scripts and same-origin so the player runs. No top navigation, so the frame cannot replace this page.
_IFRAME_SANDBOX = "allow-scripts allow-same-origin allow-popups allow-presentation"
# Object key below the storage base URL: uploads are stored as `<uuid>.<ext>` and `<uuid>_<size>.<ext>`.
_STORAGE_KEY = re.compile(r"[A-Za-z0-9_-][A-Za-z0-9._-]*(?:/[A-Za-z0-9_-][A-Za-z0-9._-]*)*")


def restrict_suggestion_html(value, storage_prefixes=None):
    """Drop markup the editor does not produce.

    With `storage_prefixes`, `img` and `video` sources must start with one of these
    prefixes (the app's own storage). Without it, any http(s) source is kept.
    Sources under `/api/` are always dropped.
    """
    if not value or not isinstance(value, str):
        return value
    if _HTML_TAG.search(value) is None:
        return value
    return _SuggestionSanitizer(storage_prefixes).feed_text(value)


class _SuggestionSanitizer(HTMLParser):
    def __init__(self, storage_prefixes=None):
        super().__init__(convert_charrefs=True)
        self.storage_prefixes = tuple(storage_prefixes) if storage_prefixes is not None else None
        self.parts: list[str] = []
        self.open_tags: list[str] = []
        self.drop = 0
        self.button: dict[str, str] | None = None
        self.button_text: list[str] = []

    def feed_text(self, value: str) -> str:
        self.feed(value.replace("\x00", ""))
        self.close()
        while self.open_tags:
            self.parts.append(f"</{self.open_tags.pop()}>")
        return "".join(self.parts)

    def set_cdata_mode(self, elem, *args, **kwargs):
        # Newer Python versions read `iframe` content as raw text up to `</iframe>`.
        # Stored frames written without an end tag would then turn the rest of the
        # text into frame content. Every tag is rebuilt from the allowlist here, so
        # the content is parsed as markup instead.
        if elem == "iframe":
            return
        super().set_cdata_mode(elem, *args, **kwargs)

    def handle_starttag(self, tag, attrs):
        self._start(tag, attrs, void=False)

    def handle_startendtag(self, tag, attrs):
        self._start(tag, attrs, void=True)

    def _start(self, tag, attrs, void: bool):
        tag = tag.lower()
        if self.drop:
            if tag in _DROP_WITH_CONTENT and not void:
                self.drop += 1
            return
        if tag in _DROP_WITH_CONTENT:
            if not void:
                self.drop += 1
            return
        if self.button is not None:
            return
        attributes = {name.lower(): value or "" for name, value in attrs}
        if tag == "button":
            self.button = attributes
            self.button_text = []
            return
        if tag == "a":
            rendered = _anchor_attributes(attributes)
            if rendered is None:
                return
            self._open(tag, rendered)
            return
        if tag == "br":
            self.parts.append("<br>")
            return
        if tag in {"img", "iframe", "video"}:
            rendered = _media_tag(tag, attributes, self.storage_prefixes)
            if rendered:
                self.parts.append(rendered)
            return
        if tag in _PASS_THROUGH:
            self._open(tag, _common_attributes(tag, attributes))

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag in _DROP_WITH_CONTENT and self.drop:
            self.drop -= 1
            return
        if self.drop or tag in _VOID or tag in _CLOSED_EMPTY:
            return
        if tag == "button" and self.button is not None:
            self.parts.append(_mention_or_text(self.button, "".join(self.button_text)))
            self.button = None
            self.button_text = []
            return
        if tag not in self.open_tags:
            return
        while self.open_tags:
            open_tag = self.open_tags.pop()
            self.parts.append(f"</{open_tag}>")
            if open_tag == tag:
                break

    def handle_data(self, data):
        if self.drop or not data:
            return
        if self.button is not None:
            self.button_text.append(data)
            return
        self.parts.append(html.escape(data))

    def _open(self, tag: str, attributes: str):
        self.parts.append(f"<{tag}{attributes}>")
        self.open_tags.append(tag)


def _common_attributes(tag: str, attributes: dict[str, str]) -> str:
    pieces = []
    classes = _classes(attributes.get("class", ""))
    if classes:
        pieces.append(f' class="{classes}"')
    style = _style(attributes.get("style", ""), tag)
    if style:
        pieces.append(f' style="{html.escape(style, quote=True)}"')
    return "".join(pieces)


def _anchor_attributes(attributes: dict[str, str]) -> str | None:
    href = _link_href(attributes.get("href", ""))
    if href is None:
        return None
    return f'{_common_attributes("a", attributes)} href="{html.escape(href, quote=True)}"'


def _media_tag(tag: str, attributes: dict[str, str], storage_prefixes: tuple[str, ...] | None) -> str | None:
    raw_src = attributes.get("src", "").strip()
    if tag == "iframe":
        src = embed_src_for_url(raw_src)
        if src is None:
            return None
    else:
        src = _image_src(raw_src) if tag == "img" else _http_url(raw_src)
        if src is None or _targets_api(src):
            return None
        if storage_prefixes is not None and not _from_storage(src, storage_prefixes):
            return None
    pieces = [f' src="{html.escape(src, quote=True)}"']
    if tag == "iframe":
        pieces.append(f' sandbox="{_IFRAME_SANDBOX}"')
    alt = attributes.get("alt", "").replace("\x00", "").strip()
    if tag == "img" and alt:
        pieces.append(f' alt="{html.escape(alt, quote=True)}"')
    width = attributes.get("width", "").strip()
    if width.isdigit() and len(width) <= 4:
        pieces.append(f' width="{width}"')
    style = _style(attributes.get("style", ""), tag)
    if style:
        pieces.append(f' style="{html.escape(style, quote=True)}"')
    if tag == "video":
        if "controls" in attributes:
            pieces.append(" controls")
        if "playsinline" in attributes:
            pieces.append(" playsinline")
    if tag == "iframe" and "allowfullscreen" in attributes:
        pieces.append(' allow="fullscreen"')
        pieces.append(" allowfullscreen")
    rendered = f"<{tag}{''.join(pieces)}>"
    return f"{rendered}</{tag}>" if tag in _CLOSED_EMPTY else rendered


def _classes(value: str) -> str:
    kept = [token for token in value.split() if token in _CLASSES]
    return " ".join(kept)


def _style(value: str, tag: str) -> str:
    if not value or any(token in value.lower() for token in ("url(", "expression", "!", "\\", "/*")):
        return ""
    kept = []
    for declaration in value.split(";"):
        declaration = declaration.strip()
        if not declaration or ":" not in declaration:
            continue
        name, raw_value = declaration.split(":", 1)
        name = name.strip().lower()
        raw_value = raw_value.strip()
        if _style_value_allowed(tag, name, raw_value):
            kept.append(f"{name}: {raw_value}")
    style = "; ".join(kept)
    if style and value.strip().endswith(";"):
        style += ";"
    return style


def _style_value_allowed(tag: str, name: str, value: str) -> bool:
    if name == "color" and tag in {"p", "span", "strong", "b", "em", "i", "u", "s", "a", "li"}:
        return _COLOR.fullmatch(value) is not None
    if name == "text-align" and tag in {"p", "li", "blockquote"}:
        return value.lower() in _ALIGN
    if name == "width" and tag in {"img", "iframe", "video"}:
        return _WIDTH.fullmatch(value.lower()) is not None
    if name == "font-weight" and tag == "span":
        return value.lower() in {"bold", "700"}
    if name == "font-style" and tag == "span":
        return value.lower() == "italic"
    if name == "text-decoration" and tag == "span":
        return value.lower() == "underline"
    return False


def _has_space_or_control(value: str) -> bool:
    """True when the URL contains whitespace or control characters.

    The client editor stores `URL.href`, which percent-encodes these, so a raw one
    only comes from hand-written markup.
    """
    return any(char.isspace() or ord(char) < 0x20 or 0x7F <= ord(char) <= 0x9F for char in value)


def _link_href(value: str) -> str | None:
    href = value.strip()
    if _has_space_or_control(href):
        return None
    if href.startswith("/") and not href.startswith("//") and "\\" not in href:
        return href
    return _http_url(href)


def _image_src(value: str) -> str | None:
    src = value.strip()
    if _has_space_or_control(src):
        return None
    if src.startswith("{{BUCKET_PLACEHOLDER}}/") and ".." not in src and "\\" not in src:
        return src
    return _http_url(src)


def _targets_api(src: str) -> bool:
    """True when the URL path resolves to `/api/...` on whatever host it names.

    A browser loading such a source sends the viewer's cookies to the API when the
    host is this app. The path is decoded and its dot segments resolved first, as
    the browser would.
    """
    segments: list[str] = []
    for segment in unquote(urlparse(src).path).split("/"):
        if segment in {"", "."}:
            continue
        if segment == "..":
            if segments:
                segments.pop()
            continue
        segments.append(segment)
    return bool(segments) and segments[0].lower() == "api"


def _from_storage(src: str, prefixes: tuple[str, ...]) -> bool:
    return any(
        src.startswith(prefix) and _STORAGE_KEY.fullmatch(src.removeprefix(prefix)) is not None for prefix in prefixes
    )


def _http_url(value: str) -> str | None:
    url = value.strip()
    if not url or _has_space_or_control(url) or "\\" in url:
        return None
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
        return None
    return url


def _mention_or_text(attributes: dict[str, str], label: str) -> str:
    mention_type = attributes.get("data-mention-type", "").strip().lower()
    mention_id = attributes.get("data-mention-id", "").strip()
    text = " ".join(label.split())
    if mention_type not in _MENTION_TYPES or _UUID.fullmatch(mention_id) is None or not text:
        return html.escape(text)
    return (
        '<button type="button" class="lc-wysiwyg-link lc-mention" '
        f'data-mention-type="{html.escape(mention_type, quote=True)}" '
        f'data-mention-id="{html.escape(mention_id, quote=True)}">'
        f"{html.escape(text)}</button>"
    )
