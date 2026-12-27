"""
GapFinder AI — Flask Backend

All API routes for: auth, material upload, topic mapping, quiz,
gap analysis, revision plan, explain-topic, and progress.
"""

import os
import json
import re
import secrets
import tempfile
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import Flask, request, jsonify, session
from flask_cors import CORS
from sqlalchemy import func, inspect, or_, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.attributes import flag_modified
from sqlalchemy.orm.exc import StaleDataError
from werkzeug.security import generate_password_hash, check_password_hash
from dotenv import load_dotenv

load_dotenv()

from server.models import (
    db,
    User,
    Material,
    MaterialAnalysis,
    MaterialIndex,
    KnowledgeMap,
    PendingRegistration,
    TopicMap,
    QuizAttempt,
    QuizQuestion,
    TopicScore,
    RevisionPlan,
    Classroom,
    ClassMembership,
)
from server.services import rag_engine, quiz_engine, gap_analyzer, documents, hybrid, knowledge
from server.validation import (
    MATERIAL_TYPES,
    MAX_QUERY_LENGTH,
    MAX_UPLOAD_BYTES,
    UPLOAD_FORMATS_LABEL,
    allowed_file,
    bounded_float,
    bounded_int,
    clean_answers,
)

# ---------------------------------------------------------------------------
# App Setup
# ---------------------------------------------------------------------------
app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY") or secrets.token_hex(32)
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = bool(os.environ.get("VERCEL"))

_data_dir = "/tmp/gapfinder" if os.environ.get("VERCEL") else os.path.dirname(__file__)
os.makedirs(_data_dir, exist_ok=True)

_database_url = os.environ.get("DATABASE_URL", "").strip()
if _database_url.startswith("postgres://"):
    _database_url = _database_url.replace("postgres://", "postgresql://", 1)
if _database_url.startswith("postgresql://"):
    _database_url = _database_url.replace("postgresql://", "postgresql+psycopg://", 1)

if _database_url:
    app.config["SQLALCHEMY_DATABASE_URI"] = _database_url
    app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {
        "pool_pre_ping": True,
        "pool_recycle": 300,
    }
else:
    app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///" + os.path.join(
        _data_dir, "gapfinder.db"
    )
    app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {
        "connect_args": {"check_same_thread": False, "timeout": 30},
    }

app.config["SQLALCHEMY_ENGINE_OPTIONS"]["hide_parameters"] = True
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_BYTES
app.config["UPLOAD_FOLDER"] = os.path.join(_data_dir, "uploads")

_allowed_origins = os.environ.get(
    "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
)
CORS(
    app,
    supports_credentials=True,
    origins=[origin.strip() for origin in _allowed_origins.split(",") if origin.strip()],
)
db.init_app(app)

os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)

@app.errorhandler(413)
def upload_too_large(_error):
    limit_mb = MAX_UPLOAD_BYTES // (1024 * 1024)
    return jsonify({"error": f"File too large. Maximum upload size is {limit_mb} MB."}), 413


# ---------------------------------------------------------------------------
# Auth Helpers
# ---------------------------------------------------------------------------
def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        user_id = session.get("user_id")
        if not user_id:
            return jsonify({"error": "Login required"}), 401
        return f(*args, **kwargs)
    return decorated


def current_user():
    user_id = session.get("user_id")
    if not user_id:
        return None
    user = db.session.get(User, user_id)
    if not user or user.deleted_at:
        return None
    return user


def teacher_required(f):
    """Only teacher accounts may create or read class reports."""
    @wraps(f)
    def decorated(*args, **kwargs):
        user = current_user()
        if not user:
            return jsonify({"error": "Login required"}), 401
        if user.role != "teacher":
            return jsonify({"error": "Teacher account required"}), 403
        return f(*args, **kwargs)
    return decorated


def owned_classroom(class_id):
    """Return a classroom only when the signed-in teacher owns it."""
    user = current_user()
    classroom = db.session.get(Classroom, class_id)
    if not classroom or classroom.teacher_id != user.id:
        return None
    return classroom


# ---------------------------------------------------------------------------
# Auth Routes
# ---------------------------------------------------------------------------
USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9_.-]{3,30}$")
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_PATTERN = re.compile(r"^\+?[0-9][0-9\s()-]{6,20}$")
ID_NUMBER_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 /_.-]{1,39}$")
COURSE_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 .,&()/-]{1,119}$")
SEMESTER_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$")
DEPARTMENT_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 .,&()/-]{1,119}$")
VALID_ROLES = {"student", "teacher"}
DELETION_GRACE_DAYS = 7
OTP_TTL_SECONDS = 600
MAX_OTP_ATTEMPTS = 5
DEV_OTP_VISIBLE = os.environ.get("ALLOW_DEV_OTP", "false").lower() == "true"


