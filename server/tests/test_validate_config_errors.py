"""Every refusal in config/validate_config.py, plus the values it normalizes."""

import pytest

from config.validate_config import (
    MAX_REQUEST_BODY_BYTES,
    is_local_development,
    validate_config,
)


def _config(**overrides):
    config = {
        "SECRET_KEY": "s" * 32,
        "FRONTEND_HOST": "https://localcrag.example.com",
        "SESSION_COOKIE_SECURE": True,
        "SENTRY_ENABLED": False,
        "SENTRY_DSN": None,
        "SUPERADMIN_EMAIL": "admin@example.com",
        "SUPERADMIN_FIRSTNAME": "Admin",
        "SUPERADMIN_LASTNAME": "User",
        "SQLALCHEMY_DATABASE_URI": "postgresql://localhost/localcrag",
        "PRINT_MAILS_TO_CONSOLE": False,
        "SMTP_TYPE": "disabled",
        "SMTP_HOST": "smtp.example.com",
        "SMTP_PORT": 465,
        "SMTP_USER": "mailer",
        "SMTP_PASSWORD": "a-long-smtp-password",
        "SYSTEM_EMAIL": "noreply@example.com",
        "S3_ENDPOINT": None,
        "S3_BUCKET": "bucket",
        "S3_USER": "s3-user",
        "S3_PASSWORD": "a-long-s3-password",
        "S3_ADDRESSING": "path",
        "MAX_FILE_SIZE": 100,
        "MAX_IMAGE_SIZE": 20,
    }
    config.update(overrides)
    return config


S3 = {"S3_ENDPOINT": "https://s3.example.com"}


