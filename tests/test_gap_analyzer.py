"""Unit tests for evidence-aware gap classification and revision planning."""

import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from server.services import gap_analyzer as ga


def _q(topic, is_correct, text="Question text"):
    return {"topic": topic, "is_correct": is_correct, "question_text": text}


def _history(topic, scores, answered=4, days_ago=None, attempt_id=1):
    rows = []
    for index, score in enumerate(scores):
        when = None
        if days_ago is not None:
            when = (datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days_ago[index])).isoformat()
        rows.append({
            "topic": topic,
            "attempt_id": attempt_id + index,
            "total_questions": answered,
            "answered": answered,
            "correct": round(answered * score / 100),
            "score_percent": score,
            "status": ga._status_for_score(score),
            "recorded_at": when,
        })
    return rows


def test_single_correct_answer_is_not_confidently_mastered():
    report = ga.analyze_gaps([_q("Algebra", True)])

    assert len(report) == 1
    item = report[0]
    assert item["status"] == "strong"
    assert item["questions_attempted"] == 1
    assert item["answered"] == 1
    assert item["confidence"] == "low"
    assert item["evidence_state"] == "insufficient_evidence"
    assert item["confident_mastery"] is False
    assert "limited" in item["reason"].lower()


def test_two_sparse_correct_attempts_are_not_high_confidence():
    history = _history("Algebra", [100], answered=1, days_ago=[1])
    report = ga.analyze_gaps([_q("Algebra", True)], topic_history=history)

    item = report[0]
    assert item["status"] == "strong"
    assert item["questions_attempted"] == 1
    assert item["assessment_attempts"] == 2
    assert item["confidence"] in {"low", "medium"}
    assert item["confident_mastery"] is False


def test_two_consistent_attempts_produce_confident_mastery():
    history = _history("Algebra", [100], answered=2, days_ago=[1])
    report = ga.analyze_gaps([_q("Algebra", True), _q("Algebra", True)], topic_history=history)

    item = report[0]
    assert item["status"] == "strong"
    assert item["assessment_attempts"] == 2
    assert item["questions_attempted"] == 2
    assert item["confidence"] == "high"
    assert item["confident_mastery"] is True


def test_repeated_consistent_evidence_produces_confident_mastery():
    history = _history("Algebra", [90], answered=4, days_ago=[2])
    report = ga.analyze_gaps(
        [_q("Algebra", True)] * 4,
        topic_history=history,
    )

    item = report[0]
    assert item["status"] == "strong"
    assert item["confidence"] == "high"
    assert item["evidence_state"] == "established"
    assert item["confident_mastery"] is True


def test_unanswered_questions_are_explicit_and_not_counted_as_correct():
    questions = [
        _q("Signals", True, "Q1"),
        _q("Signals", None, "Q2"),
        _q("Signals", None, "Q3"),
    ]
    report = ga.analyze_gaps(questions)

    item = report[0]
    assert item["questions_attempted"] == 3
    assert item["total_questions"] == 3
    assert item["answered"] == 1
    assert item["unanswered"] == 2
    assert item["correct"] == 1
    assert item["wrong"] == 0
    assert item["score_percent"] == 33.3
    assert item["answered_score_percent"] == 100.0
    assert item["confidence"] == "low"
    assert item["evidence_state"] == "insufficient_evidence"


def test_unassessed_insufficient_and_weak_topics_are_distinguished():
    questions = [
        _q("Unassessed", None),
        _q("Unassessed", None),
        _q("Insufficient", False, "First missed concept"),
        _q("GenuinelyWeak", False, "Missed A"),
        _q("GenuinelyWeak", False, "Missed B"),
        _q("GenuinelyWeak", False, "Missed C"),
        _q("GenuinelyWeak", False, "Missed D"),
    ]
    report = {item["topic"]: item for item in ga.analyze_gaps(questions)}

    assert report["Unassessed"]["status"] == "unassessed"
    assert report["Unassessed"]["evidence_state"] == "unassessed"
    assert report["Unassessed"]["unanswered"] == 2
    assert report["Unassessed"]["priority_score"] < report["GenuinelyWeak"]["priority_score"]

    assert report["Insufficient"]["status"] == "weak"
    assert report["Insufficient"]["confidence"] == "low"
    assert report["Insufficient"]["evidence_state"] == "insufficient_evidence"

    assert report["GenuinelyWeak"]["status"] == "weak"
    assert report["GenuinelyWeak"]["confidence"] == "medium"
    assert report["GenuinelyWeak"]["evidence_state"] == "insufficient_evidence"


def test_known_topics_without_questions_are_unassessed():
    report = {
        item["topic"]: item
        for item in ga.analyze_gaps(
            [_q("Signals", True)],
            topic_exam_frequency={"Signals": 2, "Thermodynamics": 8},
            known_topics=["Signals", "Thermodynamics"],
        )
    }

    assert report["Thermodynamics"]["status"] == "unassessed"
    assert report["Thermodynamics"]["questions_attempted"] == 0
    assert report["Thermodynamics"]["exam_frequency"] == 8
    assert "not been assessed" in report["Thermodynamics"]["reason"].lower()