def utc_now():
    """Naive UTC value for portable SQLite/Postgres DateTime comparisons."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def requested_role(data):
    """Return a validated account role. Unknown values are rejected by callers."""
    return str(data.get("role") or "student").strip().lower()


def clean_id_number(value, role, required=False):
    """Validate a student roll number or teacher ID number."""
    label = "Roll number" if role == "student" else "Teacher ID number"
    cleaned = str(value or "").strip()
    if not cleaned:
        if required:
            return None, f"{label} is required."
        return "", None
    if not ID_NUMBER_PATTERN.fullmatch(cleaned):
        return None, f"{label} must be 2-40 characters and use letters, numbers, spaces, slashes, dots, hyphens, or underscores."
    return cleaned, None


def clean_course(value, required=False):
    cleaned = str(value or "").strip()
    if not cleaned:
        if required:
            return None, "Class/course is required."
        return "", None
    if not COURSE_PATTERN.fullmatch(cleaned):
        return None, "Class/course must be 2-120 characters and use letters, numbers, spaces, dots, commas, ampersands, hyphens, slashes, or parentheses."
    return cleaned, None


def clean_semester(value, required=False):
    cleaned = str(value or "").strip()
    if not cleaned:
        if required:
            return None, "Semester is required."
        return "", None
    if not SEMESTER_PATTERN.fullmatch(cleaned):
        return None, "Semester must be 1-40 characters and use letters, numbers, spaces, dots, hyphens, or underscores."
    return cleaned, None


def clean_department(value, required=False):
    cleaned = str(value or "").strip()
    if not cleaned:
        if required:
            return None, "Department is required."
        return "", None
    if not DEPARTMENT_PATTERN.fullmatch(cleaned):
        return None, "Department must be 2-120 characters and use letters, numbers, spaces, dots, commas, ampersands, hyphens, slashes, or parentheses."
    return cleaned, None


def duplicate_user_field(
    name, username, email, phone, roll_number="", teacher_id_number="", exclude_id=None
):
    """Return the first conflicting field label, if any."""
    filters = (
        (func.lower(User.username) == username.lower())
        | (func.lower(User.email) == email.lower())
    )
    if phone:
        filters = filters | (User.phone == phone)
    if roll_number:
        filters = filters | (User.roll_number == roll_number)
    if teacher_id_number:
        filters = filters | (User.teacher_id_number == teacher_id_number)
    query = User.query.filter(filters)
    if exclude_id:
        query = query.filter(User.id != exclude_id)
    existing = query.first()
    if not existing:
        return None
    if existing.username.lower() == username.lower():
        return "Username"
    if existing.email.lower() == email.lower():
        return "Email"
    if phone and existing.phone == phone:
        return "Mobile number"
    if roll_number and existing.roll_number == roll_number:
        return "Roll number"
    return "Teacher ID number"


def user_upload_paths(user_id):
    """Return uploaded files belonging only to this user."""
    folder = app.config["UPLOAD_FOLDER"]
    prefix = f"{user_id}_"
    paths = set()
    try:
        for name in os.listdir(folder):
            if name.startswith(prefix):
                candidate = os.path.join(folder, name)
                if os.path.isfile(candidate):
                    paths.add(candidate)
    except OSError:
        app.logger.exception("Could not inspect uploads for user %s", user_id)
    return paths


def delete_user_records(user_id):
    """Delete all user-owned rows in FK-safe order."""
    material_ids = [row.id for row in db.session.query(Material.id).filter_by(user_id=user_id).all()]
    attempt_ids = [row.id for row in db.session.query(QuizAttempt.id).filter_by(user_id=user_id).all()]
    class_ids = [row.id for row in db.session.query(Classroom.id).filter_by(teacher_id=user_id).all()]

    # Class links go first: students lose their memberships and teachers lose
    # their classes without leaving orphaned rows behind.
    membership_filters = [ClassMembership.student_id == user_id]
    if class_ids:
        membership_filters.append(ClassMembership.classroom_id.in_(class_ids))
    ClassMembership.query.filter(or_(*membership_filters)).delete(synchronize_session="fetch")
    if class_ids:
        Classroom.query.filter(Classroom.id.in_(class_ids)).delete(synchronize_session="fetch")

    # Topic scores reference attempts, and topic maps reference materials.
    TopicScore.query.filter_by(user_id=user_id).delete(synchronize_session="fetch")
    if attempt_ids:
        QuizQuestion.query.filter(QuizQuestion.attempt_id.in_(attempt_ids)).delete(synchronize_session="fetch")
    QuizAttempt.query.filter_by(user_id=user_id).delete(synchronize_session="fetch")
    RevisionPlan.query.filter_by(user_id=user_id).delete(synchronize_session="fetch")
    TopicMap.query.filter_by(user_id=user_id).delete(synchronize_session="fetch")
    KnowledgeMap.query.filter_by(user_id=user_id).delete(synchronize_session="fetch")
    if material_ids:
        MaterialIndex.query.filter_by(user_id=user_id).delete(synchronize_session="fetch")
        MaterialAnalysis.query.filter(MaterialAnalysis.material_id.in_(material_ids)).delete(synchronize_session="fetch")
    Material.query.filter_by(user_id=user_id).delete(synchronize_session="fetch")


def remove_user_files(user_id, paths):
    """Best-effort cleanup of uploads and RAG cache after DB deletion."""
    for path in paths:
        try:
            os.remove(path)
        except OSError:
            app.logger.exception("Could not remove upload %s", path)
    rag_engine.clear_user_data(user_id)


def purge_user(user):
    """Permanently remove a user whose grace period has ended."""
    user_id = user.id
    paths = user_upload_paths(user_id)
    delete_user_records(user_id)
    db.session.delete(user)
    db.session.commit()
    remove_user_files(user_id, paths)


def purge_expired_accounts():
    """Purge accounts deleted more than the grace period ago."""
    cutoff = utc_now() - timedelta(days=DELETION_GRACE_DAYS)
    expired = User.query.filter(
        User.deleted_at.isnot(None),
        User.deleted_at <= cutoff,
    ).all()
    for user in expired:
        purge_user(user)
    return len(expired)


def restore_pending_user(user):
    """Undo a soft delete when the same user signs in during the grace period."""
    if not user or not user.deleted_at:
        return user
    if user.deleted_at > utc_now() - timedelta(days=DELETION_GRACE_DAYS):
        user.deleted_at = None
        db.session.commit()
        return user
    return None


@app.before_request
def run_account_cleanup():
    """Serverless-safe cleanup: expire old deletions whenever the API is used."""
    try:
        purge_expired_accounts()
    except Exception:
        db.session.rollback()
        app.logger.exception("Account cleanup failed")


@app.route("/api/auth/register", methods=["POST"])
def register():
    """Direct sign-up: create the account and start a session."""
    data = request.get_json(silent=True) or {}
    name = str(data.get("name") or "").strip()
    username = str(data.get("username") or "").strip()
    phone = str(data.get("phone") or "").strip()
    email = str(data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    confirm_password = data.get("confirmPassword") or data.get("confirm_password") or ""
    role = requested_role(data)
    roll_number, roll_error = clean_id_number(
        data.get("rollNumber", data.get("roll_number")),
        "student",
        required=(role == "student"),
    )
    teacher_id_number, teacher_id_error = clean_id_number(
        data.get("teacherIdNumber", data.get("teacher_id_number")),
        "teacher",
        required=(role == "teacher"),
    )
    course, course_error = clean_course(data.get("course"), required=False)
    semester, semester_error = clean_semester(data.get("semester"), required=False)
    department, department_error = clean_department(data.get("department"), required=False)
    full_signup = bool(name or phone or confirm_password or roll_number or teacher_id_number or course or semester or department)

    if not username or not email or not password:
        return jsonify({"error": "All fields are required"}), 400
    if full_signup and not all([name, phone, confirm_password]):
        return jsonify({"error": "Name, mobile number, and confirm password are required."}), 400
    if full_signup and (len(name) < 2 or len(name) > 120):
        return jsonify({"error": "Name must be 2-120 characters."}), 400
    if not USERNAME_PATTERN.fullmatch(username):
        return jsonify({
            "error": "Username must be 3-30 characters and use only letters, numbers, dots, hyphens, or underscores."
        }), 400
    if not EMAIL_PATTERN.fullmatch(email):
        return jsonify({"error": "Enter a valid email address."}), 400
    if full_signup and not PHONE_PATTERN.fullmatch(phone):
        return jsonify({"error": "Enter a valid mobile number."}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters."}), 400
    if len(password) > 128:
        return jsonify({"error": "Password must be at most 128 characters."}), 400
    if full_signup and password != confirm_password:
        return jsonify({"error": "Passwords do not match."}), 400

    if role not in VALID_ROLES:
        return jsonify({"error": "Choose either a student or teacher account."}), 400
    if roll_error:
        return jsonify({"error": roll_error}), 400
    if teacher_id_error:
        return jsonify({"error": teacher_id_error}), 400
    if course_error:
        return jsonify({"error": course_error}), 400
    if semester_error:
        return jsonify({"error": semester_error}), 400
    if department_error:
        return jsonify({"error": department_error}), 400

    if full_signup:
        conflict = duplicate_user_field(
            name, username, email, phone, roll_number, teacher_id_number
        )
        if conflict:
            return jsonify({"error": f"{conflict} is already registered."}), 409
    else:
        existing = User.query.filter(
            (func.lower(User.username) == username.lower()) | (func.lower(User.email) == email)
        ).first()
        if existing:
            field = "Username" if existing.username.lower() == username.lower() else "Email"
            return jsonify({"error": f"{field} is already registered."}), 409

    user = User(
        username=username,
        email=email,
        password_hash=generate_password_hash(password),
        full_name=name or None,
        phone=phone or None,
        roll_number=roll_number or None,
        teacher_id_number=teacher_id_number or None,
        course=course or None,
        semester=semester or None,
        department=department or None,
        email_verified=False,
        auth_provider="password",
        role=role,
    )
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"error": "Username or email is already registered."}), 409

    session.clear()
    session["user_id"] = user.id
    return jsonify({"message": "Registered successfully", "user": user.to_dict()}), 201


@app.route("/api/auth/register/start", methods=["POST"])
def register_start():
    """Create a short-lived OTP challenge. No account exists until verify."""
    data = request.get_json(silent=True) or {}
    name = str(data.get("name") or "").strip()
    username = str(data.get("username") or "").strip()
    phone = str(data.get("phone") or "").strip()
    email = str(data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    confirm_password = data.get("confirmPassword") or data.get("confirm_password") or ""
    role = requested_role(data)
    roll_number, roll_error = clean_id_number(
        data.get("rollNumber", data.get("roll_number")),
        "student",
        required=(role == "student"),
    )
    teacher_id_number, teacher_id_error = clean_id_number(
        data.get("teacherIdNumber", data.get("teacher_id_number")),
        "teacher",
        required=(role == "teacher"),
    )
    course, course_error = clean_course(data.get("course"), required=False)
    semester, semester_error = clean_semester(data.get("semester"), required=False)
    department, department_error = clean_department(data.get("department"), required=False)

    if not all([name, username, phone, email, password, confirm_password]):
        return jsonify({"error": "All fields are required"}), 400
    if len(name) < 2 or len(name) > 120:
        return jsonify({"error": "Name must be 2-120 characters."}), 400
    if not USERNAME_PATTERN.fullmatch(username):
        return jsonify({"error": "Username must be 3-30 characters and use only letters, numbers, dots, hyphens, or underscores."}), 400
    if not EMAIL_PATTERN.fullmatch(email):
        return jsonify({"error": "Enter a valid email address."}), 400
    if not PHONE_PATTERN.fullmatch(phone):
        return jsonify({"error": "Enter a valid mobile number."}), 400
    if len(password) < 8 or len(password) > 128:
        return jsonify({"error": "Password must be 8-128 characters."}), 400
    if password != confirm_password:
        return jsonify({"error": "Passwords do not match."}), 400
    if role not in VALID_ROLES:
        return jsonify({"error": "Choose either a student or teacher account."}), 400
    if roll_error:
        return jsonify({"error": roll_error}), 400
    if teacher_id_error:
        return jsonify({"error": teacher_id_error}), 400
    if course_error:
        return jsonify({"error": course_error}), 400
    if semester_error:
        return jsonify({"error": semester_error}), 400
    if department_error:
        return jsonify({"error": department_error}), 400

    conflict = duplicate_user_field(
        name, username, email, phone, roll_number, teacher_id_number
    )
    if conflict:
        return jsonify({"error": f"{conflict} is already registered."}), 409

    code = f"{secrets.randbelow(1_000_000):06d}"
    token = secrets.token_urlsafe(24)
    payload = {
        "name": name,
        "username": username,
        "phone": phone,
        "email": email,
        "password_hash": generate_password_hash(password),
        "role": role,
        "rollNumber": roll_number,
        "teacherIdNumber": teacher_id_number,
        "course": course,
        "semester": semester,
        "department": department,
    }
    now = utc_now()
    PendingRegistration.query.filter(PendingRegistration.expires_at < now).delete()
    pending = PendingRegistration(
        token=token,
        payload=json.dumps(payload),
        otp_hash=generate_password_hash(code),
        expires_at=now + timedelta(seconds=OTP_TTL_SECONDS),
        attempts=0,
    )
    db.session.add(pending)
    db.session.commit()

    response = {
        "message": "Verification code generated",
        "token": token,
        "email": email,
        "expiresIn": OTP_TTL_SECONDS,
    }
    if DEV_OTP_VISIBLE:
        response["devOtp"] = code
    return jsonify(response), 202


@app.route("/api/auth/register/verify", methods=["POST"])
def register_verify():
    """Exchange a valid OTP for a real user session."""
    data = request.get_json(silent=True) or {}
    token = str(data.get("token") or "").strip()
    otp = str(data.get("otp") or "").strip()

    if not token or not re.fullmatch(r"\d{6}", otp):
        return jsonify({"error": "Provide a token and a 6-digit code."}), 400

    pending = PendingRegistration.query.filter_by(token=token).first()
    if not pending:
        return jsonify({"error": "Verification session not found."}), 404
    if pending.expires_at < utc_now():
        db.session.delete(pending)
        db.session.commit()
        return jsonify({"error": "That code has expired. Start registration again."}), 400
    if pending.attempts >= MAX_OTP_ATTEMPTS:
        db.session.delete(pending)
        db.session.commit()
        return jsonify({"error": "Too many incorrect attempts. Start registration again."}), 429

    if not check_password_hash(pending.otp_hash, otp):
        pending.attempts += 1
        db.session.commit()
        remaining = MAX_OTP_ATTEMPTS - pending.attempts
        return jsonify({"error": f"Incorrect code. {remaining} attempt(s) remaining."}), 400

    payload = json.loads(pending.payload)
    conflict = duplicate_user_field(
        payload["name"],
        payload["username"],
        payload["email"],
        payload["phone"],
        payload.get("rollNumber", ""),
        payload.get("teacherIdNumber", ""),
    )
    if conflict:
        db.session.delete(pending)
        db.session.commit()
        return jsonify({"error": f"{conflict} is already registered."}), 409

    user = User(
        username=payload["username"],
        email=payload["email"],
        password_hash=payload["password_hash"],
        full_name=payload["name"],
        phone=payload["phone"],
        roll_number=payload.get("rollNumber") or None,
        teacher_id_number=payload.get("teacherIdNumber") or None,
        course=payload.get("course") or None,
        semester=payload.get("semester") or None,
        department=payload.get("department") or None,
        email_verified=True,
        auth_provider="password",
        role=payload.get("role", "student"),
    )
    db.session.add(user)
    db.session.delete(pending)
    db.session.commit()

    session.clear()
    session["user_id"] = user.id
    return jsonify({"message": "Account verified", "user": user.to_dict()}), 201


@app.route("/api/auth/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    identifier = data.get("username", "").strip().lower()
    password = data.get("password", "")

    if not identifier or not password:
        return jsonify({"error": "Username/email and password are required."}), 400

    user = User.query.filter(
        (func.lower(User.username) == identifier) | (func.lower(User.email) == identifier)
    ).first()
    if not user or not check_password_hash(user.password_hash, password):
        return jsonify({"error": "Invalid username/email or password."}), 401

    user = restore_pending_user(user)
    if not user:
        return jsonify({"error": "Invalid username/email or password."}), 401

    session.clear()
    session["user_id"] = user.id
    return jsonify({"message": "Logged in", "user": user.to_dict()})


@app.route("/api/auth/google", methods=["POST"])
def google_auth():
    """Verify a Google ID token and sign in or create the matching account."""
    client_id = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
    if not client_id:
        return jsonify({"error": "Google sign-in is not configured. Set GOOGLE_CLIENT_ID."}), 503

    data = request.get_json(silent=True) or {}
    id_token = data.get("id_token") or data.get("idToken") or data.get("credential")
    if not id_token:
        return jsonify({"error": "Google credential is required."}), 400

    try:
        from google.auth.transport.requests import Request
        from google.oauth2.id_token import verify_oauth2_token
        claims = verify_oauth2_token(id_token, Request(), client_id)
    except Exception:
        return jsonify({"error": "Google credential could not be verified."}), 401

    email = str(claims.get("email") or "").strip().lower()
    subject = claims.get("sub")
    if not email or not subject:
        return jsonify({"error": "Google account did not return an email."}), 400
    if not claims.get("email_verified", False):
        return jsonify({"error": "Verify your email with Google before signing in."}), 403

    user = User.query.filter_by(google_sub=subject).first()
    if not user:
        user = User.query.filter(func.lower(User.email) == email).first()
    user = restore_pending_user(user)

    if user:
        user.google_sub = subject
        user.auth_provider = "google"
        user.email_verified = True
        if claims.get("name") and not user.full_name:
            user.full_name = claims["name"]
    else:
        base = re.sub(r"[^A-Za-z0-9_.-]", "", email.split("@")[0])[:24] or "student"
        username = base
        suffix = 1
        while User.query.filter(func.lower(User.username) == username.lower()).first():
            suffix += 1
            username = f"{base}{suffix}"
        user = User(
            username=username,
            email=email,
            password_hash=generate_password_hash(secrets.token_urlsafe(32)),
            full_name=str(claims.get("name") or username)[:120],
            email_verified=True,
            auth_provider="google",
            google_sub=subject,
        )
        db.session.add(user)

    db.session.commit()
    session.clear()
    session["user_id"] = user.id
    return jsonify({"message": "Signed in with Google", "user": user.to_dict()})


@app.route("/api/auth/logout", methods=["POST"])
def logout():
    session.pop("user_id", None)
    return jsonify({"message": "Logged out"})


@app.route("/api/auth/me", methods=["GET", "PATCH", "DELETE"])
def me():
    user = current_user()
    if not user:
        return jsonify({"user": None}), 401
    if request.method == "DELETE":
        user.deleted_at = utc_now()
        db.session.commit()
        session.clear()
        return jsonify({
            "message": "Account scheduled for deletion",
            "deletedAt": user.deleted_at.isoformat(),
            "restoreUntil": (user.deleted_at + timedelta(days=DELETION_GRACE_DAYS)).isoformat(),
        })
    if request.method == "PATCH":
        data = request.get_json(silent=True) or {}
        updates = {}

        if "name" in data or "full_name" in data:
            name = str(data.get("name", data.get("full_name")) or "").strip()
            if len(name) < 2 or len(name) > 120:
                return jsonify({"error": "Name must be 2-120 characters."}), 400
            updates["full_name"] = name

        if "username" in data:
            username = str(data.get("username") or "").strip()
            if not USERNAME_PATTERN.fullmatch(username):
                return jsonify({
                    "error": "Username must be 3-30 characters and use only letters, numbers, dots, hyphens, or underscores."
                }), 400
            updates["username"] = username

        if "phone" in data:
            phone = str(data.get("phone") or "").strip()
            if phone and not PHONE_PATTERN.fullmatch(phone):
                return jsonify({"error": "Enter a valid mobile number."}), 400
            updates["phone"] = phone or None

        if "rollNumber" in data or "roll_number" in data:
            roll_number, roll_error = clean_id_number(
                data.get("rollNumber", data.get("roll_number")),
                "student",
                required=(user.role == "student"),
            )
            if roll_error:
                return jsonify({"error": roll_error}), 400
            updates["roll_number"] = roll_number or None

        if "teacherIdNumber" in data or "teacher_id_number" in data:
            teacher_id_number, teacher_id_error = clean_id_number(
                data.get("teacherIdNumber", data.get("teacher_id_number")),
                "teacher",
                required=(user.role == "teacher"),
            )
            if teacher_id_error:
                return jsonify({"error": teacher_id_error}), 400
            updates["teacher_id_number"] = teacher_id_number or None

        if "course" in data:
            course, course_error = clean_course(data.get("course"), required=False)
            if course_error:
                return jsonify({"error": course_error}), 400
            updates["course"] = course or None

        if "semester" in data:
            semester, semester_error = clean_semester(data.get("semester"), required=False)
            if semester_error:
                return jsonify({"error": semester_error}), 400
            updates["semester"] = semester or None

        if "department" in data:
            department, department_error = clean_department(data.get("department"), required=False)
            if department_error:
                return jsonify({"error": department_error}), 400
            updates["department"] = department or None

        conflict = duplicate_user_field(
            user.full_name or user.username,
            updates.get("username", user.username),
            user.email,
            updates.get("phone", user.phone) or "",
            updates.get("roll_number", user.roll_number) or "",
            updates.get("teacher_id_number", user.teacher_id_number) or "",
            exclude_id=user.id,
        )
        if conflict in {"Username", "Mobile number", "Roll number", "Teacher ID number"}:
            return jsonify({"error": f"{conflict} is already registered."}), 409

        for field, value in updates.items():
            setattr(user, field, value)
        db.session.commit()
        return jsonify({"message": "Profile updated", "user": user.to_dict()})
    return jsonify({"user": user.to_dict()})


@app.route("/api/auth/me/password", methods=["POST"])
def change_password():
    """Change the signed-in user's password after verifying the current one."""
    user = current_user()
    if not user:
        return jsonify({"user": None}), 401
    if user.auth_provider == "google":
        return jsonify({"error": "Google accounts sign in with Google; password changes are unavailable."}), 400

    data = request.get_json(silent=True) or {}
    current_password = str(data.get("current_password") or data.get("currentPassword") or "")
    new_password = str(data.get("new_password") or data.get("newPassword") or "")
    confirm_password = str(data.get("confirm_password") or data.get("confirmPassword") or "")

    if not current_password or not new_password or not confirm_password:
        return jsonify({"error": "Current, new, and confirm password are required."}), 400
    if not check_password_hash(user.password_hash, current_password):
        return jsonify({"error": "Current password is incorrect."}), 400
    if new_password != confirm_password:
        return jsonify({"error": "Passwords do not match."}), 400
    if len(new_password) < 8 or len(new_password) > 128:
        return jsonify({"error": "Password must be 8-128 characters."}), 400
    if new_password == current_password:
        return jsonify({"error": "New password must be different from your current password."}), 400

    user.password_hash = generate_password_hash(new_password)
    db.session.commit()
    return jsonify({"message": "Password updated"})


