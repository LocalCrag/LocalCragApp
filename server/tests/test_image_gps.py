import io

from PIL import Image
from PIL.ExifTags import IFD
from PIL.TiffImagePlugin import IFDRational

from uploader.image_gps import extract_gps_from_image


def _jpeg_with_gps(gps_values: dict) -> Image.Image:
    image = Image.new("RGB", (8, 8), "red")
    exif = Image.Exif()
    gps = exif.get_ifd(IFD.GPSInfo)
    gps.update(gps_values)
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", exif=exif)
    buffer.seek(0)
    return Image.open(buffer)


def test_extracts_gps_degrees_minutes_seconds():
    image = _jpeg_with_gps(
        {
            1: "N",
            2: (IFDRational(52, 1), IFDRational(30, 1), IFDRational(0, 1)),
            3: "E",
            4: (IFDRational(13, 1), IFDRational(24, 1), IFDRational(0, 1)),
        }
    )

    assert extract_gps_from_image(image) == (52.5, 13.4)


def test_blank_gps_tags_are_not_coordinates():
    class BlankExif:
        def __bool__(self):
            return True

        def get_ifd(self, _ifd):
            return {
                1: "\x00",
                2: (float("nan"), float("nan"), float("nan")),
                3: "\x00",
                4: (float("nan"), float("nan"), float("nan")),
            }

    class BlankImage:
        def getexif(self):
            return BlankExif()

    assert extract_gps_from_image(BlankImage()) == (None, None)


def test_reads_rational_pairs_and_byte_references():
    class RationalExif:
        def __bool__(self):
            return True

        def get_ifd(self, _ifd):
            return {
                1: b"S",
                2: ((33, 1), (51, 1), (0, 1)),
                3: b"W",
                4: ((18, 1), (24, 1), (0, 1)),
            }

    class RationalImage:
        def getexif(self):
            return RationalExif()

    lat, lng = extract_gps_from_image(RationalImage())
    assert round(lat, 4) == -33.85
    assert round(lng, 4) == -18.4
