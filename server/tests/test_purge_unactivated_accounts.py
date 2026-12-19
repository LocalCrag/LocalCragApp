from datetime import datetime, timedelta

import pytz

from extensions import db
from helpers.user_helpers import (
    UNACTIVATED_ACCOUNT_RETENTION,
    purge_unactivated_accounts,
)
from models.account_settings import AccountSettings
from models.user import User


def _signup(client, email):
    rv = client.post(
        "/api/users",
        json={"firstname": "Ada", "lastname": "Test", "email": email, "password": "chosen-password-1"},
    )
    assert rv.status_code == 200
    return User.find_by_email(email)


def _age(user, delta, *, keep_link=True):
    then = datetime.now(pytz.utc) - delta
    user.activation_hash_created = then if keep_link else None
    user.time_created = then.replace(tzinfo=None)
    db.session.add(user)
    db.session.commit()


def test_purges_only_stale_unactivated_accounts(client, smtp_mock):
    stale = _signup(client, "stale@example.com")
    stale_id = stale.id
    _age(stale, UNACTIVATED_ACCOUNT_RETENTION + timedelta(hours=1))

    legacy = _signup(client, "legacy@example.com")
    _age(legacy, UNACTIVATED_ACCOUNT_RETENTION + timedelta(hours=1), keep_link=False)

    fresh = _signup(client, "fresh@example.com")
    _age(fresh, UNACTIVATED_ACCOUNT_RETENTION - timedelta(hours=1))

    activated = _signup(client, "activated@example.com")
    activated.activated = True
    _age(activated, UNACTIVATED_ACCOUNT_RETENTION + timedelta(days=30), keep_link=False)

    superadmin = User.query.filter_by(superadmin=True).first()
    superadmin.activated = False
    _age(superadmin, UNACTIVATED_ACCOUNT_RETENTION + timedelta(days=30))

    assert purge_unactivated_accounts() == 2
    db.session.expire_all()
    assert User.find_by_email("stale@example.com") is None
    assert User.find_by_email("legacy@example.com") is None
    assert AccountSettings.query.filter_by(user_id=stale_id).count() == 0
    assert User.find_by_email("fresh@example.com") is not None
    assert User.find_by_email("activated@example.com") is not None
    assert db.session.get(User, superadmin.id) is not None


def test_a_resent_activation_mail_restarts_the_period(client, smtp_mock):
    user = _signup(client, "resent@example.com")
    _age(user, UNACTIVATED_ACCOUNT_RETENTION + timedelta(days=3))
    assert client.post("/api/resend-activation", json={"email": "resent@example.com"}).status_code == 200

    assert purge_unactivated_accounts() == 0
    assert User.find_by_email("resent@example.com") is not None


def test_the_purge_runs_daily(client):
    from apscheduler.schedulers.background import BackgroundScheduler
    from flask import current_app

    from scheduler_jobs import register_jobs
    from scheduler_jobs.purge_unactivated_accounts import DAILY_JOB_ID

    scheduler = BackgroundScheduler()
    assert DAILY_JOB_ID in register_jobs(current_app._get_current_object(), scheduler)
    assert scheduler.get_job(DAILY_JOB_ID) is not None
