"""Link tokens for tests. The database keeps only their SHA-256, so tests take them from the mail or set one."""

import re
from email import message_from_string
from uuid import uuid4

from extensions import db
from util.token_hash import hash_token


def mailed_token(smtp_mock, recipient: str, path: str) -> str:
    """The token after path (such as 'activate-account#') in the latest mail to recipient."""
    calls = smtp_mock.return_value.__enter__.return_value.sendmail.call_args_list
    for call in reversed(calls):
        raw = call.args[2]
        if f"To: {recipient}" not in raw:
            continue
        mail = message_from_string(raw)
        part = mail.get_payload()[0]
        html = part.get_payload(decode=True).decode(part.get_content_charset() or "utf-8")
        match = re.search(re.escape(path) + r"([0-9a-f-]{36})", html)
        if match:
            return match.group(1)
    raise AssertionError(f"no mail to {recipient} with {path}")


def set_activation_token(user) -> str:
    """Gives the user a known activation token and returns it."""
    token = str(uuid4())
    user.activation_hash = hash_token(token)
    db.session.add(user)
    db.session.commit()
    return token
