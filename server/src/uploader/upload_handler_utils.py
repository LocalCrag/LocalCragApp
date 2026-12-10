import io
import os
import re
import shutil
import tempfile
from typing import Tuple

from flask import current_app
from werkzeug.datastructures import FileStorage

from uploader.errors import FilesizeLimitExceeded

_SAFE_EXTENSION = re.compile(r"^[a-z0-9]{1,10}$")
_SAFE_UPLOAD_ID = re.compile(r"^[a-f0-9]{32}$")


def get_max_file_size():
    """
    Returns the max allowed filesize. If the server's total body limit is too small, this value is used instead.
    @return:
    """
    if current_app.config["CLIENT_MAX_BODY_SIZE"] < current_app.config["MAX_FILE_SIZE"]:
        return current_app.config["CLIENT_MAX_BODY_SIZE"] * 1024 * 1024
    return current_app.config["MAX_FILE_SIZE"] * 1024 * 1024


def get_max_image_size():
    """
    Returns the max allowed image filesize. If the server's total body limit is too small, this value is used instead.
    @return:
    """
    if current_app.config["CLIENT_MAX_BODY_SIZE"] < current_app.config["MAX_IMAGE_SIZE"]:
        return current_app.config["CLIENT_MAX_BODY_SIZE"] * 1024 * 1024
    return current_app.config["MAX_IMAGE_SIZE"] * 1024 * 1024


def check_filesize_limit(file, max_filesize, temp_folder):
    """
    Checks the files filesize.
    """
    file.seek(0, os.SEEK_END)
    size = file.tell()
    if size > max_filesize:
        post_upload(file, temp_folder)
        raise FilesizeLimitExceeded(max_filesize)


def upload_tmp_root() -> str:
    """
    Directory for in-progress uploads. Kept outside the publicly served uploads folder.
    """
    configured = current_app.config.get("UPLOAD_TMP_DIR")
    root = os.path.abspath(configured) if configured else os.path.join(tempfile.gettempdir(), "localcrag-upload")
    os.makedirs(root, exist_ok=True)
    return root


def safe_filename_extension(filename: str | None) -> str:
    """
    Lowercase extension safe to append to a storage key, or an empty string.
    """
    if not filename or "." not in filename:
        return ""
    extension = filename.rsplit(".", 1)[-1].lower()
    if _SAFE_EXTENSION.fullmatch(extension):
        return extension
    return ""


def display_filename(filename: str | None, fallback: str) -> str:
    """
    Basename kept for display. Path segments are dropped before the name is stored.
    """
    raw = (filename or "").replace("\x00", "").replace("\\", "/")
    name = os.path.basename(raw).strip()
    if name in {"", ".", ".."}:
        name = fallback
    return name[:120]


def store_tmp_file(file: FileStorage, id: str) -> Tuple[str, str, any]:
    """
    Stores the file under a server-generated name inside the temporary folder.
    """
    if not _SAFE_UPLOAD_ID.fullmatch(id or ""):
        raise ValueError("invalid upload id")
    root = os.path.realpath(upload_tmp_root())
    temp_folder = os.path.join(root, id)
    os.makedirs(temp_folder, exist_ok=True)
    extension = safe_filename_extension(file.filename)
    stored_name = f"upload.{extension}" if extension else "upload"
    temp_path = os.path.join(temp_folder, stored_name)
    resolved_path = os.path.realpath(temp_path)
    if os.path.commonpath([root, resolved_path]) != root:
        raise ValueError("upload path escaped the temporary directory")
    file.save(temp_path)
    return temp_folder, temp_path, file


def post_upload(file, temp_folder):
    """
    Closes the file and removes the temporary folder.
    """
    file.close()
    remove_temp_folder(temp_folder)


def remove_temp_folder(temp_folder):
    """
    Cleans the temporary folder after the file upload and processing finished.
    :param temp_folder: The temp folder's path.
    """
    if not temp_folder or not os.path.isdir(temp_folder):
        return
    root = os.path.realpath(upload_tmp_root())
    target = os.path.realpath(temp_folder)
    if target == root or os.path.commonpath([root, target]) != root:
        return
    shutil.rmtree(target)


def payload_size(payload) -> int:
    """Byte length of an upload body without consuming it."""
    if isinstance(payload, (bytes, bytearray)):
        return len(payload)
    position = payload.tell()
    payload.seek(0, os.SEEK_END)
    size = payload.tell()
    payload.seek(position)
    return size


def get_image_bytes(img):
    in_mem_file = io.BytesIO()
    img.save(in_mem_file, format=img.format)
    in_mem_file.seek(0)
    return in_mem_file
