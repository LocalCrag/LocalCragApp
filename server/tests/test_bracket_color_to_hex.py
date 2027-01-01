import pytest

from migrations.util_scripts.bracket_color_to_hex import bracket_color_to_hex


@pytest.mark.parametrize(
    "stored, expected",
    [
        ("rgb(255, 0, 0)", "#ff0000"),
        ("rgb(239, 68, 68)", "#ef4444"),
        ("RGB(239 68 68)", "#ef4444"),
        ("rgba(1, 2, 3, 0.2)", "#010203"),
        ("hsl(0, 100%, 50%)", "#ff0000"),
        ("hsl(360, 100%, 50%)", "#ff0000"),
        ("hsl(217, 91%, 60%)", "#3c83f6"),
        ("hsla(120, 50%, 50%, 0.5)", "#40bf40"),
        ("hsv(0, 100%, 100%)", "#ff0000"),
        ("hsv(360, 100%, 100%)", "#ff0000"),
        ("hsv(45, 97%, 92%)", "#ebb207"),
        ("hsva(200, 30%, 40%, 0.3)", "#475c66"),
        ("cmyk(0%, 100%, 100%, 0%)", "#ff0000"),
        ("cmyk(0%, 100%, 100%, 79.61%)", "#340000"),
        ("cmyk(12.5%, 0%, 33.33%, 10%)", "#c9e699"),
        ("cmyk(0%, 0%, 0%, 100%)", "#000000"),
        ("  hsv(0, 0%, 100%) ", "#ffffff"),
    ],
)
def test_converts_the_formats_of_the_color_picker(stored, expected):
    assert bracket_color_to_hex(stored) == expected


@pytest.mark.parametrize(
    "stored, expected",
    [
        ("#eab308", "#eab308"),
        ("#EAB308", "#EAB308"),
        ("#abc", "#aabbcc"),
        ("#ABCF", "#aabbcc"),
        ("#3b82f680", "#3b82f6"),
    ],
)
def test_keeps_six_digit_hex_and_shortens_the_other_hex_forms(stored, expected):
    assert bracket_color_to_hex(stored) == expected


@pytest.mark.parametrize("stored", ["red", "", "#12", "#12345g", "hsv(0, 100, 100)", "cmyk(0%, 100%)", None, 5])
def test_returns_none_for_a_value_it_cannot_read(stored):
    assert bracket_color_to_hex(stored) is None
