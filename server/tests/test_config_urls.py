import pytest
from flask import Config, Flask

from app import app
from config.env_var_config import _parse_bool, overwrite_config_by_env_vars
from config.validate_config import (
    is_local_development,
    normalize_config_urls,
    reject_placeholder_secrets,
    reject_short_secrets,
    validate_config,
)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("http://localhost:4200", "http://localhost:4200"),
        ("http://localhost:4200/", "http://localhost:4200"),
        ("http://localhost:4200///", "http://localhost:4200"),
    ],
)
def test_normalize_frontend_host(raw, expected):
    config = {"FRONTEND_HOST": raw}
    normalize_config_urls(config)
    assert config["FRONTEND_HOST"] == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("http://storage:9000", "http://storage:9000"),
        ("http://storage:9000/", "http://storage:9000"),
        ("https://s3.example.com///", "https://s3.example.com"),
    ],
)
def test_normalize_s3_endpoints(raw, expected):
    config = {"S3_ENDPOINT": raw, "S3_ACCESS_ENDPOINT": raw}
    normalize_config_urls(config)
    assert config["S3_ENDPOINT"] == expected
    assert config["S3_ACCESS_ENDPOINT"] == expected


def test_normalize_s3_endpoints_none_unchanged():
    config = {"S3_ENDPOINT": None, "S3_ACCESS_ENDPOINT": None}
    normalize_config_urls(config)
    assert config["S3_ENDPOINT"] is None
    assert config["S3_ACCESS_ENDPOINT"] is None


def _valid_config(**overrides):
    config = {
        "SECRET_KEY": "s" * 32,
        "FRONTEND_HOST": "https://localcrag.example.com/",
        "SESSION_COOKIE_SECURE": True,
        "SENTRY_ENABLED": False,
        "SENTRY_DSN": None,
        "SUPERADMIN_EMAIL": "admin@example.com",
        "SUPERADMIN_FIRSTNAME": "Admin",
        "SUPERADMIN_LASTNAME": "User",
        "SQLALCHEMY_DATABASE_URI": "postgresql://localhost/localcrag",
        "PRINT_MAILS_TO_CONSOLE": False,
        "SMTP_TYPE": "disabled",
        "S3_ENDPOINT": None,
        "MAX_FILE_SIZE": 100,
        "MAX_IMAGE_SIZE": 100,
    }
    config.update(overrides)
    return config


def test_valid_config_passes():
    validate_config(_valid_config())


@pytest.mark.parametrize("frontend_host", [None, ""])
def test_frontend_host_is_required(frontend_host):
    with pytest.raises(Exception, match="FRONTEND_HOST needs to be set"):
        validate_config(_valid_config(FRONTEND_HOST=frontend_host))


@pytest.mark.parametrize("frontend_host", ["https://localcrag.example.com", "HTTPS://localcrag.example.com/"])
def test_insecure_session_cookie_is_refused_behind_https(frontend_host):
    with pytest.raises(Exception, match="SESSION_COOKIE_SECURE must be True when FRONTEND_HOST uses https"):
        validate_config(_valid_config(FRONTEND_HOST=frontend_host, SESSION_COOKIE_SECURE=False))


def test_insecure_session_cookie_is_allowed_for_local_http():
    validate_config(_valid_config(FRONTEND_HOST="http://localhost:4200", SESSION_COOKIE_SECURE=False))


@pytest.mark.parametrize("key", ["SECRET_KEY", "TOTP_ENCRYPTION_KEY", "SMTP_PASSWORD", "S3_PASSWORD"])
@pytest.mark.parametrize("value", ["changeme", "changeme-to-openssl-rand-hex-32-output", " ChangeMe-too"])
def test_reject_placeholder_secrets(key, value):
    with pytest.raises(Exception, match=f"{key} still holds a placeholder"):
        reject_placeholder_secrets({key: value})


def test_reject_placeholder_secrets_accepts_real_values():
    reject_placeholder_secrets(
        {
            "SECRET_KEY": "3f9c0d1e7a",
            "TOTP_ENCRYPTION_KEY": "a" * 64,
            "SMTP_PASSWORD": "not-a-placeholder-changeme",
            "S3_PASSWORD": None,
        }
    )


def test_validate_config_rejects_placeholder_secret_key():
    config = dict(app.config)
    config["SECRET_KEY"] = "changeme"
    with pytest.raises(Exception, match="SECRET_KEY still holds a placeholder"):
        validate_config(config)


@pytest.mark.parametrize(("key", "min_length"), [("SECRET_KEY", 32), ("S3_PASSWORD", 16)])
@pytest.mark.parametrize("frontend_host", ["https://localcrag.example.com", "http://localcrag.example.com"])
def test_short_secrets_are_refused_on_public_hosts(key, min_length, frontend_host):
    with pytest.raises(Exception, match=f"{key} must be at least {min_length} characters"):
        reject_short_secrets({"FRONTEND_HOST": frontend_host, key: "x" * (min_length - 1)})
    reject_short_secrets({"FRONTEND_HOST": frontend_host, key: "x" * min_length})


def test_short_secrets_are_allowed_for_local_http():
    reject_short_secrets({"FRONTEND_HOST": "http://localhost:4200", "SECRET_KEY": "dev-key", "S3_PASSWORD": "password"})


