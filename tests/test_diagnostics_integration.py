"""End-to-end diagnostic behavior across quiz, gap report, progress and plans."""

import importlib
import json
import sys
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest


@pytest.fixture
def env(monkeypatch, tmp_path):
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'diagnostics.db'}")
    monkeypatch.setenv("ALLOW_DEV_OTP", "true")
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "")
    sys.modules.pop("app", None)
    module = importlib.import_module("app")
    yield module
    sys.modules.pop("app", None)


@pytest.fixture
def client(env):
    return env.app.test_client()


def register_and_login(client, username="diagnostic_student"):
    resp = client.post("/api/auth/register", json={
        "name": "Diagnostic Student",
        "username": username,
        "phone": "+919876500012",
        "email": f"{username}@example.edu",
        "password": "study-gaps-2026",
        "confirmPassword": "study-gaps-2026",
        "role": "student",
        "rollNumber": "ECE-DIAG-01",
    })
    assert resp.status_code in {200, 201}, resp.get_json()
    login = client.post("/api/auth/login", json={
        "username": username,
        "password": "study-gaps-2026",
    })
    assert login.status_code == 200
    return login.get_json()["user"]


def seed_topics(env, user_id, topics=("Signals", "Control Systems", "Thermodynamics")):
    with env.app.app_context():
        from server.models import db, TopicMap
        for index, name in enumerate(topics):
            db.session.add(TopicMap(
                user_id=user_id,
                topic_name=name,
                parent_topic=None,
                exam_frequency=8 if index == 0 else 2,
            ))
        db.session.commit()


def make_attempt(env, user_id, specs, write_scores=True):
    """Create a completed attempt from (topic, is_correct, answer, text) tuples."""
    with env.app.app_context():
        from server.models import db, QuizAttempt, QuizQuestion
        attempt = QuizAttempt(
            user_id=user_id,
            total_questions=len(specs),
            score_percent=0,
            correct_answers=0,
            completed_at=datetime.now(timezone.utc),
        )
        db.session.add(attempt)
        db.session.flush()
        from server.models import TopicScore
        totals = {}
        for topic, is_correct, answer, text in specs:
            db.session.add(QuizQuestion(
                attempt_id=attempt.id,
                topic=topic,
                question_text=text,
                options={"A": "Option A", "B": "Option B", "C": "Option C", "D": "Option D"},
                correct_answer="A",
                explanation="Source-backed explanation.",
                citation="notes.txt, Page 1, Section: Chapter 1",
                source_chunk="Source text about the topic.",
                student_answer=answer,
                is_correct=is_correct,
            ))
            stats = totals.setdefault(topic, {"total": 0, "correct": 0})
            stats["total"] += 1
            stats["correct"] += 1 if is_correct else 0
        for topic, stats in totals.items():
            if not write_scores:
                continue
            db.session.add(TopicScore(
                user_id=user_id,
                topic=topic,
                attempt_id=attempt.id,
                total_questions=stats["total"],
                correct=stats["correct"],
                answered=stats["total"],
                unanswered=0,
                score_percent=round(stats["correct"] / stats["total"] * 100, 1),
                status="strong" if stats["correct"] == stats["total"] else "weak",
                confidence="low",
                evidence_state="insufficient_evidence",
            ))
        db.session.commit()
        return attempt.id, [q.id for q in attempt.questions]


def stub_planning_ai(monkeypatch, module, fail=True):
    def fake_client():
        if fail:
            raise RuntimeError("AI unavailable")
        return SimpleNamespace(models=SimpleNamespace(generate_content=lambda **kw: None))

    monkeypatch.setattr(module.gap_analyzer, "_get_genai_client", fake_client)


