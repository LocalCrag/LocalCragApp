from collections import Counter, defaultdict
from datetime import datetime, timedelta

import pytz
from flask import current_app, jsonify, make_response, request
from flask.views import MethodView
from sqlalchemy import case, func, or_, select
from sqlalchemy.exc import IntegrityError
from webargs.flaskparser import parser

from error_handling.http_exceptions.bad_request import BadRequest
from error_handling.http_exceptions.conflict import Conflict
from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from helpers.user_helpers import (
    account_blocking_signup,
    create_user,
    drop_pre_activation_sign_ins,
)
from marshmallow_schemas.simple_message_schema import simple_message_schema
from marshmallow_schemas.user_schema import (
    paginated_users_schema,
    user_min_schema,
    user_public_schema,
    user_role_schema,
    user_schema,
)
from messages.marshalling_objects import SimpleMessage
from messages.messages import ResponseMessage
from models.area import Area
from models.ascent import Ascent
from models.comment import Comment
from models.crag import Crag
from models.enums.line_type_enum import LineTypeEnum
from models.enums.publication_status_enum import PublicationStatusEnum
from models.enums.user_promotion_enum import UserPromotionEnum
from models.gallery_image import GalleryImage
from models.instance_settings import InstanceSettings
from models.line import Line
from models.post import Post
from models.ranking import Ranking
from models.reaction import Reaction
from models.sector import Sector
from models.session import Session
from models.user import User
from util.auth_session import (
    clear_session_cookies,
    current_user,
    get_current_user,
    get_session_identity,
    load_request_session,
    session_required,
)
from util.email import (
    notify_credential_change,
    send_change_email_address_email,
    send_create_user_email,
    send_email_change_notice,
    send_registration_attempt_email,
    send_user_registered_email,
)
from util.password_policy import validate_new_password
from util.password_util import generate_password
from util.rate_limit import (
    limit_by_ip,
    limit_mail_recipient,
    limit_public_mail_recipient,
)
from util.regexes import is_valid_email
from util.secret_service import SecretService
from util.step_up import clear_step_up_attempts, count_step_up_attempt, require_step_up
from util.token_hash import issue_link_token, new_link_token
from util.two_factor import (
    clear_authenticator,
    discard_password_reset_challenges,
    require_second_factor,
)
from util.webauthn_passkeys import authenticate_passkey
from webargs_schemas.change_password_args import change_password_args
from webargs_schemas.get_users_args import get_users_args
from webargs_schemas.new_email_args import new_email_args
from webargs_schemas.user_args import (
    user_args,
    user_promotion_args,
    user_registration_args,
)


def _hardest_grade_bump(hardest: dict, line: Line, display_user_grades: bool) -> None:
    """Track max displayed line grade per (line_type, grade_scale)."""
    gv = line.user_grade_value if display_user_grades else line.author_grade_value
    if gv is None or gv <= 0:
        return
    line_type = line.type.value if line.type is not None else None
    if not line_type or not line.grade_scale:
        return
    key = (line_type, line.grade_scale)
    prev = hardest.get(key)
    if prev is None or gv > prev:
        hardest[key] = gv


def _hardest_grades_to_list(hardest: dict) -> list:
    return [{"lineType": lt, "gradeScale": scale, "gradeValue": val} for (lt, scale), val in sorted(hardest.items())]


def _viewer_may_see_private_user(user: User) -> bool:
    """Own account and admins may see email, roles, and security flags."""
    viewer = get_current_user()
    if viewer is None:
        return False
    return viewer.id == user.id or bool(viewer.admin)


class GetUser(MethodView):
    def get(self, user_slug):
        """Public profile. Email, roles, and 2FA status stay off this response."""
        user = User.find_by_slug(user_slug)
        schema = user_schema if _viewer_may_see_private_user(user) else user_public_schema
        return jsonify(schema.dump(user)), 200


