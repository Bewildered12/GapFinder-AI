"""Two-step registration and Google sign-in API behavior."""

import importlib
import os
import sys
from datetime import timedelta

import pytest


@pytest.fixture
def auth_client(monkeypatch, tmp_path):
    """Load the Flask app against an isolated database for each test."""
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'auth.db'}")
    monkeypatch.setenv("ALLOW_DEV_OTP", "true")
    # Set an empty value so load_dotenv() cannot restore a local .env client ID.
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "")
    sys.modules.pop("app", None)
    module = importlib.import_module("app")
    yield module.app.test_client()
    sys.modules.pop("app", None)


def profile(
    username="alex_morgan",
    email="alex@example.edu",
    phone="+91 98765 43210",
    roll_number="ECE-2026-042",
):
    return {
        "name": "Alex Morgan",
        "username": username,
        "phone": phone,
        "email": email,
        "password": "study-gaps-2026",
        "confirmPassword": "study-gaps-2026",
        "role": "student",
        "rollNumber": roll_number,
    }


def seed_study_data(client, upload_folder, username="alex_morgan", other_username="other_student"):
    """Create user-owned records and one upload for deletion tests."""
    with client.application.app_context():
        from server.models import (
            db,
            User,
            Material,
            MaterialAnalysis,
            TopicMap,
            QuizAttempt,
            QuizQuestion,
            TopicScore,
            RevisionPlan,
        )

        user = User.query.filter_by(username=username).one()
        other_user = User.query.filter_by(username=other_username).one()

        material = Material(
            user_id=user.id,
            filename="notes.txt",
            material_type="notes",
            content_text="Private study notes",
            chunk_count=2,
        )
        other_material = Material(
            user_id=other_user.id,
            filename="other.txt",
            material_type="notes",
            content_text="Another student's notes",
            chunk_count=1,
        )
        db.session.add_all([material, other_material])
        db.session.flush()

        db.session.add_all([
            MaterialAnalysis(material_id=material.id, file_size=18, chunks_created=2),
            MaterialAnalysis(material_id=other_material.id, file_size=21, chunks_created=1),
            TopicMap(user_id=user.id, topic_name="Signals", source_material_id=material.id),
            QuizAttempt(user_id=user.id, total_questions=1),
        ])
        db.session.flush()

        attempt = QuizAttempt.query.filter_by(user_id=user.id).one()
        db.session.add_all([
            QuizQuestion(
                attempt_id=attempt.id,
                topic="Signals",
                question_text="What is a signal?",
                options_json="[]",
                correct_answer="A",
            ),
            TopicScore(user_id=user.id, topic="Signals", attempt_id=attempt.id),
            RevisionPlan(user_id=user.id, plan_json="{}"),
        ])
        db.session.commit()

        upload_path = upload_folder / f"{user.id}_notes.txt"
        upload_path.write_text("private upload", encoding="utf-8")
        return {"user_id": user.id, "other_material_id": other_material.id, "upload_path": upload_path}


def test_direct_registration_signs_in_with_full_profile(auth_client):
    response = auth_client.post("/api/auth/register", json=profile())
    assert response.status_code == 201
    user = response.get_json()["user"]
    assert user["name"] == "Alex Morgan"
    assert user["phone"] == "+91 98765 43210"
    assert auth_client.get("/api/auth/me").status_code == 200


def test_paused_otp_flow_still_creates_account_after_verify(auth_client):
    start = auth_client.post("/api/auth/register/start", json=profile())
    assert start.status_code == 202
    payload = start.get_json()
    assert payload["token"]
    assert payload["devOtp"]

    assert auth_client.get("/api/auth/me").status_code == 401

    verify = auth_client.post(
        "/api/auth/register/verify",
        json={"token": payload["token"], "otp": payload["devOtp"]},
    )
    assert verify.status_code == 201
    user = verify.get_json()["user"]
    assert user["name"] == "Alex Morgan"
    assert user["initials"] == "AM"
    assert user["emailVerified"] is True

    me = auth_client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.get_json()["user"]["username"] == "alex_morgan"


def test_incorrect_otp_does_not_sign_in(auth_client):
    start = auth_client.post("/api/auth/register/start", json=profile())
    payload = start.get_json()

    wrong = auth_client.post(
        "/api/auth/register/verify",
        json={"token": payload["token"], "otp": "000000" if payload["devOtp"] != "000000" else "111111"},
    )
    assert wrong.status_code == 400
    assert "remaining" in wrong.get_json()["error"]
    assert auth_client.get("/api/auth/me").status_code == 401


