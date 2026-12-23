import json

import pytest
import sentry_sdk
from sentry_sdk.transport import Transport

from util.sentry_config import scrub_token_urls, sentry_options

OLD_PASSWORD = "member"
NEW_PASSWORD = "Unique-New-Secret-4711"


class _CapturingTransport(Transport):
    def __init__(self, options=None):
        super().__init__(options)
        self.payloads = []

    def capture_envelope(self, envelope):
        for item in envelope.items:
            self.payloads.append(item.get_bytes().decode("utf-8", "replace"))


@pytest.fixture
def sentry_events():
    transport = _CapturingTransport()
    options = sentry_options("https://public@sentry.invalid/1")
    options.update(transport=transport, traces_sample_rate=0.0, profiles_sample_rate=0.0)
    sentry_sdk.init(**options)
    yield transport.payloads
    sentry_sdk.get_client().close()
    sentry_sdk.init()


def test_events_carry_no_passwords(client, member_token, monkeypatch, sentry_events):
    def capture_inside_request(new_password):
        try:
            raise RuntimeError("captured for the test")
        except RuntimeError:
            sentry_sdk.capture_exception()

    monkeypatch.setattr("resources.user_resources.validate_new_password", capture_inside_request)
    rv = client.put(
        "/api/change-password",
        token=member_token,
        json={"oldPassword": OLD_PASSWORD, "newPassword": NEW_PASSWORD},
    )
    assert rv.status_code == 201, rv.text
    sentry_sdk.flush()

    events = [json.loads(payload) for payload in sentry_events if '"exception"' in payload]
    assert events, "no event was captured"
    dumped = json.dumps(events)
    assert "captured for the test" in dumped
    assert NEW_PASSWORD not in dumped
    assert '"oldPassword": "member"' not in dumped
    assert member_token.session_id not in dumped
    assert member_token.csrf_token not in dumped


def test_activation_hashes_are_removed_from_urls():
    event = {
        "request": {"url": "https://example.com/api/activate-account/abc123?x=1"},
        "transaction": "/api/activate-account/abc123",
        "spans": [
            {"description": "POST /api/activate-account/abc123", "data": {"url": "/api/activate-account/abc123"}}
        ],
    }
    scrubbed = json.dumps(scrub_token_urls(event))
    assert "abc123" not in scrubbed
    assert "/api/activate-account/[Filtered]?x=1" in scrubbed


def test_activation_details_route_is_not_filtered():
    event = {"request": {"url": "https://example.com/api/activate-account/details"}}
    assert scrub_token_urls(event)["request"]["url"] == "https://example.com/api/activate-account/details"