def test_submit_tracks_unanswered_and_gap_report_explains_uncertainty(env, client, monkeypatch):
    user = register_and_login(client)
    seed_topics(env, user["id"])
    stub_planning_ai(monkeypatch, env)
    monkeypatch.setattr(
        env.quiz_engine, "evaluate_answer_detailed",
        lambda question_text, options, correct_answer, student_answer, source_chunk, citation,
               stored_explanation="": {
            "is_correct": student_answer == correct_answer,
            "correct_answer": correct_answer,
            "student_answer": student_answer,
            "explanation": "Source-backed explanation.",
            "citation": citation,
        },
    )

    attempt_id, question_ids = make_attempt(env, user["id"], [
        ("Signals", None, None, "Skipped question 1"),
        ("Signals", None, None, "Skipped question 2"),
        ("Signals", None, None, "Skipped question 3"),
        ("Control Systems", True, "A", "Answered correctly"),
    ], write_scores=False)
    # make_attempt marks completed; reset so submit endpoint processes it.
    with env.app.app_context():
        from server.models import db, QuizAttempt, QuizQuestion
        attempt = db.session.get(QuizAttempt, attempt_id)
        attempt.completed_at = None
        for q in attempt.questions:
            q.student_answer = None
            q.is_correct = None
        db.session.commit()

    response = client.post(f"/api/quiz/{attempt_id}/submit", json={
        "answers": {str(question_ids[3]): "A"},
    })
    assert response.status_code == 200
    body = response.get_json()
    assert body["unanswered_count"] == 3
    assert body["correct"] == 1
    assert len(body["results"]) == 1

    report_resp = client.get("/api/gap-report")
    assert report_resp.status_code == 200
    by_topic = {item["topic"]: item for item in report_resp.get_json()["gap_report"]}

    skipped = by_topic["Signals"]
    assert skipped["status"] == "unassessed"
    assert skipped["questions_attempted"] == 3
    assert skipped["unanswered"] == 3
    assert skipped["answered"] == 0
    assert skipped["evidence_state"] == "unassessed"
    assert skipped["confidence"] == "low"

    answered = by_topic["Control Systems"]
    assert answered["status"] == "strong"
    assert answered["questions_attempted"] == 1
    assert answered["confidence"] == "low"
    assert answered["evidence_state"] == "insufficient_evidence"
    assert answered["confidentMastery"] is False

    with env.app.app_context():
        from server.models import TopicScore
        rows = TopicScore.query.filter_by(attempt_id=attempt_id).all()
        assert len(rows) == 2
        assert all(row.answered is not None and row.confidence and row.evidence_state for row in rows)


def test_multiple_attempts_guard_mastery_refresh_plan_and_keep_progress_history(
    env, client, monkeypatch
):
    user = register_and_login(client)
    seed_topics(env, user["id"], ("Signals", "Control Systems"))
    stub_planning_ai(monkeypatch, env)

    # Established weakness: three earlier weak assessments.
    for day in (45, 25, 10):
        make_attempt(env, user["id"], [
            ("Signals", False, "B", f"Weak question {day}"),
            ("Signals", False, "B", f"Weak question 2 {day}"),
            ("Signals", False, "B", f"Weak question 3 {day}"),
        ])

    # Create a saved revision plan before the next quiz.
    plan_resp = client.post("/api/revision-plan", json={"available_days": 3, "hours_per_day": 1})
    assert plan_resp.status_code == 200
    plan = plan_resp.get_json()["plan"]
    assert plan["source"] == "deterministic"
    assert len(plan["days"]) == 3
    assert all(sum(s["duration"] for s in day["sessions"]) == 60 for day in plan["days"])
    assert any(s["type"] == "reassessment" for day in plan["days"] for s in day["sessions"])

    # One unusually good attempt must not erase the established weakness.
    last_id, last_questions = make_attempt(env, user["id"], [
        ("Signals", True, "A", "Lucky correct 1"),
        ("Signals", True, "A", "Lucky correct 2"),
        ("Signals", True, "A", "Lucky correct 3"),
    ], write_scores=False)
    with env.app.app_context():
        from server.models import db, QuizAttempt, QuizQuestion
        attempt = db.session.get(QuizAttempt, last_id)
        attempt.completed_at = None
        for question in attempt.questions:
            question.student_answer = None
            question.is_correct = None
        db.session.commit()

    submit = client.post(f"/api/quiz/{last_id}/submit", json={
        "answers": {str(qid): "A" for qid in last_questions},
    })
    assert submit.status_code == 200

    report = client.get("/api/gap-report").get_json()["gap_report"]
    signals = next(item for item in report if item["topic"] == "Signals")
    assert signals["weaknessGuardApplied"] is True
    assert signals["status"] in {"weak", "medium"}
    assert signals["confidentMastery"] is False
    assert signals["historicalScorePercent"] is not None
    assert signals["historicalScorePercent"] < 40

    # Saved plan is refreshed automatically from the new quiz result.
    with env.app.app_context():
        from server.models import RevisionPlan
        saved = RevisionPlan.query.order_by(RevisionPlan.id.desc()).first().plan
    assert saved["updated_after_attempt_id"] == last_id
    assert saved["validation"]["valid"] is True
    assert all(sum(s["duration"] for s in day["sessions"]) == 60 for day in saved["days"])

    progress = client.get("/api/progress").get_json()["progress"]
    assert len(progress["topic_progress"]["Signals"]) == 4
    assert progress["attempts"]
    assert "Signals" not in progress["masteredTopics"]