def test_duplicate_mobile_number_is_rejected(auth_client):
    first = profile()
    started = auth_client.post("/api/auth/register/start", json=first)
    challenge = started.get_json()
    assert auth_client.post(
        "/api/auth/register/verify",
        json={"token": challenge["token"], "otp": challenge["devOtp"]},
    ).status_code == 201

    second = profile(username="second_student", email="second@example.edu", roll_number="ECE-2026-099")
    response = auth_client.post("/api/auth/register/start", json=second)
    assert response.status_code == 409
    assert response.get_json()["error"] == "Mobile number is already registered."


def test_google_requires_configuration(auth_client):
    response = auth_client.post("/api/auth/google", json={"id_token": "fake"})
    assert response.status_code == 503
    assert "GOOGLE_CLIENT_ID" in response.get_json()["error"]


def test_google_user_can_add_phone_later(auth_client, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-client-id")
    from google.oauth2 import id_token as google_id_token

    monkeypatch.setattr(google_id_token, "verify_oauth2_token", lambda *args, **kwargs: {
        "sub": "google-123",
        "email": "google.student@example.edu",
        "email_verified": True,
        "name": "Google Student",
    })

    signin = auth_client.post("/api/auth/google", json={"id_token": "fake"})
    assert signin.status_code == 200
    assert signin.get_json()["user"]["phone"] == ""

    saved = auth_client.patch("/api/auth/me", json={"phone": "+91 98765 43210"})
    assert saved.status_code == 200
    assert saved.get_json()["user"]["phone"] == "+91 98765 43210"
    assert auth_client.get("/api/auth/me").get_json()["user"]["phone"] == "+91 98765 43210"


def test_profile_phone_update_validates_and_checks_duplicates(auth_client):
    assert auth_client.patch("/api/auth/me", json={"phone": "+91 90000 00000"}).status_code == 401

    first = profile()
    assert auth_client.post("/api/auth/register", json=first).status_code == 201
    second = profile(username="second_student", email="second@example.edu", roll_number="ECE-2026-099", phone="+91 90000 11111")
    assert auth_client.post("/api/auth/register", json=second).status_code == 201

    # Registration signs in the newest user, so return to the first account.
    assert auth_client.post("/api/auth/login", json={
        "username": first["username"],
        "password": first["password"],
    }).status_code == 200

    invalid = auth_client.patch("/api/auth/me", json={"phone": "not-a-phone"})
    assert invalid.status_code == 400

    duplicate = auth_client.patch("/api/auth/me", json={"phone": "+91 90000 11111"})
    assert duplicate.status_code == 409
    assert duplicate.get_json()["error"] == "Mobile number is already registered."

    cleared = auth_client.patch("/api/auth/me", json={"phone": ""})
    assert cleared.status_code == 200
    assert cleared.get_json()["user"]["phone"] == ""


def test_profile_name_username_and_phone_can_be_updated(auth_client):
    assert auth_client.patch("/api/auth/me", json={"name": "New Name"}).status_code == 401

    assert auth_client.post("/api/auth/register", json=profile()).status_code == 201
    updated = auth_client.patch("/api/auth/me", json={
        "name": "Jordan Lee",
        "username": "alex_morgan_2026",
        "phone": "+91 90000 33333",
    })
    assert updated.status_code == 200
    user = updated.get_json()["user"]
    assert user["name"] == "Jordan Lee"
    assert user["fullName"] == "Jordan Lee"
    assert user["username"] == "alex_morgan_2026"
    assert user["initials"] == "JL"
    assert user["phone"] == "+91 90000 33333"

    me = auth_client.get("/api/auth/me").get_json()["user"]
    assert me["name"] == "Jordan Lee"
    assert me["username"] == "alex_morgan_2026"

    # Omitted fields keep their current values.
    partial = auth_client.patch("/api/auth/me", json={"name": "Alex Morgan"})
    assert partial.status_code == 200
    assert partial.get_json()["user"]["name"] == "Alex Morgan"
    assert partial.get_json()["user"]["username"] == "alex_morgan_2026"
    assert partial.get_json()["user"]["phone"] == "+91 90000 33333"


def test_profile_update_validates_name_username_and_duplicates(auth_client):
    assert auth_client.post("/api/auth/register", json=profile()).status_code == 201
    other = profile(username="second_student", email="second@example.edu", roll_number="ECE-2026-099", phone="+91 90000 11111")
    assert auth_client.post("/api/auth/register", json=other).status_code == 201

    # Registration signs in the newest user, so return to the first account.
    assert auth_client.post("/api/auth/login", json={
        "username": profile()["username"],
        "password": profile()["password"],
    }).status_code == 200

    assert auth_client.patch("/api/auth/me", json={"name": "A"}).status_code == 400
    assert auth_client.patch("/api/auth/me", json={"username": "bad name"}).status_code == 400

    duplicate = auth_client.patch("/api/auth/me", json={"username": other["username"]})
    assert duplicate.status_code == 409
    assert duplicate.get_json()["error"] == "Username is already registered."

    assert auth_client.get("/api/auth/me").get_json()["user"]["username"] == profile()["username"]


def test_profile_id_numbers_can_be_updated_and_validated(auth_client):
    student = profile()
    assert auth_client.post("/api/auth/register", json=student).status_code == 201

    updated = auth_client.patch("/api/auth/me", json={"rollNumber": "ECE-2026-777"})
    assert updated.status_code == 200
    assert updated.get_json()["user"]["rollNumber"] == "ECE-2026-777"
    assert auth_client.patch("/api/auth/me", json={"rollNumber": ""}).status_code == 400

    other = profile(
        username="second_student",
        email="second@example.edu",
        phone="+91 90000 55555",
        roll_number="ECE-2026-888",
    )
    assert auth_client.post("/api/auth/register", json=other).status_code == 201
    assert auth_client.post("/api/auth/login", json={
        "username": student["username"],
        "password": student["password"],
    }).status_code == 200
    duplicate = auth_client.patch("/api/auth/me", json={"rollNumber": other["rollNumber"]})
    assert duplicate.status_code == 409
    assert duplicate.get_json()["error"] == "Roll number is already registered."

    teacher = {
        **profile(username="teacher_one", email="teacher@example.edu", phone="+91 90000 44444", roll_number=""),
        "role": "teacher",
        "teacherIdNumber": "FAC-ECE-014",
    }
    assert auth_client.post("/api/auth/register", json=teacher).status_code == 201
    teacher_update = auth_client.patch("/api/auth/me", json={"teacherIdNumber": "FAC-ECE-099"})
    assert teacher_update.status_code == 200
    assert teacher_update.get_json()["user"]["teacherIdNumber"] == "FAC-ECE-099"


def test_change_password_validates_and_updates_credentials(auth_client):
    password_payload = {
        "current_password": profile()["password"],
        "new_password": "new-password-2026",
        "confirm_password": "new-password-2026",
    }
    assert auth_client.post("/api/auth/me/password", json=password_payload).status_code == 401
    assert auth_client.post("/api/auth/register", json=profile()).status_code == 201

    wrong = auth_client.post("/api/auth/me/password", json={
        **password_payload,
        "current_password": "not-the-password",
    })
    assert wrong.status_code == 400
    assert wrong.get_json()["error"] == "Current password is incorrect."

    mismatch = auth_client.post("/api/auth/me/password", json={
        **password_payload,
        "confirm_password": "different-2026",
    })
    assert mismatch.status_code == 400
    assert mismatch.get_json()["error"] == "Passwords do not match."

    assert auth_client.post("/api/auth/me/password", json={
        **password_payload,
        "new_password": "short",
        "confirm_password": "short",
    }).status_code == 400

    unchanged = auth_client.post("/api/auth/me/password", json={
        **password_payload,
        "new_password": profile()["password"],
        "confirm_password": profile()["password"],
    })
    assert unchanged.status_code == 400

    assert auth_client.post("/api/auth/me/password", json=password_payload).status_code == 200
    assert auth_client.get("/api/auth/me").status_code == 200
    assert auth_client.post("/api/auth/login", json={
        "username": profile()["username"],
        "password": profile()["password"],
    }).status_code == 401
    assert auth_client.post("/api/auth/login", json={
        "username": profile()["username"],
        "password": "new-password-2026",
    }).status_code == 200


def test_google_account_cannot_change_password(auth_client, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-client-id")
    from google.oauth2 import id_token as google_id_token

    monkeypatch.setattr(google_id_token, "verify_oauth2_token", lambda *args, **kwargs: {
        "sub": "google-password-test",
        "email": "google.password@example.edu",
        "email_verified": True,
        "name": "Google Student",
    })
    assert auth_client.post("/api/auth/google", json={"id_token": "fake"}).status_code == 200

    response = auth_client.post("/api/auth/me/password", json={
        "current_password": "anything",
        "new_password": "new-password-2026",
        "confirm_password": "new-password-2026",
    })
    assert response.status_code == 400
    assert "Google" in response.get_json()["error"]


def test_delete_account_is_soft_and_restored_by_login(auth_client, tmp_path):
    assert auth_client.delete("/api/auth/me").status_code == 401

    app_module = sys.modules["app"]
    upload_folder = tmp_path / "uploads"
    upload_folder.mkdir()
    app_module.app.config["UPLOAD_FOLDER"] = str(upload_folder)

    first = profile()
    assert auth_client.post("/api/auth/register", json=first).status_code == 201
    other = profile(username="other_student", email="other@example.edu", phone="+91 90000 22222", roll_number="ECE-2026-100")
    assert auth_client.post("/api/auth/register", json=other).status_code == 201
    assert auth_client.post("/api/auth/login", json={
        "username": first["username"],
        "password": first["password"],
    }).status_code == 200

    seeded = seed_study_data(auth_client, upload_folder)
    response = auth_client.delete("/api/auth/me")
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["message"] == "Account scheduled for deletion"
    assert payload["deletedAt"] and payload["restoreUntil"]
    assert auth_client.get("/api/auth/me").status_code == 401
    assert seeded["upload_path"].exists()

    # A different active session for the same account is also blocked.
    with auth_client.session_transaction() as flask_session:
        flask_session["user_id"] = seeded["user_id"]
    assert auth_client.get("/api/auth/me").status_code == 401

    with auth_client.application.app_context():
        from server.models import db, User, Material, QuizAttempt

        user = db.session.get(User, seeded["user_id"])
        assert user is not None
        assert user.deleted_at is not None
        assert Material.query.filter_by(user_id=user.id).count() == 1
        assert QuizAttempt.query.filter_by(user_id=user.id).count() == 1

    restored = auth_client.post("/api/auth/login", json={
        "username": first["username"],
        "password": first["password"],
    })
    assert restored.status_code == 200
    assert restored.get_json()["user"]["username"] == first["username"]
    assert auth_client.get("/api/auth/me").status_code == 200

    with auth_client.application.app_context():
        from server.models import db, User

        assert db.session.get(User, seeded["user_id"]).deleted_at is None


def test_expired_deleted_account_is_purged_on_next_request(auth_client, monkeypatch, tmp_path):
    app_module = sys.modules["app"]
    cleared_rag_users = []
    monkeypatch.setattr(
        app_module.rag_engine,
        "clear_user_data",
        lambda user_id: cleared_rag_users.append(user_id),
    )

    upload_folder = tmp_path / "uploads"
    upload_folder.mkdir()
    app_module.app.config["UPLOAD_FOLDER"] = str(upload_folder)

    first = profile()
    assert auth_client.post("/api/auth/register", json=first).status_code == 201
    assert auth_client.post("/api/auth/register", json=profile(
        username="other_student",
        email="other@example.edu",
        phone="+91 90000 22222",
        roll_number="ECE-2026-100",
    )).status_code == 201
    assert auth_client.post("/api/auth/login", json={
        "username": first["username"],
        "password": first["password"],
    }).status_code == 200

    seeded = seed_study_data(auth_client, upload_folder)

    with auth_client.application.app_context():
        from server.models import db, User

        user = db.session.get(User, seeded["user_id"])
        user.deleted_at = app_module.utc_now() - timedelta(days=8)
        db.session.commit()

    assert auth_client.get("/api/health").status_code == 200
    assert cleared_rag_users == [seeded["user_id"]]
    assert not seeded["upload_path"].exists()
    assert auth_client.post("/api/auth/login", json={
        "username": first["username"],
        "password": first["password"],
    }).status_code == 401

    with auth_client.application.app_context():
        from server.models import (
            db,
            User,
            Material,
            MaterialAnalysis,
            TopicMap,
            QuizAttempt,
            QuizQuestion,
            TopicScore,
            RevisionPlan,
        )

        assert db.session.get(User, seeded["user_id"]) is None
        assert db.session.get(Material, seeded["other_material_id"]) is not None
        assert MaterialAnalysis.query.count() == 1
        assert TopicMap.query.filter_by(user_id=seeded["user_id"]).count() == 0
        assert QuizAttempt.query.filter_by(user_id=seeded["user_id"]).count() == 0
        assert QuizQuestion.query.count() == 0
        assert TopicScore.query.filter_by(user_id=seeded["user_id"]).count() == 0
        assert RevisionPlan.query.filter_by(user_id=seeded["user_id"]).count() == 0


def test_postgres_migration_uses_boolean_default(monkeypatch, tmp_path):
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'migration.db'}")
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "")
    sys.modules.pop("app", None)
    try:
        module = importlib.import_module("app")
        statements = dict(module.user_column_statements("postgresql"))
        assert statements["email_verified"].endswith("BOOLEAN NOT NULL DEFAULT FALSE")
        assert statements["deleted_at"] == "ALTER TABLE users ADD COLUMN deleted_at TIMESTAMP"
    finally:
        sys.modules.pop("app", None)
