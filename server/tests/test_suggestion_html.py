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
        'allow="fullscreen" allowfullscreen></iframe>'
    )
    assert restrict_suggestion_html('<iframe src="https://evil.example/embed"></iframe>') == ""
    confused = "https://evil.com\\@www.youtube.com/embed/abcdefghijk"
    assert restrict_suggestion_html(f'<iframe src="{confused}"></iframe>') == ""
    assert (
        restrict_suggestion_html('<iframe src="https://www.youtube.com/watch?v=abcdefghijk&start=83"></iframe>')
        == '<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk?start=83" '
        'sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"></iframe>'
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


def test_suggestion_html_drops_media_sources_under_api():
    for src in (
        "https://localcrag.example/api/users",
        "https://localcrag.example/API/users",
        "https://localcrag.example/files/../api/users",
        "https://localcrag.example/%2e%2e/api/users",
        "https://localcrag.example/%61pi/users",
        "https://localcrag.example//api/users",
        "https://localcrag.example/api",
        "/api/users",
    ):
        assert restrict_suggestion_html(f'<p><img src="{src}"></p>') == "<p></p>", src
        assert restrict_suggestion_html(f'<p><video src="{src}" controls></video></p>') == "<p></p>", src
    kept = '<p><img src="https://cdn.example.com/apis/a.png"><img src="https://cdn.example.com/x/api/a.png"></p>'
    assert restrict_suggestion_html(kept) == kept


_FRAME = (
    '<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk" '
    'sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" '
    'allow="fullscreen" allowfullscreen></iframe>'
)
_VIDEO = '<video src="https://cdn.example.com/a.mp4" controls></video>'


def test_suggestion_html_closes_frames_and_videos_so_following_text_stays_visible():
    html = (
        "<p>Intro</p>"
        '<p><iframe src="https://www.youtube.com/embed/abcdefghijk" allowfullscreen></iframe></p>'
        f"<p>Text after the video {_VIDEO} and after the upload</p>"
    )
    cleaned = restrict_suggestion_html(html)
    assert cleaned == f"<p>Intro</p><p>{_FRAME}</p><p>Text after the video {_VIDEO} and after the upload</p>"
    assert restrict_suggestion_html(cleaned) == cleaned


def test_suggestion_html_repairs_frames_and_videos_stored_without_an_end_tag():
    stored = (
        f"<p>Intro</p><p>{_FRAME.removesuffix('</iframe>')}</p>"
        f"<p>Text after the video {_VIDEO.removesuffix('</video>')} and after the upload</p>"
    )
    assert restrict_suggestion_html(stored) == (
        f"<p>Intro</p><p>{_FRAME}</p><p>Text after the video {_VIDEO} and after the upload</p>"
    )


def test_suggestion_html_sanitizes_markup_inside_a_frame():
    cleaned = restrict_suggestion_html(
        '<iframe src="https://www.youtube.com/embed/abcdefghijk" allowfullscreen>'
        '<script>alert(1)</script><img src="https://cdn.example.com/a.png" onerror="alert(1)"></iframe>'
    )
    assert cleaned == f'{_FRAME}<img src="https://cdn.example.com/a.png">'


_STORAGE = ("{{BUCKET_PLACEHOLDER}}/", "https://bucket.storage.example.com/")


def test_suggestion_html_with_storage_prefixes_keeps_only_storage_media():
    html = (
        '<p><img src="https://bucket.storage.example.com/0c9a3b4e-1f2a-4c5d-9e8f-123456789abc_xl.jpg">'
        '<img src="{{BUCKET_PLACEHOLDER}}/0c9a3b4e.png">'
        '<video src="https://bucket.storage.example.com/0c9a3b4e.mp4" controls>'
        '<img src="https://tracker.example/p.gif">'
        '<video src="https://tracker.example/v.mp4"></video>'
        '<iframe src="https://www.youtube.com/embed/abcdefghijk"></iframe></p>'
    )
    assert restrict_suggestion_html(html, _STORAGE) == (
        '<p><img src="https://bucket.storage.example.com/0c9a3b4e-1f2a-4c5d-9e8f-123456789abc_xl.jpg">'
        '<img src="{{BUCKET_PLACEHOLDER}}/0c9a3b4e.png">'
        '<video src="https://bucket.storage.example.com/0c9a3b4e.mp4" controls></video>'
        '<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk" '
        'sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"></iframe></p>'
    )


def test_suggestion_html_storage_prefix_is_not_a_loose_match():
    for src in (
        "https://bucket.storage.example.com.tracker.example/a.png",
        "https://bucket.storage.example.com/../other/a.png",
        "https://bucket.storage.example.com/%2e%2e/a.png",
        "https://bucket.storage.example.com/a.png?x=1",
        "https://bucket.storage.example.com/",
        "https://tracker.example/https://bucket.storage.example.com/a.png",
    ):
        assert restrict_suggestion_html(f'<p><img src="{src}"></p>', _STORAGE) == "<p></p>", src


def test_sanitize_wysiwyg_html_restricts_media_only_when_asked(monkeypatch):
    monkeypatch.setattr(
        "util.html_inline_styles.storage_url_prefixes",
        lambda: ("{{BUCKET_PLACEHOLDER}}/",),
    )
    html = '<p><img src="https://tracker.example/p.gif"><img src="{{BUCKET_PLACEHOLDER}}/a.png"></p>'
    assert sanitize_wysiwyg_html(html, allow_external_media=False) == (
        '<p><img src="{{BUCKET_PLACEHOLDER}}/a.png"></p>'
    )
    assert sanitize_wysiwyg_html(html, allow_external_media=True) == html
    # Outside a request there is no untrusted author.
    assert sanitize_wysiwyg_html(html) == html
