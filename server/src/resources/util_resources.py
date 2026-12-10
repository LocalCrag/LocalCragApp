from flask.views import MethodView

from util.flask_environment import development_only


class SentryTest(MethodView):

    @development_only
    def get(self):
        """
        Route to test sentry logging.
        """
        raise Exception("This is a test exception to test sentry logging.")