@pytest.mark.parametrize(
    "overrides,message",
    [
        ({"SECRET_KEY": ""}, "SECRET_KEY needs to be set"),
        ({"SECRET_KEY": None}, "SECRET_KEY needs to be set"),
        ({"TOTP_ENCRYPTION_KEY": "k" * 31}, "TOTP_ENCRYPTION_KEY must be at least 32 characters"),
        ({"SESSION_COOKIE_SAMESITE": "lax"}, "SESSION_COOKIE_SAMESITE must be Lax, Strict, or None"),
        ({"SESSION_COOKIE_SAMESITE": "Off"}, "SESSION_COOKIE_SAMESITE must be Lax, Strict, or None"),
        (
            {
                "FRONTEND_HOST": "http://localhost:4200",
                "SESSION_COOKIE_SECURE": False,
                "SESSION_COOKIE_SAMESITE": "None",
            },
            "SESSION_COOKIE_SECURE must be True when SESSION_COOKIE_SAMESITE is None",
        ),
        ({"SENTRY_ENABLED": True, "SENTRY_DSN": ""}, "SENTRY_DSN needs to be set if SENTRY_ENABLED is True"),
        ({"SUPERADMIN_EMAIL": ""}, "SUPERADMIN_EMAIL, SUPERADMIN_FIRSTNAME and SUPERADMIN_LASTNAME"),
        ({"SUPERADMIN_FIRSTNAME": None}, "SUPERADMIN_EMAIL, SUPERADMIN_FIRSTNAME and SUPERADMIN_LASTNAME"),
        ({"SUPERADMIN_LASTNAME": ""}, "SUPERADMIN_EMAIL, SUPERADMIN_FIRSTNAME and SUPERADMIN_LASTNAME"),
        ({"SQLALCHEMY_DATABASE_URI": ""}, "SQLALCHEMY_DATABASE_URI needs to be set"),
        ({"SMTP_TYPE": "ssl"}, "SMTP_TYPE needs to be one of smtps, starttls, plain, disabled"),
        ({"SMTP_TYPE": "smtps", "SMTP_HOST": ""}, "SMTP_HOST and SMTP_PORT need to be set"),
        ({"SMTP_TYPE": "plain", "SMTP_PORT": None}, "SMTP_HOST and SMTP_PORT need to be set"),
        ({"SMTP_TYPE": "starttls", "SMTP_USER": ""}, "SMTP_USER and SMTP_PASSWORD need to be set"),
        ({"SMTP_TYPE": "smtps", "SMTP_PASSWORD": None}, "SMTP_USER and SMTP_PASSWORD need to be set"),
        ({"SMTP_TYPE": "smtps", "SYSTEM_EMAIL": ""}, "SYSTEM_EMAIL needs to be set"),
        ({**S3, "S3_BUCKET": ""}, "S3_BUCKET, S3_USER and S3_PASSWORD need to be set when S3_ENDPOINT is set"),
        ({**S3, "S3_USER": None}, "S3_BUCKET, S3_USER and S3_PASSWORD need to be set when S3_ENDPOINT is set"),
        ({**S3, "S3_PASSWORD": ""}, "S3_BUCKET, S3_USER and S3_PASSWORD need to be set when S3_ENDPOINT is set"),
        ({**S3, "S3_ADDRESSING": "auto"}, "S3_ADDRESSING needs to be one of virtual or path"),
        ({"TRUSTED_PROXY_HOPS": "two"}, "TRUSTED_PROXY_HOPS must be a whole number"),
        ({"TRUSTED_PROXY_HOPS": None}, "TRUSTED_PROXY_HOPS must be a whole number"),
        ({"TRUSTED_PROXY_HOPS": -1}, "TRUSTED_PROXY_HOPS must be 0 or greater"),
        ({"SESSION_IDLE_TIMEOUT_DAYS": 0}, "SESSION_IDLE_TIMEOUT_DAYS must be at least 1"),
        ({"SESSION_IDLE_TIMEOUT_DAYS": "a week"}, "SESSION_IDLE_TIMEOUT_DAYS must be a whole number"),
        ({"UPLOAD_PENDING_BYTES_LIMIT": "lots"}, "UPLOAD_PENDING_BYTES_LIMIT must be a size such as"),
        ({"UPLOAD_RATE_LIMIT_PER_HOUR": "many"}, "UPLOAD_RATE_LIMIT_PER_HOUR must be a whole number"),
        ({"UPLOAD_RATE_LIMIT_PER_HOUR": -5}, "UPLOAD_RATE_LIMIT_PER_HOUR must be 0 or greater"),
        ({"UPLOAD_MAX_FILES_PER_REQUEST": None}, "UPLOAD_MAX_FILES_PER_REQUEST must be a whole number"),
        ({"UPLOAD_MAX_FILES_PER_REQUEST": -1}, "UPLOAD_MAX_FILES_PER_REQUEST must be 0 or greater"),
        ({"ORPHAN_SWEEP_ENABLED": "yes"}, "ORPHAN_SWEEP_ENABLED must be True or False"),
        ({"ORPHAN_SWEEP_ENABLED": 1}, "ORPHAN_SWEEP_ENABLED must be True or False"),
        ({"ORPHAN_SWEEP_MIN_AGE_DAYS": 0}, "ORPHAN_SWEEP_MIN_AGE_DAYS must be at least 1"),
        ({"ORPHAN_SWEEP_MAX_PERCENT": 101}, "ORPHAN_SWEEP_MAX_PERCENT must be between 0 and 100"),
        ({"ORPHAN_SWEEP_MAX_PERCENT": -1}, "ORPHAN_SWEEP_MAX_PERCENT must be between 0 and 100"),
        ({"ORPHAN_SWEEP_MAX_PERCENT": "half"}, "ORPHAN_SWEEP_MAX_PERCENT must be a whole number"),
        ({"MAX_FILE_SIZE": "big"}, "MAX_FILE_SIZE must be a whole number of megabytes"),
        ({"MAX_FILE_SIZE": None}, "MAX_FILE_SIZE must be a whole number of megabytes"),
        ({"MAX_IMAGE_SIZE": 0}, "MAX_IMAGE_SIZE must be at least 1"),
    ],
)
def test_invalid_setting_stops_startup(overrides, message):
    with pytest.raises(Exception, match=f"^Invalid config: {message}"):
        validate_config(_config(**overrides))


