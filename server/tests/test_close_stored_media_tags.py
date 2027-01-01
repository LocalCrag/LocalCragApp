from migrations.util_scripts.close_stored_media_tags import close_stored_media_tags
from util.suggestion_html import restrict_suggestion_html

_OPEN_FRAME = (
    '<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk" '
    'sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" '
    'allow="fullscreen" allowfullscreen>'
)
_FRAME = f"{_OPEN_FRAME}</iframe>"
_REPAIRED = f"<p>Intro</p><p>{_FRAME}</p><ul><li>Tom &amp; &quot;Jerry&quot; &lt;3</li></ul>"


def _unpatched_save(stored: str) -> str:
    """What a save stored while the frame was left open: the rest as escaped text, then the open end tags."""
    head, tail = stored.split(_OPEN_FRAME)
    escaped = tail.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")
    return f"{head}{_OPEN_FRAME}{escaped}</p>"


def test_closes_a_frame_and_a_video_stored_without_end_tags():
    stored = f'<p>Intro</p><p>{_OPEN_FRAME}</p><p>Tail <video src="https://cdn.example.com/a.mp4" controls> end</p>'
    assert close_stored_media_tags(stored) == (
        f'<p>Intro</p><p>{_FRAME}</p><p>Tail <video src="https://cdn.example.com/a.mp4" controls></video> end</p>'
    )


def test_restores_text_that_later_saves_escaped_into_the_frame():
    stored = f"<p>Intro</p><p>{_OPEN_FRAME}</p><ul><li>Tom &amp; &quot;Jerry&quot; &lt;3</li></ul>"
    assert close_stored_media_tags(stored) == _REPAIRED
    saved_once = _unpatched_save(stored)
    assert "&lt;/p&gt;&lt;ul&gt;" in saved_once
    assert close_stored_media_tags(saved_once) == _REPAIRED
    saved_twice = _unpatched_save(saved_once)
    assert "&amp;lt;/p&amp;gt;" in saved_twice
    assert close_stored_media_tags(saved_twice) == _REPAIRED


def test_leaves_repaired_and_unrelated_html_unchanged():
    assert close_stored_media_tags(_REPAIRED) == _REPAIRED
    assert close_stored_media_tags(None) is None
    assert close_stored_media_tags("") == ""
    plain = "<p>No media, but &lt;/p&gt; as text</p>"
    assert close_stored_media_tags(plain) == plain


def test_keeps_escaped_text_behind_a_frame_that_does_not_look_like_a_swallowed_tail():
    stored = f"<p>{_OPEN_FRAME}&lt;/p&gt; then <b>markup</b></p>"
    assert close_stored_media_tags(stored) == f"<p>{_FRAME}&lt;/p&gt; then <b>markup</b></p>"
    assert restrict_suggestion_html(stored) == close_stored_media_tags(stored)
