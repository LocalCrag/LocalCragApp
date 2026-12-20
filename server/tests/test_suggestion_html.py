from util.html_inline_styles import sanitize_wysiwyg_html
from util.suggestion_html import restrict_suggestion_html

_MENTION = (
    '<button type="button" class="lc-wysiwyg-link lc-mention" '
    'data-mention-type="line" data-mention-id="43935b63-cec7-4f93-b566-94c535d7068a">The Vessel</button>'
)


def test_suggestion_html_keeps_editor_markup():
    html = '<p>See <strong>this</strong> <a href="https://example.com/topo">topo</a></p>'
    assert restrict_suggestion_html(html) == html


def test_suggestion_html_keeps_a_mention_and_drops_a_script():
    cleaned = restrict_suggestion_html(f"<p>See {_MENTION}</p><script>alert(1)</script>")
    assert cleaned == f"<p>See {_MENTION}</p>"
    assert "script" not in cleaned
    assert "alert" not in cleaned


def test_suggestion_html_drops_event_handlers_and_script_urls():
    cleaned = restrict_suggestion_html(
        '<p onclick="alert(1)">Hi</p><a href="javascript:alert(1)">x</a>'
        '<img src="https://cdn.example.com/a.png" onerror="alert(1)">'
    )
    assert cleaned == '<p>Hi</p>x<img src="https://cdn.example.com/a.png">'
    assert "onerror" not in cleaned
    assert "javascript:" not in cleaned


def test_suggestion_html_keeps_a_known_video_and_drops_other_frames():
    kept = restrict_suggestion_html('<iframe src="https://www.youtube.com/embed/abcdefghijk" allowfullscreen></iframe>')
    assert kept == (
        '<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk" '
        'sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" '
        'allow="fullscreen" allowfullscreen>'
    )
    assert restrict_suggestion_html('<iframe src="https://evil.example/embed"></iframe>') == ""
    confused = "https://evil.com\\@www.youtube.com/embed/abcdefghijk"
    assert restrict_suggestion_html(f'<iframe src="{confused}"></iframe>') == ""
    assert (
        restrict_suggestion_html('<iframe src="https://www.youtube.com/watch?v=abcdefghijk&start=83"></iframe>')
        == '<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk?start=83" '
        'sandbox="allow-scripts allow-same-origin allow-popups allow-presentation">'
    )


def test_saved_html_drops_event_handlers_for_every_author(monkeypatch):
    monkeypatch.setattr(
        "util.bucket_placeholders.get_bucket_placeholders",
        lambda: ("{{BUCKET_PLACEHOLDER}}", "{{BUCKET_PLACEHOLDER}}"),
    )
    assert sanitize_wysiwyg_html('<p onclick="alert(1)">Hi</p>') == "<p>Hi</p>"


def test_suggestion_html_drops_urls_with_whitespace_or_control_characters():
    for url in (
        "http://a.b/ style=",
        "http://a.b/\tx",
        "http://a.b/\nx",
        "http://a.b/\x7fx",
        "http://a.b/\u00a0x",
        "/line x",
        "http://a.b\\@c.d/",
    ):
        assert restrict_suggestion_html(f'<p><a href="{url}">x</a></p>') == "<p>x</p>", url
        assert restrict_suggestion_html(f'<p><img src="{url}"></p>') == "<p></p>", url
    assert restrict_suggestion_html('<p><img src="{{BUCKET_PLACEHOLDER}}/a b.png"></p>') == "<p></p>"


def test_suggestion_html_keeps_percent_encoded_urls():
    html = '<p><a href="https://example.com/a%20b?q=x%20y">x</a><img src="https://example.com/a%20b.png"></p>'
    assert restrict_suggestion_html(html) == html