@pytest.mark.parametrize("smtp_type", ["smtps", "starttls", "plain", "disabled"])
def test_every_supported_smtp_type_passes(smtp_type):
    validate_config(_config(SMTP_TYPE=smtp_type))


def test_disabled_smtp_needs_no_server_settings():
    validate_config(
        _config(
            SMTP_TYPE="disabled", SMTP_HOST=None, SMTP_PORT=None, SMTP_USER=None, SMTP_PASSWORD=None, SYSTEM_EMAIL=""
        )
    )


def test_console_mail_skips_the_smtp_checks():
    validate_config(_config(FRONTEND_HOST="http://localhost:4200", PRINT_MAILS_TO_CONSOLE=True, SMTP_TYPE="bogus"))


@pytest.mark.parametrize("addressing", ["virtual", "path"])
def test_s3_endpoint_with_full_settings_passes(addressing):
    validate_config(_config(**S3, S3_ADDRESSING=addressing))


def test_s3_settings_are_not_checked_without_an_endpoint():
    validate_config(_config(S3_ENDPOINT=None, S3_BUCKET=None, S3_ADDRESSING="bogus"))


@pytest.mark.parametrize("samesite", ["Lax", "Strict", "None"])
def test_supported_samesite_values_pass(samesite):
    validate_config(_config(SESSION_COOKIE_SAMESITE=samesite))


def test_valid_config_is_normalized():
    config = _config(
        FRONTEND_HOST="https://localcrag.example.com/",
        TRUSTED_PROXY_HOPS="2",
        SESSION_IDLE_TIMEOUT_DAYS="30",
        UPLOAD_PENDING_BYTES_LIMIT="1Gi",
        UPLOAD_RATE_LIMIT_PER_HOUR="60",
        ORPHAN_SWEEP_MIN_AGE_DAYS="3",
        ORPHAN_SWEEP_MAX_PERCENT="0",
        MAX_FILE_SIZE="5",
        MAX_IMAGE_SIZE="12",
    )

    validate_config(config)

    assert config["FRONTEND_HOST"] == "https://localcrag.example.com"
    assert config["TRUSTED_PROXY_HOPS"] == 2
    assert config["SESSION_IDLE_TIMEOUT_DAYS"] == 30
    assert config["UPLOAD_PENDING_BYTES_LIMIT"] == 1024**3
    assert config["UPLOAD_RATE_LIMIT_PER_HOUR"] == 60
    assert config["UPLOAD_MAX_FILES_PER_REQUEST"] == 0
    assert config["ORPHAN_SWEEP_MIN_AGE_DAYS"] == 3
    assert config["ORPHAN_SWEEP_MAX_PERCENT"] == 0
    assert config["MAX_FILE_SIZE"] == 5
    assert config["MAX_IMAGE_SIZE"] == 12
    assert config["MAX_UPLOAD_REQUEST_LENGTH"] == 13 * 1024 * 1024
    assert config["MAX_CONTENT_LENGTH"] == MAX_REQUEST_BODY_BYTES


def test_defaults_are_filled_in():
    config = _config()

    validate_config(config)

    assert config["TRUSTED_PROXY_HOPS"] == 0
    assert config["SESSION_IDLE_TIMEOUT_DAYS"] == 14
    assert config["UPLOAD_PENDING_BYTES_LIMIT"] == 0
    assert config["ORPHAN_SWEEP_MIN_AGE_DAYS"] == 7
    assert config["ORPHAN_SWEEP_MAX_PERCENT"] == 20


@pytest.mark.parametrize("raw", [None, "", " ", "0", 0])
def test_empty_upload_limit_turns_the_limit_off(raw):
    config = _config(UPLOAD_PENDING_BYTES_LIMIT=raw)

    validate_config(config)

    assert config["UPLOAD_PENDING_BYTES_LIMIT"] == 0


def test_unparsable_frontend_host_is_not_local_development():
    assert is_local_development({"FRONTEND_HOST": "http://[::1"}) is False