# ---------------------------------------------------------------------------
# Material Upload
# ---------------------------------------------------------------------------
@app.route("/api/materials/upload", methods=["POST"])
@login_required
def upload_material():
    user = current_user()

    if "file" not in request.files:
        return jsonify({"error": "No file uploaded"}), 400

    file = request.files["file"]
    material_type = request.form.get("material_type", "notes")

    if not file.filename:
        return jsonify({"error": "No file selected"}), 400

    if material_type not in MATERIAL_TYPES:
        allowed = ", ".join(sorted(MATERIAL_TYPES))
        return jsonify({"error": f"material_type must be one of: {allowed}"}), 400

    if not allowed_file(file.filename):
        return jsonify({"error": f"Allowed file types: {UPLOAD_FORMATS_LABEL}"}), 400

    filename = os.path.basename(file.filename.replace("\\", "/"))
    if len(filename) > 255 or not filename.isprintable():
        return jsonify(error="Choose a shorter, printable filename."), 400
    data = file.read()
    file_size = len(data)
    if not data:
        return jsonify(error="This file is empty.", status="failed"), 400
    digest = hybrid.digest(data)
    owner = user.id
    duplicate = MaterialIndex.query.filter_by(user_id=owner, digest=digest)
    if duplicate.first():
        return jsonify(error="This document is already indexed.", status="duplicate"), 409
    try:
        with tempfile.TemporaryDirectory(dir=app.config["UPLOAD_FOLDER"]) as work:
            path = os.path.join(work, "source")
            with open(path, "wb") as stream:
                stream.write(data)
            doc = documents.extract(path, filename, rag_engine.transcribe)
            details = doc.details()
            content_text = doc.text
            if "\x00" in content_text or not any(c.isalnum() for _, t in doc.pages for c in t):
                raise documents.ProcessingError("No readable text. Check the original file.")
    except documents.ProcessingError as exc:
        return jsonify(error=str(exc), status="failed"), 400
    except Exception:
        return jsonify(error="Cannot read this file. Check its format, encoding or corruption.", status="failed"), 400

    chunks = documents.chunks(doc.pages, filename, secrets.token_hex(16), material_type)
    chunk_count = len(chunks)
    page_count = len(doc.pages)
    details = rag_engine.index_chunks(owner, chunks, details)
    detected_topics = rag_engine.count_topics(content_text)

    # Save to relational DB
    material = Material(
        user_id=user.id,
        filename=filename,
        material_type=material_type,
        content_text=content_text,
        chunk_count=chunk_count,
    )
    db.session.add(material)
    try:
        db.session.flush()
        for chunk in chunks:
            chunk["metadata"]["document_id"] = material.id
        material.search_index = MaterialIndex(user_id=owner, digest=digest, chunks=chunks, details=details)
        analysis = MaterialAnalysis(
            material_id=material.id, file_size=file_size, page_count=page_count,
            topics_detected=detected_topics, chunks_created=chunk_count,
        )
        db.session.add(analysis)
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        if duplicate.first():
            return jsonify(error="This document is already indexed.", status="duplicate"), 409
        return jsonify(error="Indexing failed. Retry the upload.", status="failed"), 500

    topic_map_data = None
    try:
        snapshot = knowledge.refresh(owner)
        record = snapshot.data["parsed"].get(str(material.id), {}) if snapshot else {}
        if material_type == "syllabus":
            topic_map_data = [t.to_dict() for t in TopicMap.query.filter_by(user_id=owner)]
            if not record.get("nodes"):
                details["warnings"].append("Topic map has no recognizable headings. Check syllabus formatting or OCR.")
            elif record.get("offline"):
                details["warnings"].append("Topic map used local heading extraction. Review the extracted topics.")
        if record.get("questions") == []:
            details["warnings"].append("No individual questions recognized. Check the paper's formatting or OCR.")
    except Exception:
        db.session.rollback()
        details["warnings"].append("Topic map unavailable. Retry Build topic map later.")
    material.search_index.details = details
    flag_modified(material.search_index, "details")

    source_topics = TopicMap.query.filter_by(
        user_id=user.id, source_material_id=material.id
    ).count()
    analysis.topics_detected = source_topics or detected_topics
    db.session.commit()

    result = material.to_dict()
    if topic_map_data:
        result["topic_map"] = topic_map_data
    analysis_data = {**analysis.to_dict(), **result["analysis"]}
    return jsonify({
        "message": "Document successfully analyzed",
        "material": result,
        "analysis": analysis_data,
    }), 201


