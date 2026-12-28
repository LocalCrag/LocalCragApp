"""Seeded files for gallery tests. Users who are not moderators may only post images they uploaded."""

from extensions import db
from models.file import File
from models.user import User

MEMBER = "member@localcrag.invalid.org"
USER = "user@localcrag.invalid.org"


def own_file(original_filename: str, email: str):
    """Makes the user with this email the uploader of a seeded file and returns the file id."""
    file = File.query.filter_by(original_filename=original_filename).first()
    file.created_by_id = User.find_by_email(email).id
    db.session.commit()
    return file.id
