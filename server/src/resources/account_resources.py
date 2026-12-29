import datetime

import pytz
from flask import current_app, jsonify, request
from flask.views import MethodView
from webargs.flaskparser import parser

from error_handling.http_exceptions.bad_request import BadRequest
from error_handling.http_exceptions.not_found import NotFound
from extensions import db
from marshmallow_schemas.account_settings_schema import account_settings_schema
from marshmallow_schemas.rules_read_status_schema import rules_read_status_list_schema
from messages.messages import ResponseMessage
from models.app_alert_dismissal import AppAlertDismissal
from models.crag import Crag
from models.enums.color_scheme_enum import ColorSchemeEnum
from models.enums.notification_digest_frequency_enum import (
    NotificationDigestFrequencyEnum,
)
from models.region import Region
from models.rules_read_status import RulesReadStatus
from models.sector import Sector
from models.session import Session
from models.user import User
from util.auth_session import (
    end_other_sessions,
    get_session_identity,
    load_request_session,
    session_required,
)
from util.build_rankings import assign_competition_ranks
from util.step_up import require_step_up
from webargs_schemas.account_settings_args import account_settings_args
from webargs_schemas.app_alert_dismissal_args import mark_app_alert_dismissed_args
from webargs_schemas.passkey_args import step_up_fields
from webargs_schemas.rules_read_status_args import mark_rules_read_args


class DeleteOwnUser(MethodView):

    @session_required()
    def delete(self):
        """
        Deletes the currently authenticated user. Not allowed for superadmins.

        Requires the password, or an existing passkey when the account has none. An account
        with a second factor also sends a current code with the password.
        """
        user = User.find_by_email(get_session_identity())
        if user.superadmin:
            raise BadRequest(ResponseMessage.SUPERADMINS_CANNOT_DELETE_OWN_USER.value)
        data = parser.parse(step_up_fields(), request)
        require_step_up(user, data.get("password"), data.get("stepUpCredential"), data.get("secondFactorCode"))

        db.session.delete(user)
        db.session.commit()
        return jsonify(None), 204


class EndOtherSessions(MethodView):

    @session_required()
    def post(self):
        """
        Logs the requesting user out on every other browser and device. This session stays.

        Needs no password or second factor: it only takes access away, so a stolen session
        gains nothing from it, and the owner can use it without a login factor at hand.
        """
        user = User.find_by_email(get_session_identity())
        end_other_sessions(user)
        return jsonify(None), 204


def _iso_utc(value):
    return value.astimezone(pytz.utc).isoformat() if value is not None else None


class GetSessions(MethodView):

    @session_required()
    def get(self):
        """
        The requesting user's logged-in browsers and devices, this one first, then by last use.

        The id is the stored SHA-256 of the session cookie, not the cookie itself, so it
        cannot be used to sign in.
        """
        user = User.find_by_email(get_session_identity())
        current = load_request_session()
        now = datetime.datetime.now(pytz.utc)
        idle_since = now - datetime.timedelta(days=current_app.config["SESSION_IDLE_TIMEOUT_DAYS"])
        # Ended sessions stay stored until they are next looked up, but are no longer listed.
        sessions = Session.query.filter(
            Session.user_id == user.id, Session.expires_at > now, Session.last_used_at > idle_since
        ).all()
        sessions.sort(key=lambda s: (s.id != current.id, -s.last_used_at.timestamp()))
        return (
            jsonify(
                [
                    {
                        "id": s.id,
                        "browser": s.browser,
                        "operatingSystem": s.operating_system,
                        "createdAt": _iso_utc(s.created_at),
                        "lastUsedAt": _iso_utc(s.last_used_at),
                        "current": s.id == current.id,
                    }
                    for s in sessions
                ]
            ),
            200,
        )


class EndSession(MethodView):

    @session_required()
    def delete(self, session_id):
        """
        Logs the requesting user out on one other browser or device. Like ending all other
        sessions, this only takes access away and needs no password or second factor.
        """
        user = User.find_by_email(get_session_identity())
        current = load_request_session()
        if session_id == current.id:
            raise BadRequest(ResponseMessage.CANNOT_END_CURRENT_SESSION.value)
        ended = Session.query.filter(Session.user_id == user.id, Session.id == session_id).delete(
            synchronize_session=False
        )
        if not ended:
            raise NotFound(ResponseMessage.ENTITY_NOT_FOUND.value)
        db.session.commit()
        return jsonify(None), 204


