class InvalidFiletypeUploaded(Exception):
    """
    Raised when a file with an invalid type was uploaded.
    """

    pass


class InvalidImageTransform(Exception):
    """
    Raised when a stored file cannot be rotated or cropped.
    """

    pass


class FilesizeLimitExceeded(Exception):
    """
    Raised when a file with a too great size was uploaded.
    """

    def __init__(self, max_filesize):
        self.max_filesize = max_filesize
        super().__init__()


class StorageFull(Exception):
    """Raised when the upload would not fit in the configured disk."""

    pass


class UploadQuotaExceeded(Exception):
    """Raised when a user's files that are not used anywhere yet would pass their upload quota."""

    pass


class TooManyFilesInUpload(Exception):
    """Raised when one upload request carries more files than allowed."""

    def __init__(self, max_files):
        self.max_files = max_files
        super().__init__()


class VideoProcessingFailed(Exception):
    """Raised when the metadata of an uploaded video cannot be removed, so the video is not stored."""

    pass
