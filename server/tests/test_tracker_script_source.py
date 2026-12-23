import pytest

from extensions import db
from models.instance_settings import InstanceSettings
from util.tracker_script_source import tracker_script_source


@pytest.mark.parametrize(
    "tracker_url, expected",
    [
        ("https://matomo.example.com", "https://matomo.example.com/"),
        (" https://Matomo.Example.com/ ", "https://matomo.example.com/"),
        ("https://example.com/matomo", "https://example.com/matomo/"),
        ("https://example.com:8443/matomo/", "https://example.com:8443/matomo/"),
        ("https://user:secret@example.com/stats/", "https://example.com/stats/"),
        ("https://bücher.example/", "https://xn--bcher-kva.example/"),
        # ngx-matomo-client appends matomo.js to the whole string, query included.
        ("https://example.com/matomo?x=1", "https://example.com/"),
        # Path characters that are not plain fall back to the whole origin.
        ("https://example.com/a;b/", "https://example.com/"),
        ("https://example.com/a b/", "https://example.com/"),
    ],
)
def test_tracker_script_source(tracker_url, expected):
    assert tracker_script_source(tracker_url) == expected


@pytest.mark.parametrize(
    "tracker_url",
    [
        None,
        "",
        "   ",
        "http://matomo.example.com/",
        "javascript:alert(1)",
        "https://matomo.example.com; script-src *",
        "https://matomo.example.com 'unsafe-inline'",
        "https://[::1]/",
        "https://matomo.example.com:99999/",
        "https:///matomo.js",
    ],
)
def test_tracker_script_source_rejects(tracker_url):
    assert tracker_script_source(tracker_url) is None


def test_get_tracker_script_source(client):
    rv = client.get("/api/instance-settings/tracker-script-source")
    assert rv.status_code == 204
    assert rv.headers["X-Script-Src"] == "https://matomo-example.localcrag.cloud/"
    assert rv.data == b""


def test_get_tracker_script_source_without_tracker(client):
    instance_settings = InstanceSettings.return_it()
    instance_settings.matomo_tracker_url = None
    db.session.commit()

    rv = client.get("/api/instance-settings/tracker-script-source")
    assert rv.status_code == 204
    assert "X-Script-Src" not in rv.headers


def test_get_tracker_script_source_ignores_http_tracker(client):
    instance_settings = InstanceSettings.return_it()
    instance_settings.matomo_tracker_url = "http://matomo.example.com/"
    db.session.commit()

    rv = client.get("/api/instance-settings/tracker-script-source")
    assert rv.status_code == 204
    assert "X-Script-Src" not in rv.headers