@app.route("/api/materials", methods=["GET"])
@login_required
def list_materials():
    user = current_user()
    materials = Material.query.filter_by(user_id=user.id).order_by(Material.uploaded_at.desc()).all()
    return jsonify({"materials": [m.to_dict() for m in materials]})


@app.route("/api/materials/<int:material_id>/reindex", methods=["POST"])
@login_required
def reindex_material(material_id):
    """Retry incomplete embeddings or upgrade an older text-only material."""
    owner = current_user().id
    material = Material.query.filter_by(id=material_id, user_id=owner).first()
    if not material:
        return jsonify(error="Material not found"), 404
    index = material.search_index
    if index:
        chunks = index.chunks
        details = index.details
    else:
        chunks = rag_engine.legacy_chunks(material)
        details = {"ocrStatus": "unknown", "indexVersion": hybrid.VERSION, "warnings": [],
                   "pagesIndexed": len({c["metadata"]["page"] for c in chunks})}
        # Legacy rows have no original file bytes, so use the extracted content.
        index = MaterialIndex(user_id=owner, digest=hybrid.digest(material.content_text.encode()))
    if not chunks:
        return jsonify(error="No text available. Upload the source again."), 400
    index.details = rag_engine.index_chunks(owner, chunks, details)
    index.chunks = chunks
    flag_modified(index, "chunks")
    material.search_index = index
    material.chunk_count = len(chunks)
    try:
        knowledge.refresh(owner)
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify(error="Document is already indexed."), 409
    return jsonify(material=material.to_dict())


