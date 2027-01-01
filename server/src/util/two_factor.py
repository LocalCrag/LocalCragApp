import base64
import hashlib
import hmac
import io
import logging
import secrets
import struct
import time
import urllib.parse
from datetime import datetime, timedelta
from typing import NamedTuple

import pytz
import qrcode
from flask import current_app
from sqlalchemy import or_

from error_handling.http_exceptions.bad_request import BadRequest
from error_handling.http_exceptions.too_many_requests import TooManyRequests
from error_handling.http_exceptions.unauthorized import Unauthorized
from extensions import db
from messages.messages import ResponseMessage
from models.instance_settings import InstanceSettings
from models.two_factor_challenge import TwoFactorChallenge
from models.user import User
from util.email import send_two_factor_email
from util.rate_limit import (
    clear_account_limit,
    clear_failures,
    count_account_attempt,
    failures_limit_reached,
    limit_by_account,
    limit_by_account_and_address,
)
from util.token_hash import hash_token
from util.totp_secret_box import (
    TotpKeyMissing,
    TotpSecretUnreadable,
    open_totp_secret,
    seal_totp_secret,
    totp_encryption_available,
)

logger = logging.getLogger(__name__)

CHALLENGE_TTL = timedelta(minutes=10)
EMAIL_CODE_TTL = timedelta(minutes=10)
MAX_ATTEMPTS = 5
# A new challenge starts with a fresh MAX_ATTEMPTS, so codes are also counted per user
# across all challenges. Each client address gets a few, so someone who knows the password
# cannot use up the owner's attempts. All addresses together get more, which still bounds
# guessing from many addresses. That ceiling does not apply to an address that completed a
# sign-in to the account before (see util.rate_limit.remember_known_address). A correct code
# clears the count of its own address only. The counters are keyed by the account email,
# the same key the known addresses are stored under.
ACCOUNT_BUCKET = "two-factor-account"
ADDRESS_MAX_ATTEMPTS = 10
ACCOUNT_MAX_ATTEMPTS = 30
ACCOUNT_WINDOW_SECONDS = 60 * 60

# Codes from the current authenticator that a signed-in user sends to replace it or turn it
# off (see require_current_totp). Counted per user, apart from the login codes, so nothing
# but a correct current code clears the count.
CURRENT_CODE_BUCKET = "two-factor-current-code"
CURRENT_CODE_MAX_ATTEMPTS = 10
CURRENT_CODE_WINDOW_SECONDS = 60 * 60


# Tries for one emailed step-up code (see require_second_factor). The code stops matching
# when they are used up. This cap does not depend on RATE_LIMIT_ENABLED either.
STEP_UP_EMAIL_BUCKET = "two-factor-step-up-email"

# Wrong codes for one email setup code. The code is discarded when they are used up.
# Unlike the login limits above, this cap does not depend on RATE_LIMIT_ENABLED.
SETUP_BUCKET = "two-factor-email-setup"

# Login code mails for one user. One client address may ask for a few and all addresses
# together for more, so one client cannot use up the mails of the account owner.
CODE_MAIL_BUCKET = "two-factor-mail"
CODE_MAIL_ADDRESS_MAX = 5
CODE_MAIL_ACCOUNT_MAX = 15
CODE_MAIL_WINDOW_SECONDS = 10 * 60


def _limit_code_mails(user: User) -> None:
    """Login code mails per user and client address, whether a login or a resend asks for them."""
    limit_by_account_and_address(
        CODE_MAIL_BUCKET, user.email, CODE_MAIL_ADDRESS_MAX, CODE_MAIL_ACCOUNT_MAX, CODE_MAIL_WINDOW_SECONDS
    )


def _reject_if_account_locked(user: User) -> None:
    """While the code attempts of this client or of the user are used up, no new challenge or mail is started."""
    if failures_limit_reached(
        ACCOUNT_BUCKET, user.email, ADDRESS_MAX_ATTEMPTS, ACCOUNT_MAX_ATTEMPTS, ACCOUNT_WINDOW_SECONDS
    ):
        raise TooManyRequests(ResponseMessage.TOO_MANY_REQUESTS.value)


def user_has_two_factor(user: User) -> bool:
    return bool(user.totp_secret) or bool(user.email_two_factor_enabled)


def generate_numeric_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def generate_totp_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def hash_code(code: str) -> str:
    salt = secrets.token_hex(8)
    digest = hashlib.sha256(f"{salt}:{code}".encode()).hexdigest()
    return f"{salt}${digest}"


