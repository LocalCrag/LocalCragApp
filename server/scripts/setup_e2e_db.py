from sqlalchemy import text

from app import app
from extensions import db
from models.account_settings import AccountSettings
from models.user import User
from tests.conftest import fill_db_with_sample_data

# Accounts that only the collaboration specs (comments, suggestions, moderator tasks, ...)
# sign in with. auth.spec.ts changes the seeded moderator's password and turns on two-factor
# for the seeded member, so those accounts are not reliable for specs that run after it.
E2E_COLLABORATION_USERS = [
    {"email": "e2e-moderator@localcrag.invalid.org", "firstname": "Mona", "lastname": "Moderata", "moderator": True},
    {"email": "e2e-member@localcrag.invalid.org", "firstname": "Max", "lastname": "Memberson", "moderator": False},
]


def add_e2e_collaboration_users():
    for data in E2E_COLLABORATION_USERS:
        user = User()
        user.email = data["email"]
        user.password = User.generate_hash("e2e-password")
        user.firstname = data["firstname"]
        user.lastname = data["lastname"]
        user.activated = True
        user.superadmin = False
        user.admin = False
        user.moderator = data["moderator"]
        user.member = True
        db.session.add(user)
        db.session.flush()
        db.session.add(AccountSettings(user_id=user.id))
    db.session.commit()


with app.app_context():
    # Search and @-mentions order hits with levenshtein(), which lives in fuzzystrmatch.
    # db.create_all() skips the migration that normally enables it.
    db.session.execute(text('create extension if not exists "fuzzystrmatch";'))
    db.session.commit()
    db.create_all()
    fill_db_with_sample_data()
    add_e2e_collaboration_users()