@app.route("/api/materials/<int:material_id>", methods=["DELETE"])
@login_required
def delete_material(material_id):
    user = current_user()
    material = Material.query.filter_by(id=material_id, user_id=user.id).first()
    if not material:
        return jsonify({"error": "Material not found"}), 404

    MaterialAnalysis.query.filter_by(material_id=material.id).delete()
    TopicMap.query.filter_by(user_id=user.id, source_material_id=material.id).update({"source_material_id": None})
    db.session.delete(material)
    db.session.flush()
    knowledge.refresh(user.id)
    db.session.commit()
    # Invalidate pre-upgrade JSON caches. Flask reads all other documents from SQL.
    if not _database_url:
        rag_engine.clear_user_data(user.id)
    return jsonify({"message": "Material deleted"})


# ---------------------------------------------------------------------------
# Topic Map
# ---------------------------------------------------------------------------
def _topic_response(owner, **extra):
    topics = TopicMap.query.filter_by(user_id=owner).all()
    snapshot = db.session.get(KnowledgeMap, owner)
    report = _current_gap_context(owner)[1] if snapshot else []
    return jsonify(topics=[t.to_dict() for t in topics], **knowledge.view(snapshot, report), **extra)


@app.route("/api/topic-map", methods=["GET"])
@login_required
def get_topic_map():
    return _topic_response(current_user().id)


@app.route("/api/topic-map", methods=["PATCH"])
@login_required
def correct_topic_map():
    owner = current_user().id
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not data:
        return jsonify(error="Provide a correction"), 400
    snapshot = db.session.get(KnowledgeMap, owner)
    if not snapshot or data.get("revision") != snapshot.revision:
        return jsonify(error="The map changed. Reload and try again."), 409
    try:
        knowledge.refresh(owner, correction=data)
        db.session.commit()
    except ValueError as exc:
        db.session.rollback()
        return jsonify(error=str(exc)), 400
    except StaleDataError:
        db.session.rollback()
        return jsonify(error="The map changed. Reload and try again."), 409
    return _topic_response(owner)


@app.route("/api/topic-map/rebuild", methods=["POST"])
@login_required
def rebuild_topic_map():
    user = current_user()
    syllabus = Material.query.filter_by(user_id=user.id, material_type="syllabus").first()
    if not syllabus:
        return jsonify({"error": "No syllabus uploaded. Please upload a syllabus first."}), 400

    try:
        snapshot = knowledge.refresh(user.id, rebuild=True)
    except ValueError:
        db.session.rollback()
        return jsonify(error="Check the syllabus headings and source text before rebuilding."), 422
    except Exception:
        db.session.rollback()
        return jsonify(error="Topic map unavailable. Check Gemini configuration and retry."), 503
    for mid, record in snapshot.data["parsed"].items():
        if "nodes" in record:
            MaterialAnalysis.query.filter_by(material_id=int(mid)).update({"topics_detected": len(record["nodes"])})
    db.session.commit()
    return _topic_response(user.id, message="Topic map rebuilt")


# ---------------------------------------------------------------------------
# Quiz
# ---------------------------------------------------------------------------
@app.route("/api/quiz/generate", methods=["POST"])
@login_required
def generate_quiz():
    user = current_user()
    data = request.get_json(silent=True) or {}
    num_questions = bounded_int(data.get("num_questions"), 10, 5, 20)
    if num_questions is None:
        return jsonify({"error": "num_questions must be an integer between 5 and 20"}), 400

    # Get topics from topic map
    topics = TopicMap.query.filter_by(user_id=user.id, parent_topic=None).all()
    if not topics:
        # Fallback: try to get topics from materials
        return jsonify({"error": "No topic map found. Please upload a syllabus first."}), 400

    topic_names = [t.topic_name for t in topics]

    # Avoid repeating questions the student has already seen.
    previous = [
        row.question_text for row in QuizQuestion.query.join(
            QuizAttempt, QuizQuestion.attempt_id == QuizAttempt.id
        ).filter(QuizAttempt.user_id == user.id).order_by(QuizQuestion.id.desc()).limit(500).all()
    ]

    # Generate questions
    questions = quiz_engine.generate_quiz(
        user.id, topic_names, num_questions, previous_questions=previous
    )

    if not questions:
        return jsonify({"error": "Could not generate questions. Make sure you have uploaded study materials."}), 400

    # Create quiz attempt
    attempt = QuizAttempt(
        user_id=user.id,
        total_questions=len(questions),
    )
    db.session.add(attempt)
    db.session.flush()

    # Store questions
    for q in questions:
        qq = QuizQuestion(
            attempt_id=attempt.id,
            topic=q["topic"],
            question_text=q["question_text"],
            options=q["options"],
            correct_answer=q["correct_answer"],
            explanation=q.get("explanation", ""),
            citation=q.get("citation", ""),
            source_chunk=q.get("source_chunk", ""),
        )
        db.session.add(qq)

    db.session.commit()

    return jsonify({
        "message": f"Quiz generated with {len(questions)} questions",
        "attempt": attempt.to_dict(),
    })


