import os
from unittest.mock import patch

from flask import Flask

from app import app
from util.flask_environment import is_development_mode


def test_is_development_mode_production():
    with patch.dict(os.environ, {"FLASK_ENV": "production"}, clear=False):
        assert is_development_mode(app) is False


def test_is_development_mode_flask_env_development():
    with patch.dict(os.environ, {"FLASK_ENV": "development"}, clear=False):
        assert is_development_mode(app) is True


def test_sentry_test_is_admin_only(client, user_token, member_token, moderator_token, admin_token):
    assert client.get("/api/utils/sentry-test").status_code == 401
    for token in (user_token, member_token, moderator_token):
        assert client.get("/api/utils/sentry-test", token=token).status_code == 401
    # Admins reach the handler, whose exception becomes a 500 and a Sentry event.
    assert client.get("/api/utils/sentry-test", token=admin_token).status_code == 500


def test_is_development_mode_flask_debug(monkeypatch):
    monkeypatch.delenv("FLASK_ENV", raising=False)
    debug_app = Flask(__name__)
    debug_app.config["DEBUG"] = True
    assert is_development_mode(debug_app) is True
