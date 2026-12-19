import re

email_regex = (
    r"([-!#-'*+/-9=?A-Z^-~]+(\.[-!#-'*+/-9=?A-Z^-~]+)*|\"([]!#-[^-~ \t]|(\\[\t -~]))+\")@"
    r"([-!#-'*+/-9=?A-Z^-~]+(\.[-!#-'*+/-9=?A-Z^-~]+)+|\[[\t -Z^-~]*])"
)


def is_valid_email(value: str) -> bool:
    """
    The whole value must be one address. re.match only anchors the start, so
    "a@b.co, victim@example.com" or a trailing newline and header would pass.
    """
    return re.fullmatch(email_regex, value) is not None
