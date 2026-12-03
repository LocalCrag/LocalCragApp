from util.comment_html import comment_plain_text, sanitize_comment_message

MENTION = (
    '<button type="button" class="lc-wysiwyg-link lc-mention" '
    'data-mention-type="line" data-mention-id="11111111-1111-4111-8111-111111111111">'
    "Vessel</button>"
)


def test_plain_comments_stay_plain():
    assert sanitize_comment_message("Nice climb!") == "Nice climb!"
    assert sanitize_comment_message("I <3 this") == "I <3 this"
    assert sanitize_comment_message("   ") == ""


def test_comment_html_keeps_text_breaks_and_mentions():
    raw = f"<p>See <strong>this</strong> {MENTION}<script>alert(1)</script><br>now</p>"
    cleaned = sanitize_comment_message(raw)
    assert "<strong>" not in cleaned
    assert "<script>" not in cleaned
    assert "alert" not in cleaned
    assert "See this " in cleaned
    assert 'data-mention-id="11111111-1111-4111-8111-111111111111"' in cleaned
    assert "Vessel" in cleaned
    assert "<br>" in cleaned
    assert comment_plain_text(cleaned) == "See this Vessel now"


def test_invalid_mention_becomes_text():
    cleaned = sanitize_comment_message('<p><button data-mention-type="line" data-mention-id="nope">Gone</button></p>')
    assert "<button" not in cleaned
    assert "Gone" in cleaned


def test_empty_editor_html_is_empty():
    assert sanitize_comment_message("<p><br></p>") == ""
