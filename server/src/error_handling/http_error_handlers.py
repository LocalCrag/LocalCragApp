from flask import current_app, jsonify, request
from psycopg import DataError as PsycopgDataError
from psycopg.errors import InvalidTextRepresentation
from sqlalchemy.exc import DataError
from werkzeug.exceptions import RequestEntityTooLarge

from error_handling.http_exceptions.bad_request import BadRequest
from error_handling.http_exceptions.conflict import Conflict
from error_handling.http_exceptions.forbidden import Forbidden
from error_handling.http_exceptions.internal_server_error import InternalServerError
from error_handling.http_exceptions.not_found import NotFound
from error_handling.http_exceptions.too_many_requests import TooManyRequests
from error_handling.http_exceptions.unauthorized import Unauthorized
from messages.messages import ResponseMessage


def _is_nul_byte_error(error) -> bool:
    """
    Whether the driver refused a string parameter because it contains a NUL byte.

    psycopg raises this itself before the statement is sent, as a plain DataError without an SQLSTATE.
    """
    return type(error) is PsycopgDataError and error.sqlstate is None and "NUL (0x00)" in str(error)


def setup_http_error_handlers(app):
    """
    Configures all http error handlers for the app.
    :param app: App object to register the callbacks on.
    """

    @app.errorhandler(BadRequest)
    def handle_bad_request(error):
        response = jsonify(error.to_dict())
        response.status_code = error.status_code
        return response

    @app.errorhandler(NotFound)
    def handle_not_found(error):
        response = jsonify(error.to_dict())
        response.status_code = error.status_code
        return response

    @app.errorhandler(Conflict)
    def handle_conflict(error):
        response = jsonify(error.to_dict())
        response.status_code = error.status_code
        return response

    @app.errorhandler(InternalServerError)
    def handle_internal_server_error(error):  # pragma: no cover
        response = jsonify(error.to_dict())
        response.status_code = error.status_code
        return response

    @app.errorhandler(Unauthorized)
    def handle_unauthorized(error):
        response = jsonify(error.to_dict())
        response.status_code = error.status_code
        return response

    @app.errorhandler(Forbidden)
    def handle_forbidden(error):
        response = jsonify(error.to_dict())
        response.status_code = error.status_code
        return response

    @app.errorhandler(TooManyRequests)
    def handle_too_many_requests(error):
        response = jsonify(error.to_dict())
        response.status_code = error.status_code
        return response

    @app.errorhandler(DataError)
    def handle_data_error(error):
        """
        A value from the request that the database cannot read as the column's type, for example an id that is
        no UUID, is the caller's mistake and not a server error. The same goes for a string with a NUL byte,
        which PostgreSQL cannot store or compare in any text column. Other data errors stay server errors.
        """
        if not isinstance(error.orig, InvalidTextRepresentation) and not _is_nul_byte_error(error.orig):
            raise error
        response = jsonify(BadRequest("Invalid id or value").to_dict())
        response.status_code = BadRequest.status_code
        return response

    @app.errorhandler(RequestEntityTooLarge)
    def handle_request_entity_too_large(_error):
        if request.endpoint != "upload.upload_files":
            response = jsonify({"message": ResponseMessage.REQUEST_TOO_LARGE.value, "localCragErrCode": None})
            response.status_code = 413
            return response
        limit = max(int(current_app.config["MAX_FILE_SIZE"]), int(current_app.config["MAX_IMAGE_SIZE"])) * 1024 * 1024
        response = jsonify(
            {
                "message": ResponseMessage.FILESIZE_LIMIT_EXCEEDED.value,
                "localCragErrCode": None,
                "extras": limit,
            }
        )
        response.status_code = 400
        return response