@app.route("/api/quiz/<int:attempt_id>/submit", methods=["POST"])
@login_required
def submit_quiz(attempt_id):
    user = current_user()
    attempt = QuizAttempt.query.filter_by(id=attempt_id, user_id=user.id).first()
    if not attempt:
        return jsonify({"error": "Quiz not found"}), 404

    # Repeated submissions must not re-evaluate answers, duplicate TopicScore
    # history, or rebuild the revision plan a second time.
    if attempt.completed_at is not None:
        existing_results = [{
            "question_id": q.id,
            "topic": q.topic,
            "question_text": q.question_text,
            "options": q.options,
            "correct_answer": q.correct_answer,
            "student_answer": q.student_answer,
            "is_correct": q.is_correct,
            "explanation": q.explanation,
            "citation": q.citation,
        } for q in attempt.questions if q.student_answer]
        return jsonify({
            "message": "Quiz already submitted",
            "already_submitted": True,
            "score": attempt.score_percent,
            "correct": attempt.correct_answers,
            "total": attempt.total_questions,
            "unanswered_count": sum(1 for q in attempt.questions if not q.student_answer),
            "results": existing_results,
            "attempt": attempt.to_dict(),
        })

    data = request.get_json(silent=True) or {}
    answers = clean_answers(data.get("answers", {}))
    if answers is None:
        return jsonify({"error": "Answers must be a map of question IDs to A, B, C, or D"}), 400

    correct_count = 0
    unanswered_count = 0
    results = []

    for question in attempt.questions:
        student_answer = answers.get(str(question.id), "")
        if not student_answer:
            unanswered_count += 1
            continue

        # Evaluate
        eval_result = quiz_engine.evaluate_answer_detailed(
            question.question_text,
            question.options,
            question.correct_answer,
            student_answer,
            question.source_chunk or "",
            question.citation or "",
            stored_explanation=question.explanation or "",
        )

        question.student_answer = eval_result["student_answer"]
        question.is_correct = eval_result["is_correct"]
        question.explanation = eval_result["explanation"]

        if eval_result["is_correct"]:
            correct_count += 1

        results.append({
            "question_id": question.id,
            "topic": question.topic,
            "question_text": question.question_text,
            "options": question.options,
            **eval_result,
        })

    # Claim completion atomically after slow model calls. A concurrent retry
    # must discard its pending answer edits and return the winning submission.
    with db.session.no_autoflush:
        claimed = QuizAttempt.query.filter_by(
            id=attempt.id, user_id=user.id, completed_at=None
        ).update({"completed_at": datetime.now(timezone.utc)}, synchronize_session="fetch")
    if not claimed:
        db.session.rollback()
        return submit_quiz(attempt_id)

    attempt.correct_answers = correct_count
    attempt.score_percent = (correct_count / attempt.total_questions * 100) if attempt.total_questions else 0

    # Update topic scores using prior completed assessments
    _update_topic_scores(user.id, attempt)
    db.session.flush()

    # Keep the most recent revision plan aligned with the new diagnosis
    _refresh_latest_revision_plan(user.id, attempt.id)

    db.session.commit()

    return jsonify({
        "message": "Quiz submitted",
        "score": attempt.score_percent,
        "correct": correct_count,
        "total": attempt.total_questions,
        "unanswered_count": unanswered_count,
        "results": results,
        "attempt": attempt.to_dict(),
    })


def _prior_topic_history(user_id, exclude_attempt_id=None):
    """Return TopicScore rows for a user grouped by topic for historical analysis."""
    query = TopicScore.query.filter_by(user_id=user_id)
    if exclude_attempt_id is not None:
        query = query.filter(TopicScore.attempt_id != exclude_attempt_id)
    rows = query.order_by(TopicScore.recorded_at.asc(), TopicScore.id.asc()).all()
    history = defaultdict(list)
    for row in rows:
        history[row.topic].append(row.to_dict())
    return history


def _update_topic_scores(user_id, attempt):
    """Persist per-topic evidence (including unanswered questions and confidence)."""
    topic_stats = defaultdict(lambda: {
        "total": 0, "correct": 0, "wrong": 0, "unanswered": 0,
        "wrong_questions": [],
    })

    for q in attempt.questions:
        stats = topic_stats[q.topic]
        stats["total"] += 1
        if q.student_answer is not None and q.student_answer != "":
            if q.is_correct:
                stats["correct"] += 1
            else:
                stats["wrong"] += 1
                stats["wrong_questions"].append(q.question_text)
        else:
            stats["unanswered"] += 1

    recorded_topics = {
        row.topic for row in TopicScore.query.filter_by(user_id=user_id, attempt_id=attempt.id).all()
    }
    prior_history = _prior_topic_history(user_id, exclude_attempt_id=attempt.id)
    for topic, stats in topic_stats.items():
        if topic in recorded_topics:
            continue
        classification = gap_analyzer.classify_topic_attempt(
            topic,
            stats,
            prior_history.get(topic, []),
            current_attempt_id=attempt.id,
        )
        answered = classification["answered"]
        # Store the attempt's own accuracy so history can be re-weighted later
        # without double-counting previous blended scores.
        pct = (stats["correct"] / answered * 100) if answered else 0.0

        ts = TopicScore(
            user_id=user_id,
            topic=topic,
            attempt_id=attempt.id,
            total_questions=stats["total"],
            correct=stats["correct"],
            answered=answered,
            unanswered=classification["unanswered"],
            score_percent=round(pct, 1),
            status=classification["status"],
            confidence=classification["confidence"],
            evidence_state=classification["evidence_state"],
        )
        db.session.add(ts)


def _refresh_latest_revision_plan(user_id, attempt_id):
    """Regenerate the saved revision plan after new quiz results, if one exists."""
    rp = RevisionPlan.query.filter_by(user_id=user_id).order_by(
        RevisionPlan.created_at.desc(), RevisionPlan.id.desc()
    ).first()
    if not rp:
        return
    try:
        _, report = _current_gap_context(user_id)
        plan = gap_analyzer.generate_revision_plan(
            report, rp.available_days or 7, rp.hours_per_day or 2.0
        )
        plan["updated_after_attempt_id"] = attempt_id
        valid, issues = gap_analyzer.validate_plan_schedule(
            plan, rp.available_days or 7, rp.hours_per_day or 2.0,
            allowed_topics={item["topic"] for item in report} or {"General review"},
        )
        if not valid:
            plan = gap_analyzer.build_deterministic_plan(
                report, rp.available_days or 7, rp.hours_per_day or 2.0
            )
            plan["updated_after_attempt_id"] = attempt_id
            plan["validation"]["issues"] = issues
        rp.plan = plan
    except Exception:
        app.logger.exception("Could not refresh revision plan after attempt %s", attempt_id)


def _current_gap_context(user_id):
    """Build the evidence-aware gap report from the latest attempt + history."""
    attempt = QuizAttempt.query.filter_by(user_id=user_id).filter(
        QuizAttempt.completed_at.isnot(None)
    ).order_by(QuizAttempt.completed_at.desc(), QuizAttempt.id.desc()).first()
    if not attempt:
        return None, []

    questions_data = [{
        "topic": q.topic,
        "is_correct": q.is_correct,
        "question_text": q.question_text,
    } for q in attempt.questions]

    topics = TopicMap.query.filter_by(user_id=user_id, parent_topic=None).all()
    topic_freq = {t.topic_name: t.exam_frequency for t in topics}
    known_topics = [t.topic_name for t in topics]
    history = _prior_topic_history(user_id, exclude_attempt_id=attempt.id)

    report = gap_analyzer.analyze_gaps(
        questions_data,
        topic_freq,
        topic_history=history,
        known_topics=known_topics,
        current_attempt_id=attempt.id,
    )
    return attempt, report


@app.route("/api/quiz/history", methods=["GET"])
@login_required
def quiz_history():
    user = current_user()
    attempts = QuizAttempt.query.filter_by(user_id=user.id).order_by(QuizAttempt.started_at.desc()).all()
    return jsonify({"attempts": [a.to_dict() for a in attempts]})


@app.route("/api/quiz/<int:attempt_id>", methods=["GET"])
@login_required
def get_quiz(attempt_id):
    user = current_user()
    attempt = QuizAttempt.query.filter_by(id=attempt_id, user_id=user.id).first()
    if not attempt:
        return jsonify({"error": "Quiz not found"}), 404
    return jsonify({"attempt": attempt.to_dict()})


# ---------------------------------------------------------------------------
# Gap Report
# ---------------------------------------------------------------------------
@app.route("/api/gap-report", methods=["GET"])
@login_required
def get_gap_report():
    user = current_user()
    attempt, report = _current_gap_context(user.id)
    if not attempt:
        return jsonify({"error": "No completed quizzes yet. Take a quiz first."}), 400

    return jsonify({"gap_report": report, "attempt_id": attempt.id})


