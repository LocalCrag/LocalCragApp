"""
Names appear in mails the instance sends, including to addresses a registrant chooses.

Mail clients turn URLs and domain-like text into links, so a name must not be able
to carry one. A name is words of letters, joined by spaces, hyphens or apostrophes.
A period may only end a word, as in "Jr." or "J. R.", so "example.com" does not pass.
"""

import re

from marshmallow import ValidationError

# The separators and the period are outside the letter class, so matching stays linear.
_NAME = re.compile(r"[^\W\d_]+\.?(?:[ '’-]+[^\W\d_]+\.?)*")


def is_valid_person_name(value: str) -> bool:
    return _NAME.fullmatch(value.strip()) is not None


def validate_person_name(value: str) -> None:
    if not is_valid_person_name(value):
        raise ValidationError("Use letters, spaces, hyphens and apostrophes only.")