class ChangePassword(MethodView):
    @session_required()
    def put(self):
        """
        Changes the requesting user's password.

        An account with a password must send it, and a current code when it has a
        second factor. An account with no password must send an assertion from one
        of its passkeys before a password is set.
        """
        data = parser.parse(change_password_args, request)
        user = User.find_by_email(get_session_identity())
        if not user:
            raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
        old_password = data.get("oldPassword") or ""
        if user.password is None and old_password:
            raise Unauthorized(ResponseMessage.OLD_PASSWORD_INCORRECT.value)
        require_step_up(user, old_password, data.get("stepUpCredential"), data.get("secondFactorCode"))
        validate_new_password(data["newPassword"])
        change = "password_set" if user.password is None else "password_changed"
        user.password = User.generate_hash(data["newPassword"])
        user.mark_password_changed()
        # A link issued before this change must not set another password or move the address.
        _drop_reset_link(user)
        _clear_pending_email(user)
        current = load_request_session()
        Session.revoke_others_for_user(user.id, current.id if current is not None else None)
        db.session.add(user)
        db.session.commit()
        notify_credential_change(user, change)
        simple_message = SimpleMessage(ResponseMessage.PASSWORD_CHANGED.value)
        return simple_message_schema.dump(simple_message), 201


def _counts_by_creator(model, user_ids, *filters):
    if not user_ids:
        return {}
    query = db.session.query(model.created_by_id, func.count(model.id)).filter(model.created_by_id.in_(user_ids))
    for criterion in filters:
        query = query.filter(criterion)
    return {user_id: count for user_id, count in query.group_by(model.created_by_id)}


def _attach_user_activity_counts(users: list[User]):
    if not users:
        return
    user_ids = [user.id for user in users]
    ascent_counts = _counts_by_creator(Ascent, user_ids)
    comment_counts = _counts_by_creator(Comment, user_ids, Comment.is_deleted.is_(False))
    gallery_counts = _counts_by_creator(GalleryImage, user_ids)
    reaction_counts = _counts_by_creator(Reaction, user_ids)
    for user in users:
        user.ascent_count = int(ascent_counts.get(user.id, 0))
        user.comment_count = int(comment_counts.get(user.id, 0))
        user.gallery_upload_count = int(gallery_counts.get(user.id, 0))
        user.reaction_count = int(reaction_counts.get(user.id, 0))


def _activity_count(model, *filters):
    return (
        select(func.count(model.id)).where(model.created_by_id == User.id, *filters).correlate(User).scalar_subquery()
    )


def _role_rank():
    return case(
        (User.superadmin.is_(True), 4),
        (User.admin.is_(True), 3),
        (User.moderator.is_(True), 2),
        (User.member.is_(True), 1),
        else_=0,
    )


def _apply_user_list_filters(query, args):
    q = (args.get("q") or "").strip()
    if q:
        escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        query = query.filter(
            or_(
                User.firstname.ilike(pattern, escape="\\"),
                User.lastname.ilike(pattern, escape="\\"),
                User.email.ilike(pattern, escape="\\"),
                func.concat(User.firstname, " ", User.lastname).ilike(pattern, escape="\\"),
            )
        )
    role = args.get("role") or ""
    if role == "superadmin":
        query = query.filter(User.superadmin.is_(True))
    elif role == "admin":
        query = query.filter(User.admin.is_(True), User.superadmin.is_(False))
    elif role == "moderator":
        query = query.filter(User.moderator.is_(True), User.admin.is_(False))
    elif role == "member":
        query = query.filter(User.member.is_(True), User.moderator.is_(False))
    elif role == "user":
        query = query.filter(
            User.superadmin.is_(False),
            User.admin.is_(False),
            User.moderator.is_(False),
            User.member.is_(False),
        )
    return query