# ---------------------------------------------------------------------------
# Revision Plan
# ---------------------------------------------------------------------------
@app.route("/api/revision-plan", methods=["POST"])
@login_required
def create_revision_plan():
    user = current_user()
    data = request.get_json(silent=True) or {}
    available_days = bounded_int(data.get("available_days"), 7, 1, 30)
    hours_per_day = bounded_float(data.get("hours_per_day"), 2.0, 0.5, 12)
    if available_days is None or hours_per_day is None:
        return jsonify({
            "error": "available_days must be 1-30 and hours_per_day must be 0.5-12"
        }), 400

    attempt, gap_report = _current_gap_context(user.id)
    if not attempt:
        return jsonify({"error": "No completed quizzes. Take a quiz first."}), 400

    plan = gap_analyzer.generate_revision_plan(gap_report, available_days, hours_per_day)
    valid, issues = gap_analyzer.validate_plan_schedule(
        plan, available_days, hours_per_day,
        allowed_topics={item["topic"] for item in gap_report} or {"General review"},
    )
    if not valid:
        plan = gap_analyzer.build_deterministic_plan(gap_report, available_days, hours_per_day)
        plan["validation"]["issues"] = issues

    # Save plan
    rp = RevisionPlan(
        user_id=user.id,
        available_days=available_days,
        hours_per_day=hours_per_day,
    )
    rp.plan = plan
    db.session.add(rp)
    db.session.commit()

    return jsonify({"plan": plan, "plan_id": rp.id})


@app.route("/api/revision-plan", methods=["GET"])
@login_required
def get_revision_plan():
    user = current_user()
    rp = RevisionPlan.query.filter_by(user_id=user.id).order_by(
        RevisionPlan.created_at.desc(), RevisionPlan.id.desc()
    ).first()
    if not rp:
        return jsonify({"error": "No revision plan yet. Generate one after taking a quiz."}), 400
    return jsonify({"plan": rp.plan, "plan_id": rp.id})


# ---------------------------------------------------------------------------
# Explain Topic (RAG Chat)
# ---------------------------------------------------------------------------
@app.route("/api/explain", methods=["POST"])
@login_required
def explain_topic():
    user = current_user()
    data = request.get_json(silent=True) or {}
    query = data.get("query", "")
    query = query.strip() if isinstance(query, str) else ""
    if not query:
        return jsonify({"error": "Please provide a question or topic"}), 400
    if len(query) > MAX_QUERY_LENGTH:
        return jsonify({"error": f"Query must be at most {MAX_QUERY_LENGTH} characters"}), 400

    # RETRIEVAL
    retrieved = rag_engine.retrieve(user.id, query, n_results=5)

    if not retrieved:
        return jsonify({
            "answer": "I couldn't find relevant information in your uploaded materials. Please upload more study material.",
            "sources": [],
        })

    # GENERATION
    try:
        answer = rag_engine.generate_with_context(
            prompt=f"Explain the following topic/question clearly and concisely for a student:\n\n{query}",
            retrieved_chunks=retrieved,
            system_instruction="Explain in simple, student-friendly language. Use bullet points where helpful.",
        )
    except Exception:
        answer = "Explanation unavailable. Review the matched passages below and retry later."

    sources = [{
        **r["metadata"],
        "relevance": r["relevance_score"],
        "preview": r["text"][:200] + "...",
    } for r in retrieved]

    return jsonify({"answer": answer, "sources": sources})


# ---------------------------------------------------------------------------
# Progress Dashboard
# ---------------------------------------------------------------------------
@app.route("/api/progress", methods=["GET"])
@login_required
def get_progress():
    user = current_user()
    scores = TopicScore.query.filter_by(user_id=user.id).order_by(
        TopicScore.recorded_at, TopicScore.id
    ).all()
    scores_data = [s.to_dict() for s in scores]
    _, gap_report = _current_gap_context(user.id)
    progress = gap_analyzer.get_progress_data(scores_data, current_gap_report=gap_report)

    progress["masteredTopics"] = [
        item["topic"] for item in gap_report if item["confident_mastery"]
    ]
    progress["needsRevision"] = [
        item["topic"] for item in gap_report
        if item["status"] in {"weak", "medium"} or item["evidence_state"] == "insufficient_evidence"
    ]

    # Add attempt history
    attempts = QuizAttempt.query.filter_by(user_id=user.id).filter(
        QuizAttempt.completed_at.isnot(None)
    ).order_by(QuizAttempt.started_at).all()

    progress["attempts"] = [{
        "id": a.id,
        "date": a.completed_at.isoformat() if a.completed_at else None,
        "score_percent": a.score_percent,
        "total_questions": a.total_questions,
        "correct_answers": a.correct_answers,
    } for a in attempts]

    return jsonify({"progress": progress})


# ---------------------------------------------------------------------------
# Teacher Class Reports
# ---------------------------------------------------------------------------
# Exclude lookalike characters so codes are easy to read aloud in class.
CLASS_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def generate_class_code():
    for _ in range(12):
        code = "".join(secrets.choice(CLASS_CODE_ALPHABET) for _ in range(6))
        if not Classroom.query.filter_by(code=code).first():
            return code
    raise RuntimeError("Could not generate a unique class code")


@app.route("/api/classes", methods=["GET", "POST"])
@teacher_required
def classes():
    """List the teacher's classes or create a new one with a join code."""
    user = current_user()
    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        name = str(data.get("name") or "").strip()
        if len(name) < 2 or len(name) > 120:
            return jsonify({"error": "Class name must be 2-120 characters."}), 400
        classroom = Classroom(teacher_id=user.id, name=name, code=generate_class_code())
        db.session.add(classroom)
        db.session.commit()
        return jsonify({"classroom": classroom.to_dict()}), 201

    rows = Classroom.query.filter_by(teacher_id=user.id).order_by(Classroom.created_at.desc()).all()
    counts = {}
    if rows:
        class_ids = [row.id for row in rows]
        counts = {
            row.classroom_id: row.total
            for row in db.session.query(
                ClassMembership.classroom_id,
                func.count(ClassMembership.id).label("total"),
            ).filter(ClassMembership.classroom_id.in_(class_ids)).group_by(ClassMembership.classroom_id).all()
        }
    return jsonify({"classes": [row.to_dict(student_count=counts.get(row.id, 0)) for row in rows]})


@app.route("/api/classes/join", methods=["POST"])
@login_required
def join_class():
    """Join a class with the code shared by the teacher."""
    user = current_user()
    if user.role == "teacher":
        return jsonify({"error": "Use a student account to join a class."}), 403
    code = str((request.get_json(silent=True) or {}).get("code") or "").strip().upper()
    if not code:
        return jsonify({"error": "Enter the class code."}), 400

    classroom = Classroom.query.filter_by(code=code).first()
    if not classroom:
        return jsonify({"error": "No class found for that code."}), 404
    existing = ClassMembership.query.filter_by(classroom_id=classroom.id, student_id=user.id).first()
    if not existing:
        db.session.add(ClassMembership(classroom_id=classroom.id, student_id=user.id))
        db.session.commit()
    return jsonify({"message": f"Joined {classroom.name}", "classroom": classroom.to_dict()})


