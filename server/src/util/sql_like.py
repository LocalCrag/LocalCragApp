LIKE_ESCAPE_CHAR = "\\"


def escape_like(value: str) -> str:
    """
    Escapes LIKE wildcards so user input matches literally.

    Use the result with ``escape=LIKE_ESCAPE_CHAR`` on ``like``/``ilike``.
    """
    return (
        value.replace(LIKE_ESCAPE_CHAR, LIKE_ESCAPE_CHAR * 2)
        .replace("%", LIKE_ESCAPE_CHAR + "%")
        .replace("_", LIKE_ESCAPE_CHAR + "_")
    )


def contains_pattern(value: str) -> str:
    """A LIKE pattern that matches rows containing ``value`` literally."""
    return f"%{escape_like(value)}%"
