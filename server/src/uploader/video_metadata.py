"""Removes location and device metadata from uploaded videos.

Phone videos carry GPS coordinates (for example `com.apple.quicktime.location.ISO6709`
or `©xyz`), the device model and the recording time in their container. The video is
remuxed with ffmpeg into a new container that keeps only the video and audio streams.
Streams are copied, not re-encoded, so this is fast and lossless. Data, subtitle and
attached picture streams are dropped, because they can carry GPS tracks (GoPro GPMF,
QuickTime timed metadata) or a cover image with EXIF.

The upload is refused when ffmpeg is missing or fails. A video is never stored unchanged.
"""

import logging
import os
import shutil
import subprocess

import magic

from uploader.errors import VideoProcessingFailed

logger = logging.getLogger(__name__)

FFMPEG_TIMEOUT_SECONDS = 300

# Upload media type -> (input demuxer, output muxer). The demuxer is fixed so ffmpeg
# never probes the upload as some other format.
_FORMATS = {
    "video/mp4": ("mov", "mp4"),
    "video/quicktime": ("mov", "mov"),
    "video/webm": ("matroska", "webm"),
    "video/ogg": ("ogg", "ogg"),
}


def ffmpeg_path() -> str | None:
    return shutil.which("ffmpeg")


def strip_video_metadata(source_path: str, target_path: str, content_type: str) -> None:
    """
    Writes a copy of `source_path` without container metadata to `target_path`.
    Raises VideoProcessingFailed when ffmpeg is missing, fails, or writes a file of another type.
    """
    formats = _FORMATS.get(content_type)
    if formats is None:
        raise VideoProcessingFailed()
    demuxer, muxer = formats
    ffmpeg = ffmpeg_path()
    if ffmpeg is None:
        logger.error("Video upload refused: ffmpeg is not installed, so metadata cannot be removed.")
        raise VideoProcessingFailed()

    args = [
        ffmpeg,
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-protocol_whitelist",
        "file",
        "-f",
        demuxer,
        "-i",
        source_path,
        # Video without attached pictures, and audio if there is any.
        "-map",
        "0:V",
        "-map",
        "0:a?",
        "-map_metadata",
        "-1",
        "-map_chapters",
        "-1",
        "-c",
        "copy",
        # Leaves out the encoder version and zeroes the creation time.
        "-fflags",
        "+bitexact",
        "-flags:v",
        "+bitexact",
        "-flags:a",
        "+bitexact",
    ]
    if muxer in ("mp4", "mov"):
        args += ["-movflags", "+faststart"]
    args += ["-f", muxer, "-y", target_path]

    try:
        result = subprocess.run(args, capture_output=True, timeout=FFMPEG_TIMEOUT_SECONDS, check=False)
    except subprocess.TimeoutExpired as exc:
        logger.warning("Video upload refused: ffmpeg timed out after %s seconds.", FFMPEG_TIMEOUT_SECONDS)
        raise VideoProcessingFailed() from exc
    except OSError as exc:
        logger.error("Video upload refused: ffmpeg could not be started: %s", exc)
        raise VideoProcessingFailed() from exc
    if result.returncode != 0:
        logger.warning(
            "Video upload refused: ffmpeg exited with %s: %s",
            result.returncode,
            result.stderr.decode(errors="replace")[-2000:],
        )
        raise VideoProcessingFailed()

    if not os.path.isfile(target_path) or os.path.getsize(target_path) == 0:
        raise VideoProcessingFailed()
    with open(target_path, "rb") as remuxed:
        header = remuxed.read(8192)
    if magic.Magic(mime=True).from_buffer(header) != content_type:
        raise VideoProcessingFailed()