def build_class_gap_report(classroom):
    """Aggregate the latest topic score of each member into one class report."""
    member_ids = [
        row.student_id
        for row in ClassMembership.query.filter_by(classroom_id=classroom.id).all()
    ]
    student_count = len(member_ids)
    if not member_ids:
        return {
            "classroom": classroom.to_dict(student_count=0),
            "summary": {
                "students": 0,
                "studentsAssessed": 0,
                "topics": 0,
                "weakTopics": 0,
                "averageMastery": 0,
            },
            "gap_report": [],
        }

    # Keep the most recent score per student and topic, so students who take
    # more quizzes do not outweigh the rest of the class.
    latest = {}
    for score in TopicScore.query.filter(
        TopicScore.user_id.in_(member_ids)
    ).order_by(TopicScore.recorded_at.asc(), TopicScore.id.asc()).all():
        latest[(score.user_id, score.topic)] = score

    by_topic = defaultdict(list)
    for score in latest.values():
        by_topic[score.topic].append(score)

    frequency = defaultdict(lambda: [0, 0])
    for row in TopicMap.query.filter(
        TopicMap.user_id.in_(member_ids),
        TopicMap.parent_topic.is_(None),
    ).all():
        bucket = frequency[row.topic_name]
        bucket[0] += row.exam_frequency or 0
        bucket[1] += 1

    report = []
    for topic, scores in by_topic.items():
        average = round(sum(score.score_percent or 0 for score in scores) / len(scores), 1)
        weak = sum(1 for score in scores if (score.score_percent or 0) < 40)
        medium = sum(1 for score in scores if 40 <= (score.score_percent or 0) < 75)
        strong = len(scores) - weak - medium
        bucket = frequency.get(topic)
        exam_frequency = round(bucket[0] / bucket[1]) if bucket and bucket[1] else 0
        status = "strong" if average >= 75 else "medium" if average >= 40 else "weak"
        emoji = "🟢" if status == "strong" else "🟡" if status == "medium" else "🔴"
        reason = (
            f"{weak} of {len(scores)} students scored below 40% on {topic}. Revisit it as a group."
            if weak
            else f"Most students are comfortable with {topic}. Keep it in light revision."
        )
        report.append({
            "topic": topic,
            "status": status,
            "emoji": emoji,
            "scorePercent": average,
            "score_percent": average,
            "students": len(scores),
            "weakCount": weak,
            "mediumCount": medium,
            "strongCount": strong,
            "examFrequency": exam_frequency,
            "exam_frequency": exam_frequency,
            "priorityScore": gap_analyzer._calculate_priority(average, exam_frequency),
            "priority_score": gap_analyzer._calculate_priority(average, exam_frequency),
            "reason": reason,
        })

    report.sort(key=lambda item: item["priorityScore"], reverse=True)
    return {
        "classroom": classroom.to_dict(student_count=student_count),
        "summary": {
            "students": student_count,
            "studentsAssessed": len({score.user_id for score in latest.values()}),
            "topics": len(report),
            "weakTopics": sum(1 for item in report if item["status"] == "weak"),
            "averageMastery": round(
                sum(item["scorePercent"] for item in report) / len(report), 1
            ) if report else 0,
        },
        "gap_report": report,
    }


@app.route("/api/classes/<int:class_id>/gap-report", methods=["GET"])
@teacher_required
def class_gap_report(class_id):
    """Return an aggregated gap report for one of the teacher's classes."""
    classroom = owned_classroom(class_id)
    if not classroom:
        return jsonify({"error": "Class not found"}), 404
    return jsonify(build_class_gap_report(classroom))


# ---------------------------------------------------------------------------
# Health / Info
# ---------------------------------------------------------------------------
@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "app": "GapFinder AI", "version": "1.0.0"})


@app.route("/api/rag-info", methods=["GET"])
def rag_info():
    """Describe how retrieval-augmented generation is used in the app."""
    return jsonify({
        "rag_architecture": {
            "retrieval": {
                "description": "Owner-scoped document indexes combine TF-IDF with available semantic embeddings using reciprocal rank fusion.",
                "components": ["Page-aware extraction and OCR", "Section-aware overlap", "SQLite/PostgreSQL indexes", "Keyword fallback"],
                "when_used": "Every time a question is generated, an answer is evaluated, or a topic is explained.",
            },
            "generation": {
                "description": "Gemini LLM receives ONLY retrieved chunks as context. It is strictly prompted to use only the provided source material.",
                "components": ["Google Gemini 3.5 Flash Lite", "Strict system prompts", "Citation enforcement"],
                "when_used": "Quiz generation, answer evaluation, topic explanation, revision plan creation.",
            },
            "separation": {
                "description": "Retrieval and generation are kept strictly separate. The LLM never queries the database directly — retrieved chunks are passed as text context.",
                "flow": "Query → Hybrid retrieval → Top-K chunks → Gemini → Response with citations",
            },
            "validation": {
                "description": "Generated questions and revision plans are validated against source evidence and constraints before they are saved. Invalid questions are rejected, and invalid or failed AI plans fall back to a deterministic evidence-based planner.",
                "components": ["Explicit source_index requirement", "Citation derived only from retrieved chunk metadata", "Duplicate detection", "Source-grounded explanation check", "Exact daily time-budget validation", "Deterministic plan fallback"],
            },
        }
    })


# ---------------------------------------------------------------------------
# DB Init
# ---------------------------------------------------------------------------
def user_column_statements(dialect_name):
    """Return dialect-safe migrations for newer auth columns."""
    boolean_default = "FALSE" if dialect_name == "postgresql" else "0"
    return [
        ("full_name", "ALTER TABLE users ADD COLUMN full_name VARCHAR(120)"),
        ("phone", "ALTER TABLE users ADD COLUMN phone VARCHAR(30)"),
        (
            "email_verified",
            f"ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT {boolean_default}",
        ),
        (
            "auth_provider",
            "ALTER TABLE users ADD COLUMN auth_provider VARCHAR(20) NOT NULL DEFAULT 'password'",
        ),
        ("google_sub", "ALTER TABLE users ADD COLUMN google_sub VARCHAR(255)"),
        ("deleted_at", "ALTER TABLE users ADD COLUMN deleted_at TIMESTAMP"),
        (
            "role",
            "ALTER TABLE users ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'student'",
        ),
        ("roll_number", "ALTER TABLE users ADD COLUMN roll_number VARCHAR(40)"),
        ("teacher_id_number", "ALTER TABLE users ADD COLUMN teacher_id_number VARCHAR(40)"),
        ("course", "ALTER TABLE users ADD COLUMN course VARCHAR(120)"),
        ("semester", "ALTER TABLE users ADD COLUMN semester VARCHAR(40)"),
        ("department", "ALTER TABLE users ADD COLUMN department VARCHAR(120)"),
    ]


def ensure_user_columns():
    """Add newer auth columns to databases created by older builds."""
    inspector = inspect(db.engine)
    existing = {column["name"] for column in inspector.get_columns("users")}
    with db.engine.begin() as connection:
        for name, statement in user_column_statements(db.engine.dialect.name):
            if name not in existing:
                connection.execute(text(statement))


def topic_score_column_statements():
    """Dialect-safe additive columns for diagnostic evidence on topic_scores."""
    return [
        ("answered", "ALTER TABLE topic_scores ADD COLUMN answered INTEGER"),
        ("unanswered", "ALTER TABLE topic_scores ADD COLUMN unanswered INTEGER DEFAULT 0"),
        ("confidence", "ALTER TABLE topic_scores ADD COLUMN confidence VARCHAR(20)"),
        ("evidence_state", "ALTER TABLE topic_scores ADD COLUMN evidence_state VARCHAR(30)"),
    ]


def ensure_topic_score_columns():
    """Add diagnostic evidence columns to existing topic_scores tables."""
    inspector = inspect(db.engine)
    if "topic_scores" not in inspector.get_table_names():
        return
    existing = {column["name"] for column in inspector.get_columns("topic_scores")}
    added = set()
    with db.engine.begin() as connection:
        for name, statement in topic_score_column_statements():
            if name not in existing:
                connection.execute(text(statement))
                added.add(name)
    if "answered" in added:
        # Legacy rows only recorded answered questions, so backfill them.
        with db.engine.begin() as connection:
            connection.execute(text(
                "UPDATE topic_scores SET answered = total_questions "
                "WHERE answered IS NULL AND total_questions IS NOT NULL"
            ))


def init_db():
    with app.app_context():
        db.create_all()
        ensure_user_columns()
        ensure_topic_score_columns()


# Serverless functions have no __main__ block, so initialise the hosted database
# when the module is imported. This is a no-op once the tables already exist.
if os.environ.get("DATABASE_URL"):
    init_db()


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    init_db()
    print("GapFinder AI backend running on http://localhost:5000")
    app.run(debug=False, use_reloader=False, port=5000)
