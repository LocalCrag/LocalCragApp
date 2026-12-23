import pytest

from app import app
from config.validate_config import (
    normalize_config_urls,
    reject_placeholder_secrets,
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
