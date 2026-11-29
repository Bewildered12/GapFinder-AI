"""Two-step registration and Google sign-in API behavior."""

import importlib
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