def _user_list_order(args):
    descending = args.get("order") == "desc"
    sort = args.get("sort") or "name"
    if sort == "name":
        direction = "desc" if descending else "asc"
        return (
            getattr(User.firstname, direction)(),
            getattr(User.lastname, direction)(),
            User.id.asc(),
        )
    if sort == "role":
        column = _role_rank()
    elif sort == "lastSeen":
        column = User.last_seen_at
    elif sort == "ascents":
        column = _activity_count(Ascent)
    elif sort == "comments":
        column = _activity_count(Comment, Comment.is_deleted.is_(False))
    elif sort == "gallery":
        column = _activity_count(GalleryImage)
    else:
        column = _activity_count(Reaction)
    if sort == "lastSeen":
        ordered = column.desc().nullslast() if descending else column.asc().nullsfirst()
    else:
        ordered = column.desc() if descending else column.asc()
    return ordered, User.id.asc()


class GetModerators(MethodView):
    @session_required(moderator=True)
    def get(self):
        """Names of moderator accounts, for assigning and filtering tasks."""
        users = User.query.filter(User.moderator.is_(True)).order_by(User.firstname.asc(), User.lastname.asc()).all()
        return jsonify(user_min_schema.dump(users)), 200


class GetUsers(MethodView):
    @session_required(moderator=True)
    def get(self):
        """Returns one page of the user directory. Admins only."""
        args = parser.parse(get_users_args, request, location="query")
        if not current_user.admin:
            raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
        query = _apply_user_list_filters(select(User), args)
        query = query.order_by(*_user_list_order(args))
        paginated = db.paginate(query, page=args["page"], per_page=args["perPage"], error_out=False)
        _attach_user_activity_counts(paginated.items)
        return jsonify(paginated_users_schema.dump(paginated)), 200


def _registration_notice():
    """Same body for a new registration and an address that already has an account."""
    return simple_message_schema.dump(SimpleMessage(ResponseMessage.REGISTRATION_NOTICE.value)), 200


def _notify_admins_of_registration(app, user_id, user_count):
    """Sends the new-user notices after the registrant already has a response.

    A failure here is logged. The registration result depends only on the mail
    to the person who signed up.
    """
    with app.app_context():
        try:
            user = db.session.get(User, user_id)
            if user is None:
                return
            for admin in User.get_admins():
                try:
                    send_user_registered_email(user, admin, user_count)
                except Exception:
                    app.logger.exception("Failed to send a new-user notice to admin %s", admin.id)
        except Exception:
            app.logger.exception("Failed to send new-user notices")


class ResendUserCreateMail(MethodView):

    @session_required(admin=True)
    def put(self, user_id):
        """
        Resends the user created mail for a user. The password is re-generated in this step. Only works for
        inactive users. Admins only, because it replaces the password a self-registered user chose.
        """
        user: User = User.find_by_id(user_id)

        if user.activated:
            raise BadRequest(ResponseMessage.USER_ALREADY_ACTIVATED.value)

        # Checked before the password changes, so a refused request leaves the account as it was.
        limit_mail_recipient("create-user-mail-recipient", user.email)

        password = generate_password()
        user.password = User.generate_hash(password)
        # Whoever signed up with this address may not own it. The mailed password becomes the only way in.
        drop_pre_activation_sign_ins(user)
        token, user.activation_hash, user.activation_hash_created = issue_link_token("activation", user.email)
        db.session.add(user)
        db.session.commit()
        send_create_user_email(password, user, token)

        return jsonify(None)


class DeleteUser(MethodView):  # pragma: no cover

    @session_required(admin=True)
    def delete(self, user_id):
        """
        Deletes a User.
        :param user_id: ID of the User to delete.
        """

        user_to_delete: User = User.find_by_id(user_id)
        request_user = User.find_by_email(get_session_identity())

        if user_to_delete.id == request_user.id:
            # Own user can only be deleted via account settings
            raise BadRequest(ResponseMessage.CANNOT_DELETE_OWN_USER.value)

        if user_to_delete.admin and not request_user.superadmin:
            raise Unauthorized(ResponseMessage.ONLY_SUPERADMINS_CAN_DELETE_OTHER_ADMINS.value)

        db.session.delete(user_to_delete)
        db.session.commit()
        return jsonify(None), 204


