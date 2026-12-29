from unittest.mock import patch

import pytest
from flask import Flask

from api import configure_api
from app import app

DEV_ROUTES = ("/api/dev/notification-digest-mails", "/api/dev/apply-closure-schedules")


def _dev_rules(flask_app):
    return [rule.rule for rule in flask_app.url_map.iter_rules() if rule.rule.startswith("/api/dev")]


@pytest.fixture
def dev_client():
    """Client for an app whose API was set up in development mode."""
    dev_app = Flask(__name__)
    with patch("api.is_development_mode", return_value=True):
        configure_api(dev_app)
    return dev_app.test_client()


@pytest.mark.parametrize("route", DEV_ROUTES)
def test_dev_routes_not_registered_outside_development(client, route):
    assert _dev_rules(app) == []
    rv = client.post(route)
    assert rv.status_code == 404


def test_configure_api_skips_dev_routes_outside_development():
    prod_app = Flask(__name__)
    with patch("api.is_development_mode", return_value=False):
        configure_api(prod_app)
    assert _dev_rules(prod_app) == []


def test_configure_api_registers_dev_routes_in_development():
    dev_app = Flask(__name__)
    with patch("api.is_development_mode", return_value=True):
        configure_api(dev_app)
    assert sorted(_dev_rules(dev_app)) == sorted(DEV_ROUTES)


@pytest.mark.parametrize("route", DEV_ROUTES)
def test_dev_routes_return_404_when_development_mode_is_off_at_request_time(dev_client, route):
    with patch("util.flask_environment.is_development_mode", return_value=False):
        rv = dev_client.post(route)
    assert rv.status_code == 404


def test_notification_digest_dev_endpoint_triggers_mailer(dev_client):
    with patch("util.flask_environment.is_development_mode", return_value=True):
        with patch(
            "resources.dev_resources.send_notification_digests",
            return_value={"usersMailed": 1, "notificationsMailed": 3},
        ) as mock_send:
            rv = dev_client.post("/api/dev/notification-digest-mails")
    assert rv.status_code == 200
    assert rv.json == {"usersMailed": 1, "notificationsMailed": 3}
    assert mock_send.call_args.kwargs["respect_digest_schedule"] is False


def test_closure_materialization_dev_endpoint_triggers_materialization(dev_client):
    with patch("util.flask_environment.is_development_mode", return_value=True):
        with patch("resources.dev_resources.apply_materialized_closures") as mock_materialize:
            rv = dev_client.post("/api/dev/apply-closure-schedules")
    assert rv.status_code == 200
    assert rv.json == {"status": "ok"}
    mock_materialize.assert_called_once()
