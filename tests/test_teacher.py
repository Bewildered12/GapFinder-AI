"""Teacher classes, join codes, and aggregated class gap reports."""

import importlib
import os
import sys
from datetime import datetime, timedelta

import pytest


@pytest.fixture
def env(monkeypatch, tmp_path):
    """Load the Flask app against an isolated database for each test."""
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'teacher.db'}")
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "")
    sys.modules.pop("app", None)
    module = importlib.import_module("app")
    yield module
    sys.modules.pop("app", None)


def register(client, username, role="student"):
    return client.post("/api/auth/register", json={
        "name": username.replace("_", " ").title(),
        "username": username,
        "phone": f"+9100000{abs(hash(username)) % 100000:05d}",
        "email": f"{username}@example.edu",
        "password": "study-gaps-2026",
        "confirmPassword": "study-gaps-2026",
        "role": role,
        "rollNumber": f"ROLL-{username}"[:40] if role == "student" else "",
        "teacherIdNumber": f"FAC-{username}"[:40] if role == "teacher" else "",
    })


def sign_in_as(client, username):
    client.post("/api/auth/logout")
    return client.post("/api/auth/login", json={
        "username": username,
        "password": "study-gaps-2026",
    })


def create_class(client, name="ECE Semester VI"):
    response = client.post("/api/classes", json={"name": name})
    assert response.status_code == 201
    return response.get_json()["classroom"]


def seed_scores(env, scores_by_user, exam_frequency=0):
    """Add topic scores directly; later timestamps represent newer attempts."""
    with env.app.app_context():
        from server.models import db, User, TopicMap, TopicScore, QuizAttempt

        for username, entries in scores_by_user.items():
            user = User.query.filter_by(username=username).one()
            attempt = QuizAttempt(user_id=user.id, total_questions=10)
            db.session.add(attempt)
            db.session.flush()
            for topic, percent, when in entries:
                db.session.add(TopicScore(
                    user_id=user.id,
                    topic=topic,
                    attempt_id=attempt.id,
                    score_percent=percent,
                    recorded_at=when,
                ))
                db.session.add(TopicMap(
                    user_id=user.id,
                    topic_name=topic,
                    parent_topic=None,
                    exam_frequency=exam_frequency,
                ))
        db.session.commit()


def test_registration_persists_role(env):
    teacher = env.app.test_client()
    student = env.app.test_client()

    assert register(teacher, "teacher_one", "teacher").get_json()["user"]["role"] == "teacher"
    assert register(student, "student_one").get_json()["user"]["role"] == "student"
    assert teacher.post("/api/classes", json={"name": "Valid class"}).status_code == 201
    assert student.post("/api/classes", json={"name": "Valid class"}).status_code == 403
    assert register(env.app.test_client(), "bad_role", "admin").status_code == 400


def test_class_codes_control_student_joins(env):
    teacher = env.app.test_client()
    student = env.app.test_client()
    register(teacher, "teacher_one", "teacher")
    register(student, "student_one")

    classroom = create_class(teacher)
    assert len(classroom["code"]) == 6
    assert classroom["studentCount"] == 0

    listing = teacher.get("/api/classes").get_json()["classes"]
    assert listing[0]["studentCount"] == 0

    assert student.post("/api/classes/join", json={"code": "ZZZZZZ"}).status_code == 404
    joined = student.post("/api/classes/join", json={"code": classroom["code"].lower()})
    assert joined.status_code == 200

    listing = teacher.get("/api/classes").get_json()["classes"]
    assert listing[0]["studentCount"] == 1

    # Joining twice does not create a duplicate membership.
    assert student.post("/api/classes/join", json={"code": classroom["code"]}).status_code == 200
    assert teacher.get("/api/classes").get_json()["classes"][0]["studentCount"] == 1

    # Teachers cannot join classes as students.
    assert teacher.post("/api/classes/join", json={"code": classroom["code"]}).status_code == 403


def test_class_report_aggregates_latest_scores_and_is_owner_only(env):
    teacher = env.app.test_client()
    other_teacher = env.app.test_client()
    student = env.app.test_client()
    outsider = env.app.test_client()

    register(teacher, "teacher_one", "teacher")
    register(other_teacher, "teacher_two", "teacher")
    register(student, "student_one")
    register(outsider, "student_two")

    classroom = create_class(teacher)
    assert student.post("/api/classes/join", json={"code": classroom["code"]}).status_code == 200

    old = datetime(2026, 1, 1)
    recent = datetime(2026, 2, 1)
    seed_scores(env, {
        "student_one": [
            ("Network Theorems", 30, old),
            ("Network Theorems", 38, recent),
            ("Signals", 80, recent),
        ],
        "student_two": [
            ("Network Theorems", 100, recent),
            ("Signals", 100, recent),
        ],
    }, exam_frequency=6)

    response = teacher.get(f"/api/classes/{classroom['id']}/gap-report")
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["summary"] == {
        "students": 1,
        "studentsAssessed": 1,
        "topics": 2,
        "weakTopics": 1,
        "averageMastery": 59.0,
    }

    topics = {item["topic"]: item for item in payload["gap_report"]}
    network = topics["Network Theorems"]
    assert network["scorePercent"] == 38  # latest score, not the old 30
    assert network["status"] == "weak"
    assert network["students"] == 1
    assert network["weakCount"] == 1
    assert network["examFrequency"] == 6
    assert "student_one" not in str(payload)
    assert payload["gap_report"][0]["topic"] == "Network Theorems"

    assert student.get(f"/api/classes/{classroom['id']}/gap-report").status_code == 403
    assert other_teacher.get(f"/api/classes/{classroom['id']}/gap-report").status_code == 404


def test_empty_class_reports_no_topics(env):
    teacher = env.app.test_client()
    register(teacher, "teacher_one", "teacher")
    classroom = create_class(teacher)

    payload = teacher.get(f"/api/classes/{classroom['id']}/gap-report").get_json()
    assert payload["summary"]["students"] == 0
    assert payload["summary"]["topics"] == 0
    assert payload["gap_report"] == []


def test_deleting_teacher_removes_classes_and_memberships(env):
    teacher = env.app.test_client()
    student = env.app.test_client()
    register(teacher, "teacher_one", "teacher")
    register(student, "student_one")
    classroom = create_class(teacher)
    student.post("/api/classes/join", json={"code": classroom["code"]})

    assert teacher.delete("/api/auth/me").status_code == 200
    with env.app.app_context():
        from server.models import User, Classroom, ClassMembership, db
        deleted = User.query.filter_by(username="teacher_one").one()
        deleted.deleted_at = env.utc_now() - timedelta(days=8)
        db.session.commit()
        env.purge_expired_accounts()
        assert Classroom.query.count() == 0
        assert ClassMembership.query.count() == 0