class ClearUserAuthenticator(MethodView):
    @session_required(admin=True)
    def delete(self, user_id):
        """
        Removes another account's authenticator secret.

        A stolen session can no longer enroll one, and password reset clears one
        that was already stored. This is the path for an admin to do the same
        without resetting the password. A regular admin cannot clear an admin.
        An admin cannot clear their own here: the account settings do that and
        require the password or a passkey.
        """
        user: User = User.find_by_id(user_id)
        actor = User.find_by_email(get_session_identity())
        if user.id == actor.id:
            # Own authenticator is turned off in account settings, which asks for the password
            raise BadRequest(ResponseMessage.CANNOT_CLEAR_OWN_AUTHENTICATOR.value)
        if user.superadmin or (user.admin and not actor.superadmin):
            raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)
        had_authenticator = user.totp_secret is not None
        clear_authenticator(user)
        db.session.add(user)
        db.session.commit()
        if had_authenticator:
            notify_credential_change(user, "authenticator_cleared")
        return user_schema.dump(user), 200


EMAIL_CHANGE_LINK_LIFETIME = timedelta(days=1)


def _pending_email_change_expired(user: User) -> bool:
    """True when the user's email change links are older than their lifetime."""
    if user.new_email_hash_created is None:
        return True
    created = user.new_email_hash_created
    if created.tzinfo is None:
        created = pytz.utc.localize(created)
    return datetime.now(pytz.utc) - created >= EMAIL_CHANGE_LINK_LIFETIME


def _email_belongs_to_someone_else(email, user) -> bool:
    """True when another account already uses this address."""
    if not email:
        return False
    owner = User.find_by_email(email.lower())
    return owner is not None and owner.id != user.id


def _email_reserved_by_someone_else(email, user) -> bool:
    """True when another account uses this address or waits for a valid change to it.

    Another account's expired pending change to the address is dropped, so it
    cannot hold the address forever.
    """
    if _email_belongs_to_someone_else(email, user):
        return True
    pending_owner = User.query.filter(User.new_email == email.lower(), User.id != user.id).first()
    if pending_owner is None:
        return False
    if _pending_email_change_expired(pending_owner):
        _clear_pending_email(pending_owner)
        db.session.add(pending_owner)
        db.session.flush()
        return False
    return True


def _start_email_change(user: User, email: str) -> tuple[str, str] | None:
    """Stores a pending change to `email` and returns its (confirm, cancel) tokens.

    Returns None, with the user's pending change cleared, when the address is taken
    or reserved by another account's valid pending change.
    """
    if _email_reserved_by_someone_else(email, user):
        _clear_pending_email(user)
        return None
    # Flush the other edits first, so a failed savepoint does not discard them.
    db.session.add(user)
    db.session.flush()
    try:
        with db.session.begin_nested():
            user.new_email = email
            # Separate tokens: the current inbox must not be able to confirm the change.
            confirm_token, user.new_email_hash = new_link_token()
            cancel_token, user.new_email_cancel_hash = new_link_token()
            user.new_email_hash_created = datetime.now(pytz.utc)
    except IntegrityError:
        # Another request reserved the address after the check above.
        _clear_pending_email(user)
        return None
    return confirm_token, cancel_token


class UpdateAccount(MethodView):

    @session_required()
    def put(self):
        user_data = parser.parse(user_args, request)
        user = User.find_by_email(get_session_identity())  # You can only edit your own user!

        email_canonical = user_data["email"].lower()
        if not is_valid_email(email_canonical):
            raise BadRequest(ResponseMessage.EMAIL_INVALID.value)

        user.avatar_id = user_data["avatar"]
        user.firstname = user_data["firstname"]
        user.lastname = user_data["lastname"]

        if user.email != email_canonical:
            # Same response either way, and only after the account holder proves
            # they still have the password or passkey. A session cookie is not enough.
            _require_email_change_proof(user, user_data)
            tokens = _start_email_change(user, email_canonical)
            if tokens is not None:
                confirm_token, cancel_token = tokens
                send_change_email_address_email(user, confirm_token)
                send_email_change_notice(user, cancel_token)

        db.session.add(user)
        db.session.commit()
        return user_schema.dump(user), 200