def code_matches(stored: str | None, code: str) -> bool:
    if not stored or "$" not in stored:
        return False
    salt, digest = stored.split("$", 1)
    candidate = hashlib.sha256(f"{salt}:{code.strip()}".encode()).hexdigest()
    return secrets.compare_digest(candidate, digest)


def _decode_secret(secret: str) -> bytes:
    padded = secret.strip().upper()
    padded += "=" * ((8 - len(padded) % 8) % 8)
    return base64.b32decode(padded, casefold=True)


def _hotp(secret: bytes, counter: int) -> str:
    digest = hmac.new(secret, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    window = bytes(digest[index] for index in range(offset, offset + 4))
    binary = struct.unpack(">I", window)[0] & 0x7FFFFFFF
    return f"{binary % 1_000_000:06d}"


def match_totp(secret: str | None, code: str, last_counter: int | None) -> int | None:
    """
    Returns the matched time counter, or None. A counter at or below last_counter is rejected
    so the same authenticator code cannot be used twice. secret is the stored, encrypted value.

    A secret that cannot be read, because TOTP_ENCRYPTION_KEY was changed or removed, matches no
    code. The user then signs in with an emailed code or a reset link and sets the authenticator
    up again.
    """
    try:
        secret = open_totp_secret(secret)
    except (TotpSecretUnreadable, TotpKeyMissing):
        logger.error(
            "An authenticator secret cannot be read: TOTP_ENCRYPTION_KEY is missing or is not the key "
            "the secret was stored with. No authenticator code is accepted for this user."
        )
        return None
    if not secret:
        return None
    normalized = code.strip()
    if len(normalized) != 6 or not normalized.isdigit():
        return None
    key = _decode_secret(secret)
    current = int(time.time()) // 30
    for counter in (current - 1, current, current + 1):
        if last_counter is not None and counter <= last_counter:
            continue
        if secrets.compare_digest(_hotp(key, counter), normalized):
            return counter
    return None


def provisioning_uri(secret: str, email: str, issuer: str) -> str:
    label = urllib.parse.quote(f"{issuer}:{email}")
    query = urllib.parse.urlencode(
        {"secret": secret, "issuer": issuer, "algorithm": "SHA1", "digits": "6", "period": "30"}
    )
    return f"otpauth://totp/{label}?{query}"


def qr_data_uri(data: str) -> str:
    image = qrcode.make(data)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def _now() -> datetime:
    return datetime.now(pytz.utc)


def _aware(value: datetime | None) -> datetime | None:
    if value is not None and value.tzinfo is None:
        return pytz.utc.localize(value)
    return value


def issuer_name() -> str:
    settings = InstanceSettings.return_it()
    name = (settings.instance_name or "").strip() if settings else ""
    return name or current_app.config.get("INSTANCE_NAME") or "LocalCrag"


def start_totp_setup(user: User) -> dict:
    if not totp_encryption_available():
        raise BadRequest(ResponseMessage.TOTP_NOT_CONFIGURED.value)
    secret = generate_totp_secret()
    user.totp_pending_secret = seal_totp_secret(secret)
    db.session.add(user)
    db.session.commit()
    uri = provisioning_uri(secret, user.email, issuer_name())
    return {"secret": secret, "otpauthUri": uri, "qrCode": qr_data_uri(uri)}


def confirm_totp_setup(user: User, code: str, current_code: str | None = None) -> None:
    """
    Turns the pending secret on when code matches it. Replacing an active secret
    also uses up current_code from that secret (see require_current_totp).
    """
    counter = match_totp(user.totp_pending_secret, code, None)
    if counter is None:
        raise BadRequest(ResponseMessage.TWO_FACTOR_CODE_INVALID.value)
    require_current_totp(user, current_code)
    user.totp_secret = user.totp_pending_secret
    user.totp_pending_secret = None
    user.totp_last_counter = counter
    db.session.add(user)
    db.session.commit()


def clear_authenticator(user: User) -> None:
    """Removes the authenticator secret. The caller commits."""
    user.totp_secret = None
    user.totp_pending_secret = None
    user.totp_last_counter = None


def _use_current_totp(user: User, code: str) -> bool:
    """
    Whether code is a live code of the current secret. A match is used up like a login code:
    totp_last_counter advances, so the same code is rejected afterwards, here and at login.
    The update only applies while the stored counter is still lower, so two parallel
    requests cannot both use one code. The caller commits.
    """
    counter = match_totp(user.totp_secret, code, user.totp_last_counter)
    if counter is None:
        return False
    updated = User.query.filter(
        User.id == user.id,
        or_(User.totp_last_counter.is_(None), User.totp_last_counter < counter),
    ).update({User.totp_last_counter: counter}, synchronize_session="fetch")
    return bool(updated)


def require_current_totp(user: User, code: str | None) -> None:
    """
    Changing or removing the authenticator requires a live code from the current secret.

    The code is used up (see _use_current_totp). The caller commits.

    Each code sent counts toward CURRENT_CODE_MAX_ATTEMPTS for the user, and only a correct
    code clears the count. The password check before this call does not, so someone who holds
    a session and the password still cannot guess codes without limit. A request without a
    code is refused without counting.
    """
    if not user.totp_secret:
        return
    if not code:
        raise Unauthorized(ResponseMessage.TWO_FACTOR_CODE_REQUIRED.value)
    limit_by_account(CURRENT_CODE_BUCKET, str(user.id), CURRENT_CODE_MAX_ATTEMPTS, CURRENT_CODE_WINDOW_SECONDS)
    if not _use_current_totp(user, code):
        raise Unauthorized(ResponseMessage.TWO_FACTOR_CODE_INVALID.value)
    clear_account_limit(CURRENT_CODE_BUCKET, str(user.id))


def send_step_up_email_code(user: User) -> None:
    """
    Emails a code that confirms a sensitive account change for a user with email two-factor
    authentication. Shares the mail limits of the login codes. A new code replaces the last one.
    """
    if not user.email_two_factor_enabled:
        raise BadRequest(ResponseMessage.TWO_FACTOR_NOT_AVAILABLE.value)
    _limit_code_mails(user)
    code = generate_numeric_code()
    user.step_up_email_code_hash = hash_code(code)
    user.step_up_email_code_expires = _now() + EMAIL_CODE_TTL
    db.session.add(user)
    db.session.commit()
    # A new code starts with the full number of attempts.
    clear_account_limit(STEP_UP_EMAIL_BUCKET, str(user.id))
    send_two_factor_email(user, code)


def discard_step_up_email_code(user: User) -> None:
    """Drops the emailed step-up code and its attempt count. The caller commits."""
    user.step_up_email_code_hash = None
    user.step_up_email_code_expires = None
    db.session.add(user)
    clear_account_limit(STEP_UP_EMAIL_BUCKET, str(user.id))


def _use_step_up_email_code(user: User, code: str) -> bool:
    """
    Whether code is the emailed step-up code. A match is used up: the stored hash is removed
    only while it is still the one that matched, so two parallel requests cannot both use
    one code. The caller commits.

    One mailed code allows MAX_ATTEMPTS tries. Each try is counted before the comparison, so
    parallel guesses add up. Once they are used up the code no longer matches, and the user
    has to request a new one.
    """
    stored = user.step_up_email_code_hash
    expires = _aware(user.step_up_email_code_expires)
    if not stored or expires is None or expires < _now():
        return False
    window = int(EMAIL_CODE_TTL.total_seconds())
    if count_account_attempt(STEP_UP_EMAIL_BUCKET, str(user.id), window) > MAX_ATTEMPTS:
        return False
    if not code_matches(stored, code):
        return False
    updated = User.query.filter(User.id == user.id, User.step_up_email_code_hash == stored).update(
        {User.step_up_email_code_hash: None, User.step_up_email_code_expires: None}, synchronize_session="fetch"
    )
    return bool(updated)


def require_second_factor(user: User, code: str | None) -> None:
    """
    A sensitive account change on an account with a second factor requires a current code.

    Accepted is what a login accepts: a live authenticator code, or the code mailed by
    send_step_up_email_code when email two-factor authentication is on. Either is used up
    and cannot be presented again. The caller commits.

    The attempts share CURRENT_CODE_MAX_ATTEMPTS with require_current_totp, and only a correct
    code clears the count. An emailed code also allows MAX_ATTEMPTS tries only.
    A request without a code is refused without counting, with a message of its own.
    """
    if not user_has_two_factor(user):
        return
    if not code:
        raise Unauthorized(ResponseMessage.TWO_FACTOR_CODE_REQUIRED.value)
    limit_by_account(CURRENT_CODE_BUCKET, str(user.id), CURRENT_CODE_MAX_ATTEMPTS, CURRENT_CODE_WINDOW_SECONDS)
    accepted = bool(user.totp_secret) and _use_current_totp(user, code)
    if not accepted and user.email_two_factor_enabled:
        accepted = _use_step_up_email_code(user, code)
    if not accepted:
        raise Unauthorized(ResponseMessage.TWO_FACTOR_CODE_INVALID.value)
    clear_account_limit(CURRENT_CODE_BUCKET, str(user.id))


def disable_totp(user: User) -> None:
    clear_authenticator(user)
    db.session.add(user)
    db.session.commit()


def start_email_setup(user: User) -> None:
    code = generate_numeric_code()
    user.email_two_factor_setup_hash = hash_code(code)
    user.email_two_factor_setup_expires = _now() + EMAIL_CODE_TTL
    db.session.add(user)
    db.session.commit()
    # A new code starts with the full number of attempts.
    clear_account_limit(SETUP_BUCKET, str(user.id))
    send_two_factor_email(user, code)


def _discard_email_setup_code(user: User) -> None:
    """Drops the pending setup code and its attempt count. The caller commits."""
    user.email_two_factor_setup_hash = None
    user.email_two_factor_setup_expires = None
    db.session.add(user)
    clear_account_limit(SETUP_BUCKET, str(user.id))


def confirm_email_setup(user: User, code: str) -> None:
    """
    Turns email two-factor authentication on when the emailed setup code matches.

    The user row is locked for the whole check, so parallel guesses are counted one
    after the other. After MAX_ATTEMPTS wrong codes the setup code is discarded and
    the user has to request a new one.
    """
    user = User.query.filter_by(id=user.id).populate_existing().with_for_update().one()
    expires = _aware(user.email_two_factor_setup_expires)
    if not user.email_two_factor_setup_hash or expires is None or expires < _now():
        db.session.commit()
        raise BadRequest(ResponseMessage.TWO_FACTOR_CODE_INVALID.value)
    if not code_matches(user.email_two_factor_setup_hash, code):
        window = int(EMAIL_CODE_TTL.total_seconds())
        if count_account_attempt(SETUP_BUCKET, str(user.id), window) >= MAX_ATTEMPTS:
            _discard_email_setup_code(user)
            db.session.commit()
            raise BadRequest(ResponseMessage.TWO_FACTOR_SETUP_CODE_INVALIDATED.value)
        db.session.commit()
        raise BadRequest(ResponseMessage.TWO_FACTOR_CODE_INVALID.value)
    user.email_two_factor_enabled = True
    _discard_email_setup_code(user)
    db.session.commit()


def disable_email_two_factor(user: User) -> None:
    user.email_two_factor_enabled = False
    _discard_email_setup_code(user)
    discard_step_up_email_code(user)
    db.session.commit()


class VerifiedSecondFactor(NamedTuple):
    user: User
    pending_password_hash: str | None = None
    reset_token: str | None = None


def discard_password_reset_challenges(user_id) -> None:
    """Drops unfinished password resets. The caller commits."""
    TwoFactorChallenge.query.filter(
        TwoFactorChallenge.user_id == user_id,
        TwoFactorChallenge.pending_password_hash.isnot(None),
    ).delete(synchronize_session=False)


def begin_password_two_factor(user: User) -> dict:
    _reject_if_account_locked(user)
    now = _now()
    # One open login challenge per user. Expired rows go too. Password-reset challenges stay.
    TwoFactorChallenge.query.filter(
        TwoFactorChallenge.user_id == user.id,
        or_(TwoFactorChallenge.expires_at < now, TwoFactorChallenge.pending_password_hash.is_(None)),
    ).delete(synchronize_session=False)
    token = TwoFactorChallenge.generate_id()
    challenge = TwoFactorChallenge(
        id=hash_token(token),
        user_id=user.id,
        expires_at=now + CHALLENGE_TTL,
        attempts=0,
    )
    email_sent = False
    if user.email_two_factor_enabled and not user.totp_secret:
        _limit_code_mails(user)
        code = generate_numeric_code()
        challenge.email_code_hash = hash_code(code)
        challenge.email_code_expires_at = now + EMAIL_CODE_TTL
        email_sent = True
    else:
        code = None
    db.session.add(challenge)
    db.session.commit()
    if email_sent:
        send_two_factor_email(user, code)
    return {
        "message": ResponseMessage.LOGIN_TWO_FACTOR_REQUIRED.value,
        "challengeToken": token,
        "totpEnabled": user.totp_secret is not None,
        "emailTwoFactorEnabled": bool(user.email_two_factor_enabled),
        "emailSent": email_sent,
    }


def begin_reset_two_factor(user: User, password_hash: str) -> dict:
    """
    Emails a code and keeps the candidate password on the challenge.

    The account, its sessions, and the reset link stay as they are until the code matches.
    An authenticator code is not accepted, so a secret enrolled from a stolen session
    cannot finish the reset.
    """
    now = _now()
    discard_password_reset_challenges(user.id)
    code = generate_numeric_code()
    token = TwoFactorChallenge.generate_id()
    challenge = TwoFactorChallenge(
        id=hash_token(token),
        user_id=user.id,
        expires_at=now + CHALLENGE_TTL,
        attempts=0,
        email_code_hash=hash_code(code),
        email_code_expires_at=now + EMAIL_CODE_TTL,
        pending_password_hash=password_hash,
        reset_token=str(user.reset_password_hash),
    )
    db.session.add(challenge)
    db.session.commit()
    send_two_factor_email(user, code)
    return {
        "message": ResponseMessage.LOGIN_TWO_FACTOR_REQUIRED.value,
        "challengeToken": token,
        "totpEnabled": False,
        "emailTwoFactorEnabled": True,
        "emailSent": True,
    }


def _record_failed_attempt(challenge: TwoFactorChallenge) -> None:
    """
    Adds one failed guess only when the stored count is still under the cap.

    The WHERE clause is the cap. A caller that already holds the row lock cannot
    overwrite a count another transaction committed.
    """
    updated = TwoFactorChallenge.query.filter(
        TwoFactorChallenge.id == challenge.id,
        TwoFactorChallenge.attempts < MAX_ATTEMPTS,
    ).update({TwoFactorChallenge.attempts: TwoFactorChallenge.attempts + 1}, synchronize_session="fetch")
    if not updated:
        challenge.attempts = MAX_ATTEMPTS


def _load_challenge(token: str) -> TwoFactorChallenge:
    challenge = TwoFactorChallenge.query.filter_by(id=hash_token(token)).first()
    if challenge is None or _aware(challenge.expires_at) < _now():
        if challenge is not None:
            db.session.delete(challenge)
            db.session.commit()
        raise Unauthorized(ResponseMessage.TWO_FACTOR_CHALLENGE_INVALID.value)
    return challenge


def send_login_email_code(token: str) -> None:
    challenge = _load_challenge(token)
    user = challenge.user
    _reject_if_account_locked(user)
    if not user.email_two_factor_enabled:
        raise BadRequest(ResponseMessage.TWO_FACTOR_NOT_AVAILABLE.value)
    _limit_code_mails(user)
    code = generate_numeric_code()
    challenge.email_code_hash = hash_code(code)
    challenge.email_code_expires_at = _now() + EMAIL_CODE_TTL
    db.session.add(challenge)
    db.session.commit()
    send_two_factor_email(user, code)


def verify_login_code(token: str, code: str) -> VerifiedSecondFactor:
    """
    Checks one code against a challenge.

    The row is locked for the whole check. A second request waits until this one
    commits, so parallel guesses cannot all read the same attempt count. The
    failure path then increments only while attempts is still below the cap.
    A password-reset challenge accepts only the emailed code.
    """
    challenge = TwoFactorChallenge.query.filter_by(id=hash_token(token)).populate_existing().with_for_update().first()
    if challenge is None or _aware(challenge.expires_at) < _now():
        if challenge is not None:
            db.session.delete(challenge)
            db.session.commit()
        raise Unauthorized(ResponseMessage.TWO_FACTOR_CHALLENGE_INVALID.value)
    if challenge.attempts >= MAX_ATTEMPTS:
        db.session.delete(challenge)
        db.session.commit()
        raise Unauthorized(ResponseMessage.TWO_FACTOR_CHALLENGE_INVALID.value)

    user = challenge.user
    # Counted before the code is checked, so parallel guesses on several challenges add up.
    limit_by_account_and_address(
        ACCOUNT_BUCKET, user.email, ADDRESS_MAX_ATTEMPTS, ACCOUNT_MAX_ATTEMPTS, ACCOUNT_WINDOW_SECONDS
    )
    pending_reset = challenge.pending_password_hash is not None
    counter = None if pending_reset else match_totp(user.totp_secret, code, user.totp_last_counter)
    email_ok = False
    if counter is None and user.email_two_factor_enabled and challenge.email_code_hash:
        expires = _aware(challenge.email_code_expires_at)
        email_ok = expires is not None and expires >= _now() and code_matches(challenge.email_code_hash, code)
    if counter is None and not email_ok:
        _record_failed_attempt(challenge)
        if challenge.attempts >= MAX_ATTEMPTS:
            db.session.delete(challenge)
            db.session.commit()
            raise Unauthorized(ResponseMessage.TWO_FACTOR_CHALLENGE_INVALID.value)
        db.session.commit()
        raise Unauthorized(ResponseMessage.TWO_FACTOR_CODE_INVALID.value)
    if counter is not None:
        user.totp_last_counter = counter
        db.session.add(user)
    clear_failures(ACCOUNT_BUCKET, user.email, this_address_only=True)
    verified = VerifiedSecondFactor(user, challenge.pending_password_hash, challenge.reset_token)
    db.session.delete(challenge)
    return verified
