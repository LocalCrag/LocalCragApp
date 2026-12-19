from flask.views import MethodView

from util.auth_session import session_required


class SentryTest(MethodView):

    @session_required(admin=True)
    def get(self):
        """
        Route to test sentry logging. Admins only, so anonymous callers cannot flood the logs
        and the Sentry quota, while a deployed instance can still be checked.
        """
        raise Exception("This is a test exception to test sentry logging.")
