from datetime import datetime
from uuid import uuid4

import pytz

from extensions import db
from models.account_settings import AccountSettings
from models.instance_settings import InstanceSettings
from models.user import User
from util.email import send_create_user_email
from util.password_util import generate_password


def create_user(user_data, created_by=None) -> User:
    """
    Creates a new user.

    A password in user_data is one the person chose. It is stored and left out of the
    activation mail. Without one, a generated password is stored and included in the mail
    (superadmin bootstrap).
    """
    chosen_password = user_data.get("password")
    password = chosen_password or generate_password()

    new_user = User()
    new_user.firstname = user_data["firstname"]
    new_user.lastname = user_data["lastname"]
    new_user.email = user_data["email"].lower()
    new_user.password = User.generate_hash(password)
    new_user.activation_hash = uuid4()
    new_user.activation_hash_created = datetime.now(pytz.utc)
    if created_by:
        new_user.created_by_id = created_by.id

    db.session.add(new_user)
    db.session.flush()  # ensure ID available
    account_settings = AccountSettings()
    account_settings.user_id = new_user.id
    account_settings.language = InstanceSettings.return_it().language
    db.session.add(account_settings)
    db.session.commit()

    send_create_user_email(None if chosen_password else password, new_user)

    return new_user