def test_recent_performance_is_prioritized_but_history_retained():
    # Three older weak attempts, one recent strong attempt.
    history = _history("Signals", [20, 25, 30], answered=4, days_ago=[40, 30, 20], attempt_id=1)
    report = ga.analyze_gaps([_q("Signals", True)] * 4, topic_history=history)

    item = report[0]
    assert 20.0 <= item["historical_score_percent"] <= 30.0
    assert item["current_score_percent"] == 100.0
    assert item["score_percent"] > 50  # recent performance moves mastery up
    assert item["score_percent"] < 100  # history is still retained
    assert item["confidence"] != "high"  # sudden swing is not confident mastery

    # A more recent weak attempt weighs more than an equally old strong attempt.
    mixed = _history("Systems", [100, 20], answered=4, days_ago=[60, 1])
    score = ga.analyze_gaps([], topic_history=mixed)[0]["score_percent"]
    assert score < 50


def test_single_good_attempt_does_not_erase_established_weakness():
    history = _history("Control Systems", [15, 20, 25], answered=5, days_ago=[30, 14, 3])
    report = ga.analyze_gaps([_q("Control Systems", True)] * 3, topic_history=history)

    item = report[0]
    assert item["weakness_guard_applied"] is True
    assert item["score_percent"] <= ga.SINGLE_ATTEMPT_JUMP_CAP
    assert item["status"] != "strong"
    assert item["confident_mastery"] is False
    assert item["confidence"] != "high"
    assert "reassess" in item["reason"].lower()


def test_history_is_used_when_topic_absent_from_latest_attempt():
    history = _history("Thermodynamics", [30, 40], answered=4, days_ago=[10, 1])
    report = ga.analyze_gaps([_q("Signals", True)], topic_history=history)

    by_topic = {item["topic"]: item for item in report}
    thermo = by_topic["Thermodynamics"]
    assert thermo["assessed_in_latest_attempt"] is False
    assert thermo["questions_attempted"] == 0
    assert thermo["status"] == "weak"
    assert thermo["historical_questions"] == 8
    assert "latest quiz" in thermo["reason"].lower()


def test_priority_considers_weakness_exam_frequency_and_confidence():
    report = {
        item["topic"]: item
        for item in ga.analyze_gaps(
            [_q("LowFreq", False), _q("HighFreq", False)] * 2,
            topic_exam_frequency={"LowFreq": 0, "HighFreq": 6},
        )
    }
    assert report["HighFreq"]["priority_score"] > report["LowFreq"]["priority_score"]

    ranked = ga.analyze_gaps(
        [
            _q("Strong", True), _q("Strong", True), _q("Strong", True), _q("Strong", True),
            _q("Weak", False), _q("Weak", False), _q("Weak", False), _q("Weak", False),
        ],
        topic_exam_frequency={"Strong": 5, "Weak": 1},
    )
    assert ranked[0]["topic"] == "Weak"


def test_deterministic_plan_respects_exact_daily_limit_and_includes_reassessment():
    report = ga.analyze_gaps(
        [_q("Weak", False)] * 3 + [_q("Strong", True)] * 2,
        topic_exam_frequency={"Weak": 8, "Strong": 1},
    )

    plan = ga.build_deterministic_plan(report, days=4, hours_per_day=1.5)
    same = ga.build_deterministic_plan(report, days=4, hours_per_day=1.5)
    assert {k: v for k, v in plan.items() if k != "generated_at"} == {
        k: v for k, v in same.items() if k != "generated_at"
    }

    assert plan["available_days"] == 4
    assert plan["hours_per_day"] == 1.5
    assert plan["total_hours"] == 6.0
    assert len(plan["days"]) == 4
    assert len(plan["daily_plan"]) == 4
    types = set()
    for day in plan["days"]:
        assert sum(session["duration"] for session in day["sessions"]) == 90
        assert day["focus"]
        for session in day["sessions"]:
            assert session["priority"] in {"High", "Medium", "Low"}
            assert session["activity"]
            types.add(session["type"])
        # Legacy alias stays in sync with the new shape.
        assert sum(s["duration_minutes"] for s in plan["daily_plan"][day["day"] - 1]["sessions"]) == 90
    assert types == {"revision", "reassessment"}
    assert plan["days"][0]["sessions"][0]["topic"] == "Weak"
    assert plan["validation"]["valid"] is True


