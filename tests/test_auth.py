"""Two-step registration and Google sign-in API behavior."""

import importlib
import os
import sys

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


def profile(username="alex_morgan", email="alex@example.edu", phone="+91 98765 43210"):
    return {
        "name": "Alex Morgan",
        "username": username,
        "phone": phone,
        "email": email,
        "password": "study-gaps-2026",
        "confirmPassword": "study-gaps-2026",
    }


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

    second = profile(username="second_student", email="second@example.edu")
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
    second = profile(username="second_student", email="second@example.edu", phone="+91 90000 11111")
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


def test_delete_account_removes_owned_data_and_session(auth_client, monkeypatch, tmp_path):
    assert auth_client.delete("/api/auth/me").status_code == 401

    app_module = sys.modules["app"]
    cleared_rag_users = []
    monkeypatch.setattr(
        app_module.rag_engine,
        "clear_user_data",
        lambda user_id: cleared_rag_users.append(user_id),
    )

    first = profile()
    assert auth_client.post("/api/auth/register", json=first).status_code == 201
    other = profile(username="other_student", email="other@example.edu", phone="+91 90000 22222")
    assert auth_client.post("/api/auth/register", json=other).status_code == 201
    assert auth_client.post("/api/auth/login", json={
        "username": first["username"],
        "password": first["password"],
    }).status_code == 200

    upload_folder = tmp_path / "uploads"
    upload_folder.mkdir()
    app_module.app.config["UPLOAD_FOLDER"] = str(upload_folder)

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

        user = User.query.filter_by(username=first["username"]).one()
        other_user = User.query.filter_by(username=other["username"]).one()
        user_id = user.id

        material = Material(
            user_id=user_id,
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

        analysis = MaterialAnalysis(material_id=material.id, file_size=18, chunks_created=2)
        other_analysis = MaterialAnalysis(material_id=other_material.id, file_size=21, chunks_created=1)
        topic = TopicMap(user_id=user_id, topic_name="Signals", source_material_id=material.id)
        attempt = QuizAttempt(user_id=user_id, total_questions=1)
        db.session.add_all([analysis, other_analysis, topic, attempt])
        db.session.flush()

        question = QuizQuestion(
            attempt_id=attempt.id,
            topic="Signals",
            question_text="What is a signal?",
            options_json="[]",
            correct_answer="A",
        )
        score = TopicScore(user_id=user_id, topic="Signals", attempt_id=attempt.id)
        plan = RevisionPlan(user_id=user_id, plan_json="{}")
        db.session.add_all([question, score, plan])
        db.session.commit()
        other_material_id = other_material.id

    upload_path = upload_folder / f"{user_id}_notes.txt"
    upload_path.write_text("private upload", encoding="utf-8")

    response = auth_client.delete("/api/auth/me")
    assert response.status_code == 200
    assert response.get_json()["message"] == "Account deleted"
    assert auth_client.get("/api/auth/me").status_code == 401
    assert cleared_rag_users == [user_id]
    assert not upload_path.exists()

    with auth_client.application.app_context():
        from server.models import db, User, Material, MaterialAnalysis, TopicMap, QuizAttempt, QuizQuestion, TopicScore, RevisionPlan

        assert db.session.get(User, user_id) is None
        assert db.session.get(Material, other_material_id) is not None
        assert Material.query.filter_by(user_id=user_id).count() == 0
        assert MaterialAnalysis.query.count() == 1
        assert TopicMap.query.filter_by(user_id=user_id).count() == 0
        assert QuizAttempt.query.filter_by(user_id=user_id).count() == 0
        assert QuizQuestion.query.count() == 0
        assert TopicScore.query.filter_by(user_id=user_id).count() == 0
        assert RevisionPlan.query.filter_by(user_id=user_id).count() == 0


def test_postgres_migration_uses_boolean_default(monkeypatch, tmp_path):
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'migration.db'}")
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "")
    sys.modules.pop("app", None)
    try:
        module = importlib.import_module("app")
        statements = dict(module.user_column_statements("postgresql"))
        assert statements["email_verified"].endswith("BOOLEAN NOT NULL DEFAULT FALSE")
    finally:
        sys.modules.pop("app", None)