def test_unset_s3_password_is_not_a_short_secret():
    reject_short_secrets(
        {"FRONTEND_HOST": "https://localcrag.example.com", "SECRET_KEY": "s" * 32, "S3_PASSWORD": None}
    )


def test_validate_config_rejects_short_secret_key_behind_https():
    with pytest.raises(Exception, match="SECRET_KEY must be at least 32 characters"):
        validate_config(_valid_config(SECRET_KEY="secret"))


def test_validate_config_rejects_short_s3_password_behind_https():
    config = _valid_config(
        S3_ENDPOINT="http://seaweedfs:8333",
        S3_BUCKET="localcrag",
        S3_USER="localcrag",
        S3_PASSWORD="password",
        S3_ADDRESSING="path",
    )
    with pytest.raises(Exception, match="S3_PASSWORD must be at least 16 characters"):
        validate_config(config)


@pytest.mark.parametrize(
    "frontend_host",
    [
        "http://localhost:4200",
        "http://LOCALHOST:4200/",
        "http://app.localhost",
        "http://127.0.0.1:4200",
        "http://[::1]:4200",
        "http://192.168.1.20:4200",
        "http://10.0.2.2:4200",
        "http://client:4200",
        "http://laptop.local:4200",
        "http://localcrag.test",
    ],
)
def test_local_http_hosts_count_as_development(frontend_host):
    assert is_local_development({"FRONTEND_HOST": frontend_host})


@pytest.mark.parametrize(
    "frontend_host",
    [
        None,
        "",
        "localhost:4200",
        "https://localhost:4200",
        "https://localcrag.example.com",
        "http://localcrag.example.com",
        "http://localhost.example.com",
        "http://8.8.8.8:4200",
        "http://[2001:4860:4860::8888]",
        "http://[not-an-address",
    ],
)
def test_other_hosts_do_not_count_as_development(frontend_host):
    assert not is_local_development({"FRONTEND_HOST": frontend_host})


@pytest.mark.parametrize("frontend_host", ["https://localcrag.example.com", "http://localcrag.example.com"])
def test_console_mail_is_refused_on_public_hosts(frontend_host):
    with pytest.raises(Exception, match="PRINT_MAILS_TO_CONSOLE must be False"):
        validate_config(_valid_config(FRONTEND_HOST=frontend_host, PRINT_MAILS_TO_CONSOLE=True))


def test_console_mail_is_allowed_for_local_http():
    config = _valid_config(
        FRONTEND_HOST="http://localhost:4200", SESSION_COOKIE_SECURE=False, PRINT_MAILS_TO_CONSOLE=True
    )
    validate_config(config)


@pytest.mark.parametrize("config_file", ["template.cfg", "test-ci.cfg", "test-ci-unittests.cfg", "test-ci-e2e.cfg"])
def test_shipped_config_files_count_as_development(config_file):
    """The dev template and the CI configs use console mail and short throwaway keys."""
    config = Config(app.root_path)
    config.from_pyfile(f"config/{config_file}")
    assert is_local_development(config)


@pytest.mark.parametrize(("raw", "expected"), [("true", True), (" On ", True), ("1", True), ("YES", True)])
def test_parse_bool_reads_true_values(raw, expected):
    assert _parse_bool("RATE_LIMIT_ENABLED", raw) is expected


@pytest.mark.parametrize("raw", ["false", " Off ", "0", "NO"])
def test_parse_bool_reads_false_values(raw):
    assert _parse_bool("RATE_LIMIT_ENABLED", raw) is False


@pytest.mark.parametrize("raw", ["ture", "flase", "enabled", "2", " "])
def test_parse_bool_refuses_unknown_values(raw):
    with pytest.raises(Exception, match="RATE_LIMIT_ENABLED must be one of true, false"):
        _parse_bool("RATE_LIMIT_ENABLED", raw)


@pytest.mark.parametrize("var_name", ["RATE_LIMIT_ENABLED", "SESSION_COOKIE_SECURE", "SENTRY_ENABLED"])
def test_env_var_typo_in_boolean_stops_startup(monkeypatch, var_name):
    monkeypatch.setenv(var_name, "ture")
    with pytest.raises(Exception, match=f"{var_name} must be one of true, false"):
        overwrite_config_by_env_vars(Flask("config-test"))


def test_env_var_boolean_overrides_and_empty_keeps_default(monkeypatch):
    target = Flask("config-test")
    target.config["RATE_LIMIT_ENABLED"] = True
    target.config["SESSION_COOKIE_SECURE"] = True
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "")
    monkeypatch.setenv("SESSION_COOKIE_SECURE", "false")
    overwrite_config_by_env_vars(target)
    assert target.config["RATE_LIMIT_ENABLED"] is True
    assert target.config["SESSION_COOKIE_SECURE"] is False


def test_empty_session_cookie_env_vars_keep_defaults(monkeypatch):
    """docker-compose.yml passes unset SESSION_COOKIE_* from .env as empty strings."""
    target = Flask("config-test")
    target.config["SESSION_COOKIE_SECURE"] = True
    target.config["SESSION_COOKIE_SAMESITE"] = "Lax"
    monkeypatch.setenv("SESSION_COOKIE_SECURE", "")
    monkeypatch.setenv("SESSION_COOKIE_SAMESITE", "")
    overwrite_config_by_env_vars(target)
    assert target.config["SESSION_COOKIE_SECURE"] is True
    assert target.config["SESSION_COOKIE_SAMESITE"] == "Lax"
