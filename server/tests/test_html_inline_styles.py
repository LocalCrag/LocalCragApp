from html.parser import HTMLParser

import pytest

from util.html_inline_styles import (
    replace_wysiwyg_headings_and_font_size,
    sanitize_wysiwyg_html,
    strip_wysiwyg_inline_colors,
)


def test_keep_text_color_style():
    html = '<p><span style="color: rgb(230, 0, 0);">Hello</span></p>'
    assert strip_wysiwyg_inline_colors(html) == html


def test_strip_background_color_keeps_other_styles():
    html = '<span style="background-color: yellow; font-weight: bold;">x</span>'
    assert strip_wysiwyg_inline_colors(html) == '<span style="font-weight: bold">x</span>'


def test_strip_font_color_attribute():
    html = '<font color="#ff0000">Alert</font>'
    assert strip_wysiwyg_inline_colors(html) == "Alert"


def test_unchanged_without_colors():
    html = '<p class="wysiwyg-content"><strong>Bold</strong></p>'
    assert strip_wysiwyg_inline_colors(html) == html


def test_sanitize_wysiwyg_html_keeps_text_color(monkeypatch):
    monkeypatch.setattr(
        "util.bucket_placeholders.get_bucket_placeholders",
        lambda: ("{{BUCKET_PLACEHOLDER}}", "{{BUCKET_PLACEHOLDER}}"),
    )
    html = '<p style="color: #333">Text</p>'
    assert sanitize_wysiwyg_html(html) == html


def test_headings_become_paragraphs_and_font_size_is_removed():
    html = '<h2 style="font-size: 32px; text-align: center">Title</h2><p style="color: red; font-size: 14px">Hi</p>'
    assert (
        replace_wysiwyg_headings_and_font_size(html)
        == '<p style="text-align: center"><strong>Title</strong></p><p style="color: red">Hi</p>'
    )


def test_font_shorthand_and_font_size_attribute_are_removed():
    html = '<p style="font: 16px Arial; font-weight: bold">A</p><font size="5">Big</font>'
    assert replace_wysiwyg_headings_and_font_size(html) == '<p style="font-weight: bold">A</p>Big'


def test_heading_and_font_size_cleanup_leaves_other_html_unchanged():
    html = '<p style="text-align: left"><strong>Hello</strong></p>'
    assert replace_wysiwyg_headings_and_font_size(html) is html


def test_sanitize_wysiwyg_html_replaces_bucket_urls(monkeypatch):
    bucket_url = "https://cdn.example.com/my-bucket"
    monkeypatch.setattr(
        "util.bucket_placeholders.get_bucket_placeholders",
        lambda: ("{{BUCKET_PLACEHOLDER}}", bucket_url),
    )
    html = f'<p><img src="{bucket_url}/uploads/foo.jpg"></p>'
    assert sanitize_wysiwyg_html(html) == '<p><img src="{{BUCKET_PLACEHOLDER}}/uploads/foo.jpg"></p>'


class _AttributeCollector(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tags: list[tuple[str, dict[str, str]]] = []

    def handle_starttag(self, tag, attrs):
        self.tags.append((tag, {name: value or "" for name, value in attrs}))

    handle_startendtag = handle_starttag


def _parsed_tags(html: str) -> list[tuple[str, dict[str, str]]]:
    collector = _AttributeCollector()
    collector.feed(html)
    collector.close()
    return collector.tags


def _assert_no_injected_attributes(html: str):
    for tag, attributes in _parsed_tags(html):
        assert not [name for name in attributes if name.startswith("on")], (tag, attributes)
        for name in ("href", "src"):
            assert not any(char.isspace() for char in attributes.get(name, "")), (tag, attributes)
        if tag == "a":
            assert set(attributes) <= {"href", "class", "style"}, attributes


_HANDLER = "onmouseover=alert(document.domain)//"


@pytest.mark.parametrize(
    "html",
    [
        f'<p><a href="http://a.b/ style=">x;a:b {_HANDLER};background:x;<img src="http://x.y/z">HOVER</a></p>',
        f"<p><a href='http://a.b/ style='>x;a:b {_HANDLER};background:x;<img src='http://x.y/z'>HOVER</a></p>",
        f'<p><a href="http://a.b/ style=">x;a:b {_HANDLER};background-color:x;<img src="http://x.y/z">H</a></p>',
        f'<p><img src="http://a.b/ style=">x;a:b {_HANDLER};background:x;<img src="http://x.y/z"></p>',
        f'<p><img src="http://a.b/x.png" alt="a style=">x;a:b {_HANDLER};background:x;<img src="http://x.y/z"></p>',
        f'<p><a href="/line style=">x;a:b {_HANDLER};background:x;<img src="http://x.y/z">H</a></p>',
        f'<p><a href="http://a.b/" title=" style=">x;a:b {_HANDLER};background:x;<img src="http://x.y/z">H</a></p>',
    ],
)
def test_sanitize_wysiwyg_html_cannot_move_text_into_a_tag(monkeypatch, html):
    monkeypatch.setattr(
        "util.bucket_placeholders.get_bucket_placeholders",
        lambda: ("{{BUCKET_PLACEHOLDER}}", "{{BUCKET_PLACEHOLDER}}"),
    )
    cleaned = sanitize_wysiwyg_html(html)
    _assert_no_injected_attributes(cleaned)
    assert sanitize_wysiwyg_html(cleaned) == cleaned


def test_sanitize_wysiwyg_html_drops_pasted_background_and_font_markup(monkeypatch):
    monkeypatch.setattr(
        "util.bucket_placeholders.get_bucket_placeholders",
        lambda: ("{{BUCKET_PLACEHOLDER}}", "{{BUCKET_PLACEHOLDER}}"),
    )
    html = (
        '<p style="background-color: yellow; color: red; font-size: 20px">A</p>'
        '<span style="background: #fff; font-weight: bold">B</span>'
        '<font color="#ff0000" size="5">C</font>'
    )
    assert sanitize_wysiwyg_html(html) == '<p style="color: red">A</p><span style="font-weight: bold">B</span>C'