class GetAccountSettings(MethodView):

    @session_required()
    def get(self):
        user = User.find_by_email(get_session_identity())
        return account_settings_schema.dump(user.account_settings), 200


class UpdateAccountSettings(MethodView):

    @session_required()
    def put(self):
        user = User.find_by_email(get_session_identity())
        data = parser.parse(account_settings_args)
        settings = user.account_settings
        was_excluded_from_rankings = settings.exclude_from_rankings
        settings.comment_reply_mails_enabled = data["commentReplyMailsEnabled"]
        settings.mention_mails_enabled = data["mentionMailsEnabled"]
        settings.reaction_notifications_enabled = data["reactionNotificationsEnabled"]
        settings.system_notifications_enabled = data["systemNotificationsEnabled"]
        settings.moderator_task_notifications_enabled = data["moderatorTaskNotificationsEnabled"]
        settings.admin_message_notifications_enabled = data["adminMessageNotificationsEnabled"]
        settings.notification_digest_frequency = NotificationDigestFrequencyEnum(data["notificationDigestFrequency"])
        settings.language = data["language"]
        settings.color_scheme = ColorSchemeEnum(data["colorScheme"])
        settings.exclude_from_rankings = data["excludeFromRankings"]
        settings.todo_list_private = data["todoListPrivate"]
        db.session.add(settings)
        db.session.commit()
        if was_excluded_from_rankings != settings.exclude_from_rankings:
            assign_competition_ranks()
        return account_settings_schema.dump(settings), 200


class GetRulesReadStatus(MethodView):

    @session_required()
    def get(self):
        """
        Returns the caller's rules read-status rows.
        """
        user = User.find_by_email(get_session_identity())
        rows = RulesReadStatus.query.filter_by(user_id=user.id).all()
        return jsonify(rules_read_status_list_schema.dump(rows)), 200


class MarkRulesRead(MethodView):

    @session_required()
    def post(self):
        """
        Marks a topo entity's rules as read for the current user (upsert).
        """
        user = User.find_by_email(get_session_identity())
        data = parser.parse(mark_rules_read_args, request)
        entity_type = data["entityType"]
        entity_id = data["entityId"]
        acknowledged_rules_updated_at = data["acknowledgedRulesUpdatedAt"]

        # Only existing entities get a row, so a user cannot store more rows than there are entities.
        model = {"Region": Region, "Crag": Crag, "Sector": Sector}[entity_type]
        if db.session.get(model, entity_id) is None:
            raise NotFound()

        existing = RulesReadStatus.query.filter_by(
            user_id=user.id,
            entity_type=entity_type,
            entity_id=entity_id,
        ).first()
        now = datetime.datetime.now(pytz.utc)
        if existing:
            existing.read_at = now
            existing.acknowledged_rules_updated_at = acknowledged_rules_updated_at
            db.session.add(existing)
        else:
            row = RulesReadStatus()
            row.user_id = user.id
            row.entity_type = entity_type
            row.entity_id = entity_id
            row.read_at = now
            row.acknowledged_rules_updated_at = acknowledged_rules_updated_at
            db.session.add(row)
        db.session.commit()
        return jsonify(None), 204


class MarkAppAlertDismissed(MethodView):

    @session_required()
    def post(self):
        """
        Marks an app alert as dismissed for the current user (upsert).
        """
        user = User.find_by_email(get_session_identity())
        data = parser.parse(mark_app_alert_dismissed_args, request)
        alert_id = data["alertId"]

        existing = AppAlertDismissal.query.filter_by(
            user_id=user.id,
            alert_id=alert_id,
        ).first()
        now = datetime.datetime.now(pytz.utc)
        if existing:
            existing.dismissed_at = now
            db.session.add(existing)
        else:
            row = AppAlertDismissal()
            row.user_id = user.id
            row.alert_id = alert_id
            row.dismissed_at = now
            db.session.add(row)
        db.session.commit()
        return jsonify(None), 204