def test_generate_quiz_passes_previous_questions_for_deduplication(env, client, monkeypatch):
    user = register_and_login(client)
    seed_topics(env, user["id"], ("Signals",))
    seen = []

    def fake_generate(user_id, topics, num_questions=10, previous_questions=None):
        seen.append(previous_questions)
        return [{
            "topic": topics[0],
            "question_text": "Fresh source-backed question?",
            "options": {"A": "One", "B": "Two", "C": "Three", "D": "Four"},
            "correct_answer": "A",
            "explanation": "From the cited source.",
            "citation": "notes.txt, Page 1, Section: Chapter 1",
            "source_chunk": "Source chunk",
        }]

    monkeypatch.setattr(env.quiz_engine, "generate_quiz", fake_generate)
    make_attempt(env, user["id"], [("Signals", True, "A", "Previously asked question")])

    response = client.post("/api/quiz/generate", json={"num_questions": 5})
    assert response.status_code == 200
    assert seen == [["Previously asked question"]]


def test_ensure_topic_score_columns_migrates_legacy_table(env):
    """Legacy topic_scores tables gain diagnostic columns without losing rows."""
    from sqlalchemy import text

    with env.app.app_context():
        from server.models import db
        db.session.execute(text("DROP TABLE topic_scores"))
        db.session.execute(text("""
            CREATE TABLE topic_scores (
                id INTEGER PRIMARY KEY,
                user_id INTEGER NOT NULL,
                topic VARCHAR(255) NOT NULL,
                attempt_id INTEGER NOT NULL,
                total_questions INTEGER,
                correct INTEGER,
                score_percent FLOAT,
                status VARCHAR(20),
                recorded_at DATETIME
            )
        """))
        db.session.execute(text("""
            INSERT INTO topic_scores (id, user_id, topic, attempt_id, total_questions, correct, score_percent, status)
            VALUES (1, 1, 'Legacy Topic', 1, 4, 2, 50.0, 'medium')
        """))
        db.session.commit()

        env.ensure_topic_score_columns()
        from server.models import TopicScore
        row = db.session.get(TopicScore, 1)
        assert row.topic == "Legacy Topic"
        assert row.answered == 4
        assert row.unanswered == 0
        assert row.confidence is None
        assert row.evidence_state is None

        # Idempotent on repeated startup.
        env.ensure_topic_score_columns()


def test_repeated_quiz_submission_is_idempotent_without_api_key(env, client, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    user = register_and_login(client)
    seed_topics(env, user["id"], ("Signals",))
    stub_planning_ai(monkeypatch, env)

    # Create a saved plan so submit_quiz also exercises automatic plan refresh without API key.
    make_attempt(env, user["id"], [("Signals", False, "B", "Prior weak question")])
    plan_resp = client.post("/api/revision-plan", json={"available_days": 2, "hours_per_day": 1})
    assert plan_resp.status_code == 200

    attempt_id, question_ids = make_attempt(env, user["id"], [
        ("Signals", True, "A", "Fresh question 1"),
        ("Signals", False, "B", "Fresh question 2"),
    ], write_scores=False)
    with env.app.app_context():
        from server.models import db, QuizAttempt
        attempt = db.session.get(QuizAttempt, attempt_id)
        attempt.completed_at = None
        for q in attempt.questions:
            q.student_answer = None
            q.is_correct = None
            q.source_chunk = "Source text about the topic and Signals."
            q.explanation = "Source text about the topic and Signals."
        db.session.commit()

    first = client.post(f"/api/quiz/{attempt_id}/submit", json={
        "answers": {str(question_ids[0]): "A", str(question_ids[1]): "B"},
    })
    assert first.status_code == 200
    first_body = first.get_json()
    assert first_body.get("already_submitted") is None
    assert first_body["correct"] == 1

    # Repeated submission with altered answers must not overwrite or duplicate scores.
    second = client.post(f"/api/quiz/{attempt_id}/submit", json={
        "answers": {str(question_ids[0]): "D", str(question_ids[1]): "A"},
    })
    assert second.status_code == 200
    second_body = second.get_json()
    assert second_body["already_submitted"] is True
    assert second_body["correct"] == 1
    assert len(second_body["results"]) == 2

    with env.app.app_context():
        from server.models import TopicScore
        rows = TopicScore.query.filter_by(user_id=user["id"], attempt_id=attempt_id).all()
        assert len(rows) == 1