def _clear_pending_email(user: User):
    user.new_email = None
    user.new_email_hash = None
    user.new_email_cancel_hash = None
    user.new_email_hash_created = None


def _drop_reset_link(user: User):
    """Retires the reset link and any reset that is waiting on an email code."""
    user.reset_password_hash = None
    user.reset_password_hash_created = None
    discard_password_reset_challenges(user.id)


def _require_email_change_proof(user: User, user_data: dict):
    """
    Password, or a passkey when the account has no password. Shares the step-up limit.
    With the password an account that has a second factor also sends a current code.
    """
    count_step_up_attempt(user)
    if user.password is not None:
        password = user_data.get("currentPassword") or ""
        if not password or not User.verify_hash(password, user.password):
            raise Unauthorized(ResponseMessage.OLD_PASSWORD_INCORRECT.value)
        require_second_factor(user, user_data.get("secondFactorCode"))
        clear_step_up_attempts(user)
        return
    credential = user_data.get("passkey")
    if not credential:
        raise Unauthorized(ResponseMessage.WRONG_CREDENTIALS.value)
    authenticated = authenticate_passkey(credential)
    if authenticated.id != user.id:
        db.session.rollback()
        raise Unauthorized(ResponseMessage.WRONG_CREDENTIALS.value)
    clear_step_up_attempts(user)


def _user_for_pending_email_change(user: User | None) -> User:
    if not user:
        raise Unauthorized(ResponseMessage.NEW_EMAIL_HASH_INVALID.value)
    if not user.activated:
        raise Unauthorized(ResponseMessage.USER_NOT_ACTIVATED.value)
    if _email_belongs_to_someone_else(user.new_email, user):
        _clear_pending_email(user)
        db.session.add(user)
        db.session.commit()
        raise Unauthorized(ResponseMessage.NEW_EMAIL_HASH_INVALID.value)
    if _pending_email_change_expired(user):
        raise Unauthorized(ResponseMessage.NEW_EMAIL_HASH_INVALID.value)
    return user


class ChangeEmail(MethodView):
    def put(self):
        """Applies a pending email change. Does not sign anyone in."""
        data = parser.parse(new_email_args, request)
        user = _user_for_pending_email_change(User.find_by_new_email_hash(data["newEmailHash"]))
        user.email = user.new_email
        _clear_pending_email(user)
        # The reset link was mailed to the previous inbox.
        _drop_reset_link(user)
        Session.revoke_all_for_user(user.id)
        db.session.add(user)
        db.session.commit()
        response = jsonify(simple_message_schema.dump(SimpleMessage(ResponseMessage.EMAIL_CHANGED.value)))
        clear_session_cookies(response)
        return response, 200


class CancelEmailChange(MethodView):
    def put(self):
        """Drops a pending email change. Does not sign anyone in."""
        data = parser.parse(new_email_args, request)
        # Only the token mailed to the current address cancels. It cannot confirm.
        user = _user_for_pending_email_change(User.find_by_new_email_cancel_hash(data["newEmailHash"]))
        _clear_pending_email(user)
        db.session.add(user)
        db.session.commit()
        return simple_message_schema.dump(SimpleMessage(ResponseMessage.EMAIL_CHANGE_CANCELLED.value)), 200


