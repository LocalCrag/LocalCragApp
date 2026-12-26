import http.client
import json

import pytest
import sentry_sdk
from flask import got_request_exception
from sentry_sdk.transport import Transport

from extensions import db
from models.instance_settings import InstanceSettings
from util import condicaster
from util.condicaster import CondicasterError
from util.sentry_config import scrub_token_urls, sentry_options

OLD_PASSWORD = "member"
NEW_PASSWORD = "Unique-New-Secret-4711"
CONDICASTER_API_KEY = "cc-Unique-Api-Key-0815"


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


def _api_key_events(payloads):
    events = [json.loads(payload) for payload in payloads if '"exception"' in payload]
    assert events, "no event was captured"
    return events


def _frame_vars(events, function):
    return [
        frame.get("vars", {})
        for event in events
        for exception in event["exception"]["values"]
        for frame in exception["stacktrace"]["frames"]
        if frame["function"] == function
    ]


def test_unhandled_error_while_saving_the_condicaster_api_key_carries_no_key(
    client, admin_token, monkeypatch, sentry_events
):
    def fail_inside_urlopen(request, timeout=None):
        raise RuntimeError("captured for the test")

    monkeypatch.setattr("util.condicaster.urllib.request.urlopen", fail_inside_urlopen)
    # Report the unhandled error with its whole traceback, as Sentry's Flask integration does.
    with got_request_exception.connected_to(lambda sender, exception, **extra: sentry_sdk.capture_exception(exception)):
        rv = client.patch("/api/instance-settings", token=admin_token, json={"condicasterApiKey": CONDICASTER_API_KEY})
    assert rv.status_code == 500, rv.text
    sentry_sdk.flush()

    events = _api_key_events(sentry_events)
    dumped = json.dumps(events)
    assert "captured for the test" in dumped
    assert CONDICASTER_API_KEY not in dumped
    # The frames that hold the key are part of the event, with the key filtered out of their locals.
    for function in ("_request", "assert_api_key_can_read_quota", "_apply_condicaster_api_key"):
        frames = _frame_vars(events, function)
        assert frames, function
        assert all(frame["api_key"] == "[Filtered]" for frame in frames), function


@pytest.mark.parametrize(
    "make_error",
    [
        lambda: ValueError(f"Invalid header value b'Bearer {CONDICASTER_API_KEY}'"),
        lambda: TimeoutError("timed out"),
        lambda: http.client.RemoteDisconnected("Remote end closed connection without response"),
        lambda: json.JSONDecodeError("Expecting value", "", 0),
    ],
    ids=["invalid-header-value", "timeout", "remote-disconnected", "not-json"],
)
def test_condicaster_request_errors_carry_no_key(client, monkeypatch, sentry_events, make_error):
    def fail_inside_urlopen(request, timeout=None):
        authorization = request.get_header("Authorization")  # a local the scrubber does not know by name
        assert authorization
        raise make_error()

    instance_settings = InstanceSettings.return_it()
    instance_settings.condicaster_api_key = CONDICASTER_API_KEY
    db.session.add(instance_settings)
    db.session.commit()
    monkeypatch.setattr("util.condicaster.urllib.request.urlopen", fail_inside_urlopen)

    with pytest.raises(CondicasterError) as raised:
        condicaster._request("/api/v1/developer/usage")
    assert raised.value.status == 0
    sentry_sdk.capture_exception(raised.value)
    sentry_sdk.flush()

    events = _api_key_events(sentry_events)
    assert CONDICASTER_API_KEY not in json.dumps(events)
    assert all(frame["api_key"] == "[Filtered]" for frame in _frame_vars(events, "_request"))