def test_validate_plan_schedule_rejects_invalid_schedules():
    report = ga.analyze_gaps([_q("A", False), _q("B", True)])
    topics = {item["topic"] for item in report}
    valid = ga.build_deterministic_plan(report, days=2, hours_per_day=1.0)
    assert ga.validate_plan_schedule(valid, 2, 1.0, allowed_topics=topics) == (True, [])

    over = json.loads(json.dumps(valid))
    over["days"][0]["sessions"][0]["duration"] += 15
    assert not ga.validate_plan_schedule(over, 2, 1.0, allowed_topics=topics)[0]

    under = json.loads(json.dumps(valid))
    under["days"][0]["sessions"][0]["duration"] -= 20
    assert not ga.validate_plan_schedule(under, 2, 1.0, allowed_topics=topics)[0]

    unknown = json.loads(json.dumps(valid))
    unknown["days"][0]["sessions"][0]["topic"] = "Invented Topic"
    assert not ga.validate_plan_schedule(unknown, 2, 1.0, allowed_topics=topics)[0]

    wrong_days = json.loads(json.dumps(valid))
    wrong_days["days"].pop()
    assert not ga.validate_plan_schedule(wrong_days, 2, 1.0, allowed_topics=topics)[0]

    no_reassessment = json.loads(json.dumps(valid))
    for day in no_reassessment["days"]:
        for session in day["sessions"]:
            session["type"] = "revision"
            session["activity"] = "Read notes"
    assert not ga.validate_plan_schedule(no_reassessment, 2, 1.0, allowed_topics=topics)[0]


def test_generate_revision_plan_falls_back_when_ai_fails(monkeypatch):
    def fail(*, model, contents):
        raise RuntimeError("API unavailable")

    monkeypatch.setattr(ga, "_get_genai_client", lambda: SimpleNamespace(
        models=SimpleNamespace(generate_content=fail)
    ))
    report = ga.analyze_gaps([_q("Weak", False)] * 2)

    plan = ga.generate_revision_plan(report, 3, 1.0)

    assert plan["source"] == "deterministic"
    assert plan["validation"]["valid"] is True
    assert "API unavailable" in plan["validation"]["reason"]
    assert all(sum(s["duration"] for s in d["sessions"]) == 60 for d in plan["days"])


def test_generate_revision_plan_falls_back_when_ai_plan_is_invalid(monkeypatch):
    invalid_ai = {
        "summary": "Bad plan",
        "days": [{"day": 1, "sessions": [
            {"topic": "Weak", "duration": 999, "activity": "Study", "priority": "High", "type": "revision"}
        ]}],
        "tips": [],
    }
    monkeypatch.setattr(ga, "_get_genai_client", lambda: SimpleNamespace(
        models=SimpleNamespace(generate_content=lambda **kwargs: SimpleNamespace(text=json.dumps(invalid_ai)))
    ))
    report = ga.analyze_gaps([_q("Weak", False)] * 2)

    plan = ga.generate_revision_plan(report, 2, 1.0)

    assert plan["source"] == "deterministic"
    assert "failed validation" in plan["validation"]["reason"]
    assert all(sum(s["duration"] for s in d["sessions"]) == 60 for d in plan["days"])


def test_generate_revision_plan_accepts_valid_ai_plan(monkeypatch):
    session = {"topic": "Weak", "duration": 30, "activity": "Deep revision", "priority": "High", "type": "revision"}
    reassess = {"topic": "Weak", "duration": 30, "activity": "Reassess with practice questions", "priority": "High", "type": "reassessment"}
    valid_ai = {
        "summary": "Focused plan",
        "days": [
            {"day": 1, "sessions": [session, reassess]},
            {"day": 2, "sessions": [session, reassess]},
        ],
        "tips": ["Rest well"],
    }
    monkeypatch.setattr(ga, "_get_genai_client", lambda: SimpleNamespace(
        models=SimpleNamespace(generate_content=lambda **kwargs: SimpleNamespace(text=json.dumps(valid_ai)))
    ))
    report = ga.analyze_gaps([_q("Weak", False)] * 2)

    plan = ga.generate_revision_plan(report, 2, 1.0)

    assert plan["source"] == "gemini"
    assert plan["validation"]["valid"] is True
    assert plan["daily_plan"][0]["sessions"][0]["duration_minutes"] == 30


def test_get_progress_data_keeps_history_and_uses_current_diagnosis():
    scores = [
        {"topic": "A", "score_percent": 20, "status": "weak", "recorded_at": "2026-01-01T00:00:00Z", "attempt_id": 1},
        {"topic": "A", "score_percent": 80, "status": "strong", "recorded_at": "2026-01-05T00:00:00Z", "attempt_id": 2},
        {"topic": "B", "score_percent": 40, "status": "medium", "recorded_at": "2026-01-01T00:00:00Z", "attempt_id": 1},
    ]
    current = ga.analyze_gaps([_q("A", True), _q("B", False)])

    progress = ga.get_progress_data(scores, current_gap_report=current)

    assert len(progress["topic_progress"]["A"]) == 2
    assert progress["topic_progress"]["A"][0]["score_percent"] == 20
    assert progress["overall"]["total_topics"] == 2
    assert progress["overall"]["knowledgeScore"] > 0
    assert progress["overall"]["current_unassessed"] == 0