class RegisterUser(MethodView):

    @limit_by_ip("register", 5, 60 * 60)
    def post(self):
        user_data = parser.parse(user_registration_args, request)
        email_canonical = user_data["email"].lower()

        if not is_valid_email(email_canonical):
            raise BadRequest(ResponseMessage.EMAIL_INVALID.value)

        password = user_data.get("password") or ""
        validate_new_password(password)
        limit_public_mail_recipient("signup-recipient", email_canonical)

        existing_user = account_blocking_signup(email_canonical)
        if existing_user:
            # Same password-hash cost as creating an account.
            User.generate_hash(password)
            send_registration_attempt_email(existing_user)
            return _registration_notice()

        created_user = create_user(user_data)
        app = current_app._get_current_object()
        user_id = created_user.id
        user_count = User.get_user_count()
        response = make_response(_registration_notice())
        response.call_on_close(lambda: _notify_admins_of_registration(app, user_id, user_count))
        return response


class PromoteUser(MethodView):

    @session_required(moderator=True)
    def put(self, user_id):
        promotion_data = parser.parse(user_promotion_args, request)
        own_user = User.find_by_email(get_session_identity())
        user: User = User.find_by_id(user_id)

        if user.superadmin:
            raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)

        if own_user.id == user.id:
            raise Conflict(ResponseMessage.CANNOT_PROMOTE_OWN_USER.value)

        # A new signup replaces an unactivated account, so a role given before activation would not last.
        if not user.activated:
            raise BadRequest(ResponseMessage.USER_NOT_ACTIVATED.value)

        # The user list only lets a superadmin change an admin. A regular admin cannot.
        if user.admin and not own_user.superadmin:
            raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)

        target = promotion_data["promotionTarget"]
        # Moderators may set USER or MEMBER, and only on accounts below moderator.
        # Granting moderator or admin, or changing an existing moderator, requires an admin.
        staff_target = target in (UserPromotionEnum.MODERATOR, UserPromotionEnum.ADMIN)
        if not own_user.admin and (user.moderator or staff_target):
            raise Unauthorized(ResponseMessage.UNAUTHORIZED.value)

        # We always set multiple properties, so we can later easily check permissions by a single bool value
        if promotion_data["promotionTarget"] == UserPromotionEnum.USER:
            user.admin = False
            user.moderator = False
            user.member = False
        if promotion_data["promotionTarget"] == UserPromotionEnum.MEMBER:
            user.admin = False
            user.moderator = False
            user.member = True
        if promotion_data["promotionTarget"] == UserPromotionEnum.MODERATOR:
            user.admin = False
            user.moderator = True
            user.member = True
        if promotion_data["promotionTarget"] == UserPromotionEnum.ADMIN:
            user.admin = True
            user.moderator = True
            user.member = True

        db.session.add(user)
        db.session.commit()
        # Moderators may change roles but not read account data such as the email
        # address or the two-factor state, so the answer carries the roles only.
        return user_role_schema.dump(user), 200


class GetUserGrades(MethodView):

    def get(self, user_slug):
        instance_settings = InstanceSettings.return_it()
        user_id = User.get_id_by_slug(user_slug)
        grade_col = Line.user_grade_value if instance_settings.display_user_grades else Line.author_grade_value
        query = (
            db.session.query(Line.type, Line.grade_scale, grade_col, Ascent.flash)
            .join(Ascent, Ascent.line_id == Line.id)
            .filter(
                Ascent.created_by_id == user_id,
                Line.publication_status == PublicationStatusEnum.PUBLISHED,
            )
        )
        query = SecretService.apply_line_filter(query)
        result = query.all()
        response_data = {
            LineTypeEnum.BOULDER.value: defaultdict(Counter),
            LineTypeEnum.SPORT.value: defaultdict(Counter),
            LineTypeEnum.TRAD.value: defaultdict(Counter),
        }
        flash_data = {
            LineTypeEnum.BOULDER.value: defaultdict(Counter),
            LineTypeEnum.SPORT.value: defaultdict(Counter),
            LineTypeEnum.TRAD.value: defaultdict(Counter),
        }
        for lineType, gradeScale, gradeValue, flash in result:
            response_data[lineType.value][gradeScale].update({gradeValue: 1})
            if flash:
                flash_data[lineType.value][gradeScale].update({gradeValue: 1})

        return jsonify({"distribution": response_data, "flashDistribution": flash_data}), 200


class GetUserStatistics(MethodView):
    """Aggregate climbing, social, and moderation stats for the public user profile."""

    def get(self, user_slug):
        user = User.find_by_slug(user_slug)
        user_id = user.id
        excluded_from_rankings = bool(user.account_settings and user.account_settings.exclude_from_rankings)
        instance_settings = InstanceSettings.return_it()
        display_user_grades = bool(instance_settings.display_user_grades)

        ascents_query = (
            db.session.query(Ascent, Line)
            .join(Line, Ascent.line_id == Line.id)
            .filter(
                Ascent.created_by_id == user_id,
                Line.publication_status == PublicationStatusEnum.PUBLISHED,
            )
        )
        ascents_query = SecretService.apply_line_filter(ascents_query)
        pairs = ascents_query.all()

        hardest_ascent: dict = {}
        hardest_flash: dict = {}
        hardest_fa: dict = {}

        ascents_per_year: dict[str, int] = {}
        # Ranking points per session day and scale. Projects (grade <= 0) are not points.
        session_grades: dict[tuple[str, str, str], list[int]] = defaultdict(list)
        total = 0
        flash_count = 0
        fa_count = 0
        soft_count = 0
        hard_count = 0
        upgrades = 0
        downgrades = 0
        biggest_upgrade_grades = 0
        biggest_downgrade_grades = 0

        for ascent, line in pairs:
            total += 1
            _hardest_grade_bump(hardest_ascent, line, display_user_grades)
            if ascent.flash:
                flash_count += 1
                _hardest_grade_bump(hardest_flash, line, display_user_grades)
            if ascent.fa:
                fa_count += 1
                _hardest_grade_bump(hardest_fa, line, display_user_grades)
            if ascent.soft:
                soft_count += 1
            if ascent.hard:
                hard_count += 1
            if ascent.ascent_date is not None:
                y = str(ascent.ascent_date.year)
                ascents_per_year[y] = ascents_per_year.get(y, 0) + 1

            ref = line.user_grade_value if display_user_grades else line.author_grade_value
            if (
                ascent.ascent_date is not None
                and ref is not None
                and ref > 0
                and line.type is not None
                and line.grade_scale
            ):
                session_grades[(ascent.ascent_date.isoformat(), line.type.value, line.grade_scale)].append(int(ref))
            if ref > 0 and ascent.grade_value > 0:
                if ascent.grade_value > ref:
                    upgrades += 1
                    biggest_upgrade_grades = max(biggest_upgrade_grades, ascent.grade_value - ref)
                elif ascent.grade_value < ref:
                    downgrades += 1
                    biggest_downgrade_grades = max(biggest_downgrade_grades, ref - ascent.grade_value)

        flash_percent = round((flash_count / total) * 100, 1) if total else 0.0
        soft_percent = round((soft_count / total) * 100, 1) if total else 0.0
        hard_percent = round((hard_count / total) * 100, 1) if total else 0.0

        global_rank_top10_by_line_type = {}
        global_rank_top50_by_line_type = {}
        global_rank_total_count_by_line_type = {}
        global_ranks = []
        rankings_by_type = defaultdict(list)
        if not excluded_from_rankings:
            ranking_rows = (
                Ranking.query.filter(
                    Ranking.user_id == user_id,
                    Ranking.crag_id.is_(None),
                    Ranking.sector_id.is_(None),
                    Ranking.secret.is_(False),
                )
                .order_by(Ranking.type, Ranking.scale)
                .all()
            )
            for ranking in ranking_rows:
                rankings_by_type[ranking.type].append(ranking)
                if ranking.rank_top_10 is None and ranking.rank_top_50 is None and ranking.rank_total_count is None:
                    continue
                global_ranks.append(
                    {
                        "lineType": ranking.type.value,
                        "gradeScale": ranking.scale,
                        "rankTop10": ranking.rank_top_10,
                        "rankTop50": ranking.rank_top_50,
                        "rankTotalCount": ranking.rank_total_count,
                    }
                )
        for lt in LineTypeEnum:
            if excluded_from_rankings:
                global_rank_top10_by_line_type[lt.value] = None
                global_rank_top50_by_line_type[lt.value] = None
                global_rank_total_count_by_line_type[lt.value] = None
                continue
            # One number per line type only when that type has a single scale.
            rows = rankings_by_type[lt]
            ranking = rows[0] if len(rows) == 1 else None
            global_rank_top10_by_line_type[lt.value] = ranking.rank_top_10 if ranking else None
            global_rank_top50_by_line_type[lt.value] = ranking.rank_top_50 if ranking else None
            global_rank_total_count_by_line_type[lt.value] = ranking.rank_total_count if ranking else None

        comments_count = (
            db.session.query(func.count(Comment.id))
            .filter(Comment.created_by_id == user_id, Comment.is_deleted.is_(False))
            .scalar()
        )
        # Emoji reactions this user placed (Reaction.created_by_id), not reactions on their own content.
        reactions_count = db.session.query(func.count(Reaction.id)).filter(Reaction.created_by_id == user_id).scalar()
        gallery_images_uploaded = (
            db.session.query(func.count(GalleryImage.id)).filter(GalleryImage.created_by_id == user_id).scalar()
        )

        crags_created = Crag.query.filter(Crag.created_by_id == user_id)
        sectors_created = Sector.query.filter(Sector.created_by_id == user_id)
        areas_created = Area.query.filter(Area.created_by_id == user_id)
        lines_created = Line.query.filter(
            Line.created_by_id == user_id,
            Line.publication_status.in_((PublicationStatusEnum.PUBLISHED, PublicationStatusEnum.ARCHIVED)),
        )
        moderation = {
            "cragsCreated": SecretService.apply_topo_entity_filter(crags_created, Crag).count(),
            "sectorsCreated": SecretService.apply_topo_entity_filter(sectors_created, Sector).count(),
            "areasCreated": SecretService.apply_topo_entity_filter(areas_created, Area).count(),
            "linesCreated": SecretService.apply_line_filter(lines_created).count(),
            "postsWritten": Post.query.filter(Post.created_by_id == user_id).count(),
        }

        payload = {
            "ascentsPerYear": dict(sorted(ascents_per_year.items(), key=lambda kv: kv[0])),
            "sessions": [
                {
                    "date": date,
                    "lineType": line_type,
                    "gradeScale": grade_scale,
                    "grades": sorted(grades, reverse=True),
                }
                for (date, line_type, grade_scale), grades in sorted(session_grades.items())
            ],
            "ascentTotals": {
                "total": total,
                "flashCount": flash_count,
                "flashPercent": flash_percent,
                "faCount": fa_count,
                "upgradeCount": upgrades,
                "downgradeCount": downgrades,
                "biggestUpgradeGrades": biggest_upgrade_grades,
                "biggestDowngradeGrades": biggest_downgrade_grades,
                "hardestAscentGrades": _hardest_grades_to_list(hardest_ascent),
                "hardestFlashGrades": _hardest_grades_to_list(hardest_flash),
                "hardestFaGrades": _hardest_grades_to_list(hardest_fa),
                "softPercent": soft_percent,
                "hardPercent": hard_percent,
            },
            "globalRankByLineType": global_rank_top10_by_line_type,
            "globalRankTop50ByLineType": global_rank_top50_by_line_type,
            "globalRankTotalCountByLineType": global_rank_total_count_by_line_type,
            "globalRanks": global_ranks,
            "social": {
                "commentsCount": int(comments_count or 0),
                "reactionsCount": int(reactions_count or 0),
                "galleryImagesUploaded": int(gallery_images_uploaded or 0),
            },
            "moderation": moderation,
        }
        return jsonify(payload), 200
