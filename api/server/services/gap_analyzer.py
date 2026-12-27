"""
Gap Analyzer for GapFinder AI.

Analyzes quiz results with evidence-aware classification and historical
performance, then generates validated, time-bounded revision plans.

Classifications remain weak / medium / strong, plus the explicit `unassessed`
state for topics with no answered questions. Every classification carries an
evidence-confidence indicator so uncertain diagnoses are communicated rather
than presented as confident mastery.
"""

import json
import math
import re
from collections import defaultdict
from datetime import datetime, timezone

from server.services.rag_engine import _get_genai_client, GEMINI_MODEL

# Evidence thresholds
MIN_CONFIDENT_ANSWERS = 3       # answered questions needed for high confidence
MIN_CONFIDENT_ATTEMPTS = 2      # separate assessments needed for high confidence
MIN_ESTABLISHED_EVIDENCE = 3    # prior answered questions before weakness is "established"
HISTORY_HALF_LIFE_DAYS = 30.0   # recency weighting for previous assessments
HISTORY_MIN_WEIGHT = 0.1        # keep old evidence useful, never discard it entirely
HISTORY_WEIGHT_SCALE = 0.75     # established history resists a single anomalous attempt
CONSISTENCY_TOLERANCE = 35.0    # max swing between consecutive scores for high confidence
SINGLE_ATTEMPT_JUMP_CAP = 70.0  # a single good attempt cannot confirm mastery of a weak topic

STRONG_THRESHOLD = 75.0
MEDIUM_THRESHOLD = 40.0

STATUS_ORDER = {"weak": 0, "medium": 1, "unassessed": 2, "strong": 3}
STATUS_EMOJI = {
    "weak": "\U0001f534",
    "medium": "\U0001f7e1",
    "strong": "\U0001f7e2",
    "unassessed": "⚪",
}
VALID_PRIORITIES = {"high", "medium", "low"}


def _parse_timestamp(value):
    """Return a UTC-naive datetime when possible, otherwise None."""
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, (int, float)):
        try:
            return datetime.fromtimestamp(value, tz=timezone.utc).replace(tzinfo=None)
        except (OverflowError, OSError, ValueError):
            return None
    elif isinstance(value, str):
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    else:
        return None
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def _to_float(value, default=0.0):
    try:
        if value is None or isinstance(value, bool):
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def _to_int(value, default=0):
    try:
        if value is None or isinstance(value, bool):
            return default
        return int(value)
    except (TypeError, ValueError):
        return default


def _status_for_score(score_pct):
    if score_pct >= STRONG_THRESHOLD:
        return "strong"
    if score_pct >= MEDIUM_THRESHOLD:
        return "medium"
    return "weak"


def _history_for_topic(topic_history, topic):
    """Normalize historical data into a list of attempt dicts for one topic."""
    if not topic_history:
        return []
    if isinstance(topic_history, dict):
        entries = topic_history.get(topic, []) or []
    elif isinstance(topic_history, list):
        entries = [row for row in topic_history if isinstance(row, dict) and row.get("topic") == topic]
    else:
        return []
    if isinstance(entries, dict):
        entries = [entries]
    if not isinstance(entries, list):
        return []
    return [entry for entry in entries if isinstance(entry, dict)]


def _weighted_history_score(entries, exclude_attempt_id=None, reference_time=None):
    """Recency-weighted summary of previous completed assessments.

    Recent attempts carry more weight, while older attempts keep a floor weight
    so a single lucky or unlucky attempt never overwrites established evidence.
    """
    reference_time = reference_time or datetime.now(timezone.utc).replace(tzinfo=None)
    weighted_total = 0.0
    weight_sum = 0.0
    evidence = 0
    valid_attempts = 0
    latest = None
    latest_time = None

    for entry in entries:
        attempt_id = entry.get("attempt_id", entry.get("attemptId"))
        if exclude_attempt_id is not None and attempt_id is not None and attempt_id == exclude_attempt_id:
            continue
        if entry.get("status") == "unassessed":
            continue
        score = entry.get("score_percent", entry.get("scorePercent"))
        if score is None:
            continue
        score = _to_float(score, default=-1.0)
        if score < 0:
            continue

        total = _to_int(entry.get("total_questions", entry.get("totalQuestions")), default=0)
        unanswered = _to_int(entry.get("unanswered"), default=0)
        answered = _to_int(entry.get("answered"), default=max(total - unanswered, 0))
        if answered <= 0 and total > 0:
            continue
        answered = max(answered, 1)  # legacy rows had no explicit answered count
        if total > answered:
            # Unanswered questions never count as correct in historical mastery.
            score = score * (answered / total)

        recorded = _parse_timestamp(entry.get("recorded_at", entry.get("recordedAt")))
        age_days = max((reference_time - recorded).days, 0) if recorded else 0
        recency = max(HISTORY_MIN_WEIGHT, 0.5 ** (age_days / HISTORY_HALF_LIFE_DAYS))
        volume = math.sqrt(min(answered, 10))
        weight = recency * volume

        weighted_total += score * weight
        weight_sum += weight
        evidence += answered
        valid_attempts += 1
        if latest_time is None or (recorded is not None and recorded >= latest_time):
            latest_time = recorded
            latest = entry

    if not weight_sum:
        return None
    return {
        "score": weighted_total / weight_sum,
        "evidence": evidence,
        "attempts": valid_attempts,
        "latest": latest,
    }


def _calculate_priority(score_pct, exam_frequency, *, confidence=None,
                        evidence_state=None, status=None):
    """Priority = weakness + exam frequency + small uncertainty adjustment.

    Higher means more urgent to study. The two positional arguments keep the
    original signature used by teacher class reports.
    """
    if evidence_state == "unassessed" or score_pct is None:
        # Not assessed is not the same as demonstrably weak: exam frequency drives it.
        weakness_score = 30.0
    else:
        weakness_score = (100.0 - _to_float(score_pct)) * 0.7

    frequency_score = min(_to_int(exam_frequency) * 10, 30) * 0.3
    uncertainty_bonus = 0.0
    if status in {"weak", "medium"}:
        if confidence == "low":
            uncertainty_bonus = 5.0
        elif confidence == "medium" or evidence_state == "insufficient_evidence":
            uncertainty_bonus = 2.5
    return round(weakness_score + frequency_score + uncertainty_bonus, 1)


def classify_topic_attempt(topic, stats, history_entries=None, exam_frequency=0,
                           current_attempt_id=None, reference_time=None):
    """Classify one topic using the current attempt and prior assessments.

    `stats` is a dict with `total`, `correct`, `wrong`, `unanswered` and
    optional `wrong_questions`. Returns the full diagnostic item dict.
    """
    total = max(_to_int(stats.get("total")), 0)
    correct = max(_to_int(stats.get("correct")), 0)
    unanswered = max(_to_int(stats.get("unanswered")), 0)
    answered = _to_int(stats.get("answered"), default=max(total - unanswered, 0))
    answered = max(0, min(answered, total))
    unanswered = max(total - answered, 0)
    wrong = max(_to_int(stats.get("wrong"), default=total - answered - correct), 0)
    if correct + wrong > answered:
        wrong = max(answered - correct, 0)
    wrong_questions = stats.get("wrong_questions") or []

    # Mastery counts unanswered questions as not-correct rather than ignoring them,
    # so a single lucky guess alongside skipped questions cannot inflate mastery.
    current_pct = round(correct / total * 100, 1) if total else None
    answered_pct = round(correct / answered * 100, 1) if answered else None
    history = _weighted_history_score(
        history_entries or [],
        exclude_attempt_id=current_attempt_id,
        reference_time=reference_time,
    )
    historical_pct = round(history["score"], 1) if history else None
    historical_evidence = history["evidence"] if history else 0
    total_answered_evidence = answered + historical_evidence
    attempt_count = (1 if answered else 0) + (history["attempts"] if history else 0)
    assessed_in_latest = answered > 0
    guarded = False
    guard_note = ""

    if total_answered_evidence == 0:
        status = "unassessed"
        evidence_state = "unassessed"
        mastery_pct = None
        confidence = "low"
        if total:
            reason = (
                f"No answers were recorded for {total} question(s) on {topic}. "
                "This topic has not been assessed yet."
            )
        else:
            reason = f"{topic} has not been assessed in any completed quiz yet."
    else:
        if answered == 0:
            # Topic wasn't in the latest attempt; fall back to weighted history.
            mastery_pct = historical_pct
        elif history is None:
            mastery_pct = current_pct
        else:
            current_weight = math.sqrt(min(answered, 10))
            history_weight = math.sqrt(min(historical_evidence, 12)) * HISTORY_WEIGHT_SCALE
            blended = (
                current_pct * current_weight + historical_pct * history_weight
            ) / (current_weight + history_weight)
            # One unusually good attempt must not erase a well-established weakness.
            if (historical_evidence >= MIN_ESTABLISHED_EVIDENCE
                    and historical_pct < MEDIUM_THRESHOLD
                    and current_pct >= STRONG_THRESHOLD):
                blended = min(blended, SINGLE_ATTEMPT_JUMP_CAP)
                guarded = True
                guard_note = (
                    f" Your earlier results ({historical_pct}% across {historical_evidence} "
                    "questions) show an established weakness, so one strong attempt is not "
                    "enough to confirm mastery - reassess to verify."
                )
            mastery_pct = round(blended, 1)

        status = _status_for_score(mastery_pct)
        enough_evidence = (
            total_answered_evidence >= MIN_CONFIDENT_ANSWERS
            and attempt_count >= MIN_CONFIDENT_ATTEMPTS
        )
        evidence_state = (
            "established" if enough_evidence and not guarded else "insufficient_evidence"
        )

        consistent = True
        if historical_pct is not None and current_pct is not None:
            consistent = abs(current_pct - historical_pct) <= CONSISTENCY_TOLERANCE
        if enough_evidence and not guarded and consistent:
            confidence = "high"
        elif total_answered_evidence >= 2:
            confidence = "medium"
        else:
            confidence = "low"

        if answered == 0:
            reason = (
                f"{topic} was not in your latest quiz; mastery of {mastery_pct}% is based "
                f"on {historical_evidence} earlier answered question(s) across "
                f"{attempt_count} assessment(s)."
            )
        elif guarded:
            reason = (
                f"You scored {answered_pct}% on answered questions for {topic} in this "
                f"attempt, but weighted mastery is {mastery_pct}% because of your "
                f"established prior weakness.{guard_note}"
            )
        elif evidence_state == "insufficient_evidence":
            reason = (
                f"You answered {correct} of {answered} question(s) correctly on {topic} "
                f"({answered_pct}% of answered"
                + (f", {unanswered} unanswered" if unanswered else "")
                + f"). Evidence is still limited ({total_answered_evidence} "
                f"answered across {attempt_count} assessment(s)) - reassess to confirm."
            )
        elif historical_pct is not None:
            reason = (
                f"Current accuracy on {topic} is {current_pct}%; weighted mastery is "
                f"{mastery_pct}% across {total_answered_evidence} answered question(s) "
                f"and {attempt_count} assessment(s)."
            )
        else:
            wrong_count = max(answered - correct, 0)
            if wrong_count:
                reason = f"You got {wrong_count} of {answered} questions wrong on {topic}."
                if wrong_questions and wrong_questions[0]:
                    reason += f" Struggled with: {str(wrong_questions[0])[:100]}..."
            else:
                reason = f"You answered all {answered} questions correctly on {topic}."

    confident_mastery = (
        status == "strong"
        and confidence == "high"
        and evidence_state == "established"
        and not guarded
    )
    score_value = round(mastery_pct, 1) if mastery_pct is not None else 0.0
    priority = _calculate_priority(
        mastery_pct,
        exam_frequency,
        confidence=confidence,
        evidence_state=evidence_state,
        status=status,
    )

    return {
        "topic": topic,
        "status": status,
        "emoji": STATUS_EMOJI[status],
        "score_percent": score_value,
        "scorePercent": score_value,
        "current_score_percent": current_pct if current_pct is not None else 0.0,
        "currentScorePercent": current_pct if current_pct is not None else 0.0,
        "answered_score_percent": answered_pct,
        "answeredScorePercent": answered_pct,
        "historical_score_percent": historical_pct,
        "historicalScorePercent": historical_pct,
        "questions_attempted": total,
        "total_questions": total,
        "totalQuestions": total,
        "answered": answered,
        "correct": correct,
        "wrong": wrong,
        "unanswered": unanswered,
        "assessment_attempts": attempt_count,
        "assessmentAttempts": attempt_count,
        "historical_questions": historical_evidence,
        "confidence": confidence,
        "evidence_state": evidence_state,
        "evidenceState": evidence_state,
        "confident_mastery": confident_mastery,
        "confidentMastery": confident_mastery,
        "assessed_in_latest_attempt": assessed_in_latest,
        "assessedInLatestAttempt": assessed_in_latest,
        "weakness_guard_applied": guarded,
        "weaknessGuardApplied": guarded,
        "reason": reason,
        "exam_frequency": _to_int(exam_frequency),
        "examFrequency": _to_int(exam_frequency),
        "priority_score": priority,
        "priorityScore": priority,
    }


def analyze_gaps(quiz_questions: list[dict], topic_exam_frequency: dict = None,
                 topic_history=None, known_topics=None,
                 current_attempt_id=None) -> list[dict]:
    """
    Analyze quiz results to categorize topics into weak/medium/strong/unassessed.

    Args:
        quiz_questions: question dicts with 'topic' and nullable 'is_correct'
            (None means the question was left unanswered).
        topic_exam_frequency: dict of topic -> exam frequency count.
        topic_history: previous completed assessments as a dict of
            topic -> [TopicScore-like dict] or a flat list of such dicts.
        known_topics: syllabus topic names to include as unassessed when absent
            from the current quiz.
        current_attempt_id: when subject history includes the current attempt,
            exclude it from prior evidence.

    Returns:
        list of topic analysis dicts, sorted by priority.
    """
    topic_stats = defaultdict(lambda: {
        "total": 0, "correct": 0, "wrong": 0, "unanswered": 0,
        "wrong_questions": [],
    })

    for q in quiz_questions or []:
        if not isinstance(q, dict):
            continue
        topic = q.get("topic") or "Unknown"
        stats = topic_stats[topic]
        stats["total"] += 1
        is_correct = q.get("is_correct")
        if is_correct is True:
            stats["correct"] += 1
        elif is_correct is False:
            stats["wrong"] += 1
            stats["wrong_questions"].append(q.get("question_text", ""))
        else:
            stats["unanswered"] += 1

    if known_topics:
        for topic in known_topics:
            if topic and topic not in topic_stats:
                topic_stats[topic]  # create empty stats for unassessed topic

    # Retain topics assessed in previous quizzes even when absent from this one.
    if isinstance(topic_history, dict):
        for topic in topic_history:
            if topic and topic not in topic_stats:
                topic_stats[topic]
    elif isinstance(topic_history, list):
        for entry in topic_history:
            topic = entry.get("topic") if isinstance(entry, dict) else None
            if topic and topic not in topic_stats:
                topic_stats[topic]

    exam_frequency = topic_exam_frequency or {}
    gap_report = []
    for topic, stats in topic_stats.items():
        history = _history_for_topic(topic_history, topic)
        gap_report.append(
            classify_topic_attempt(
                topic,
                stats,
                history,
                exam_frequency.get(topic, 0),
                current_attempt_id=current_attempt_id,
            )
        )

    gap_report.sort(
        key=lambda item: (item["priority_score"], item["exam_frequency"], item["topic"]),
        reverse=True,
    )
    return gap_report


# ---------------------------------------------------------------------------
# Revision planning
# ---------------------------------------------------------------------------

def _plan_sort_key(item):
    """Weak topics first, then exam frequency, confidence and priority."""
    status = STATUS_ORDER.get(item.get("status"), 2)
    priority = _to_float(item.get("priority_score", item.get("priorityScore")))
    frequency = _to_int(item.get("exam_frequency", item.get("examFrequency")))
    confidence_rank = {"low": 0, "medium": 1, "high": 2}.get(item.get("confidence"), 1)
    return (status, -priority, -frequency, confidence_rank, str(item.get("topic", "")))


def _session_activity(item, session_type):
    topic = item.get("topic", "General review")
    status = item.get("status", "medium")
    if session_type == "reassessment":
        return (
            f"Reassess {topic} with short practice questions, then check your answers "
            "against your uploaded source material."
        )
    if status == "weak":
        return f"Deep revision of {topic} - re-read the source material and redo missed concepts."
    if status == "medium":
        return f"Practice problems and targeted review on {topic}."
    if status == "unassessed":
        return f"Preview {topic} from your notes and complete a baseline self-check."
    return f"Light spaced review of {topic} to maintain mastery."


def _session_priority(item):
    status = item.get("status", "medium")
    if status == "weak":
        return "High"
    if status in {"medium", "unassessed"}:
        return "Medium"
    return "Low"


def _build_session_sequence(ranked):
    """Build a deterministic rotation of revision and reassessment work items."""
    if not ranked:
        return [{"topic": "General review", "status": "medium", "type": "revision"}]

    sequence = []
    for item in ranked:
        sequence.append({"item": item, "type": "revision"})
    for item in reversed(ranked):
        sequence.append({"item": item, "type": "reassessment"})
    return sequence


def build_deterministic_plan(gap_report: list[dict], days: int = 7,
                             hours_per_day: float = 2.0) -> dict:
    """Deterministically allocate revision + reassessment within the exact time limit."""
    days = max(1, _to_int(days, 7))
    hours_per_day = max(0.5, _to_float(hours_per_day, 2.0))
    daily_limit = int(round(hours_per_day * 60))
    ranked = sorted(gap_report or [], key=_plan_sort_key)
    sequence = _build_session_sequence(ranked)

    daily_plan = []
    cursor = 0
    for day_number in range(1, days + 1):
        session_count = min(4, max(1, daily_limit // 10))
        remaining = daily_limit
        sessions = []
        for position in range(session_count):
            slot = sequence[cursor % len(sequence)]
            cursor += 1
            count_left = session_count - position
            if position == session_count - 1:
                minutes = remaining
            else:
                share = remaining // count_left
                minutes = max(10, (share // 5) * 5)
                minutes = min(minutes, remaining - 10 * (count_left - 1))
            remaining -= minutes
            item = slot["item"]
            session_type = slot["type"]
            sessions.append({
                "topic": item.get("topic", "General review"),
                "duration": minutes,
                "duration_minutes": minutes,
                "activity": _session_activity(item, session_type),
                "priority": _session_priority(item),
                "type": session_type,
                "confidence": item.get("confidence", "low"),
            })
        daily_plan.append({
            "day": day_number,
            "date": f"Day {day_number}",
            "date_label": f"Day {day_number}",
            "focus": sessions[0]["topic"],
            "sessions": sessions,
        })

    plan = _finalize_plan(
        {
            "summary": (
                f"Your {days}-day plan allocates exactly {daily_limit} minutes per day. "
                "Weak and high-frequency topics come first, with reassessment sessions "
                "scheduled to verify what you have learned."
            ),
            "days": daily_plan,
            "tips": [
                "Start each session by reviewing what you got wrong last time.",
                "Take short breaks every 25 minutes (Pomodoro technique).",
                "Reassess each topic after revising it rather than only re-reading notes.",
                "Sleep well - memory consolidation happens during sleep.",
            ],
        },
        gap_report,
        days,
        hours_per_day,
        source="deterministic",
        issues=[],
    )
    return plan


def _finalize_plan(plan_body, gap_report, days, hours_per_day, source, issues):
    """Attach metadata and legacy field aliases to a validated plan."""
    days = max(1, _to_int(days, 7))
    hours_per_day = max(0.5, _to_float(hours_per_day, 2.0))
    daily_limit = int(round(hours_per_day * 60))
    canonical_days = plan_body["days"]

    legacy_days = []
    for day in canonical_days:
        legacy_days.append({
            "day": day["day"],
            "date_label": day.get("date_label", day.get("date", f"Day {day['day']}")),
            "sessions": [
                {
                    "topic": session["topic"],
                    "duration_minutes": session.get("duration_minutes", session["duration"]),
                    "activity": session["activity"],
                    "priority": session["priority"],
                    "type": session.get("type", "revision"),
                }
                for session in day["sessions"]
            ],
        })

    return {
        "summary": plan_body.get("summary", ""),
        "available_days": days,
        "availableDays": days,
        "hours_per_day": hours_per_day,
        "hoursPerDay": hours_per_day,
        "total_hours": round(days * hours_per_day, 2),
        "totalHours": round(days * hours_per_day, 2),
        "daily_minutes": daily_limit,
        "dailyMinutes": daily_limit,
        "days": canonical_days,
        "daily_plan": legacy_days,
        "tips": plan_body.get("tips", []),
        "gap_report": gap_report,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": source,
        "validation": {
            "valid": True,
            "daily_limit_minutes": daily_limit,
            "issues": list(issues),
        },
    }


def validate_plan_schedule(plan, available_days, hours_per_day, allowed_topics=None):
    """Validate a generated schedule before it is saved.

    Returns (is_valid, issues). Enforces the exact daily time budget, valid
    session structures, known topics only, and inclusion of reassessment.
    """
    issues = []
    if not isinstance(plan, dict):
        return False, ["Plan must be a JSON object"]

    daily_limit = _to_float(hours_per_day, 0.0) * 60
    days = plan.get("days") or plan.get("daily_plan")
    if not isinstance(days, list):
        return False, ["Plan is missing a daily schedule"]
    if len(days) != available_days:
        issues.append(f"Expected {available_days} days, got {len(days)}")

    allowed = set(allowed_topics) if allowed_topics else None
    has_reassessment = False

    for day in days:
        if not isinstance(day, dict):
            issues.append("Each day must be an object")
            continue
        sessions = day.get("sessions")
        if not isinstance(sessions, list) or not sessions:
            issues.append(f"Day {day.get('day')} has no sessions")
            continue
        day_minutes = 0.0
        for index, session in enumerate(sessions):
            if not isinstance(session, dict):
                issues.append(f"Day {day.get('day')} session {index + 1} is malformed")
                continue
            topic = session.get("topic")
            if not isinstance(topic, str) or not topic.strip():
                issues.append(f"Day {day.get('day')} session {index + 1} has no topic")
            elif allowed is not None and topic not in allowed:
                issues.append(f"Unknown topic in schedule: {topic}")
            minutes = session.get("duration", session.get("duration_minutes"))
            try:
                minutes = float(minutes)
            except (TypeError, ValueError):
                minutes = -1
            if minutes < 5 or minutes > daily_limit:
                issues.append(f"Day {day.get('day')} has an invalid session duration")
            else:
                day_minutes += minutes
            activity = session.get("activity")
            if not isinstance(activity, str) or not activity.strip():
                issues.append(f"Day {day.get('day')} session {index + 1} has no activity")
            priority = str(session.get("priority", "")).strip().lower()
            if priority not in VALID_PRIORITIES:
                issues.append(f"Day {day.get('day')} has an invalid priority")
            session_type = str(session.get("type", "")).strip().lower()
            if session_type == "reassessment" or any(
                word in str(activity or "").lower()
                for word in ("reassess", "retest", "self-test", "practice question")
            ):
                has_reassessment = True
        if abs(day_minutes - daily_limit) > 0.5:
            issues.append(
                f"Day {day.get('day')} totals {day_minutes:g} minutes, "
                f"expected {daily_limit:g}"
            )

    if not has_reassessment:
        issues.append("Schedule must include at least one reassessment session")
    return (len(issues) == 0, issues)


def _clean_json_text(text):
    text = (text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    return text.strip()


def _normalise_ai_plan(parsed, gap_report):
    """Convert an AI plan (new or legacy shape) to the canonical schedule."""
    if not isinstance(parsed, dict):
        return None
    raw_days = parsed.get("days") or parsed.get("daily_plan")
    if not isinstance(raw_days, list):
        return None

    days = []
    for index, raw_day in enumerate(raw_days, 1):
        if not isinstance(raw_day, dict):
            return None
        raw_sessions = raw_day.get("sessions")
        if not isinstance(raw_sessions, list):
            return None
        sessions = []
        for raw_session in raw_sessions:
            if not isinstance(raw_session, dict):
                return None
            minutes = raw_session.get("duration", raw_session.get("duration_minutes"))
            try:
                minutes = int(round(float(minutes)))
            except (TypeError, ValueError):
                minutes = -1
            activity = str(raw_session.get("activity") or "").strip()
            lowered = activity.lower()
            session_type = str(raw_session.get("type") or "").strip().lower()
            if session_type not in {"revision", "reassessment"}:
                session_type = "reassessment" if any(
                    word in lowered
                    for word in ("reassess", "retest", "self-test", "practice question")
                ) else "revision"
            priority = str(raw_session.get("priority") or "Medium").strip().capitalize()
            sessions.append({
                "topic": str(raw_session.get("topic") or "").strip(),
                "duration": minutes,
                "duration_minutes": minutes,
                "activity": activity,
                "priority": priority,
                "type": session_type,
            })
        days.append({
            "day": _to_int(raw_day.get("day"), index),
            "date": str(raw_day.get("date") or raw_day.get("date_label") or f"Day {index}"),
            "date_label": str(raw_day.get("date_label") or f"Day {index}"),
            "focus": str(raw_day.get("focus") or (sessions[0]["topic"] if sessions else "Review")),
            "sessions": sessions,
        })

    return {
        "summary": str(parsed.get("summary") or "").strip(),
        "days": days,
        "tips": [str(tip) for tip in (parsed.get("tips") or []) if str(tip).strip()],
    }


def generate_revision_plan(gap_report: list[dict], available_days: int = 7,
                           hours_per_day: float = 2.0) -> dict:
    """
    Generate a prioritized revision plan with AI, validated before use.

    Any AI failure or invalid schedule falls back to the deterministic planner.
    The returned plan always contains both `days` (frontend shape) and
    `daily_plan` (legacy shape).
    """
    fallback = build_deterministic_plan(gap_report, available_days, hours_per_day)
    allowed_topics = {item.get("topic") for item in (gap_report or [])}
    if not allowed_topics:
        allowed_topics.add("General review")

    topic_lines = []
    for item in sorted(gap_report or [], key=_plan_sort_key):
        topic_lines.append(
            f"- {item['topic']}: {item['status']} "
            f"({item['score_percent']}% weighted mastery, "
            f"{item['questions_attempted']} questions attempted, "
            f"confidence: {item['confidence']}, "
            f"exam frequency: {item['exam_frequency']}). Reason: {item['reason']}"
        )
    topics_text = "\n".join(topic_lines) or "- No topics assessed yet."
    daily_minutes = int(round(hours_per_day * 60))

    prompt = f"""Create a detailed, day-by-day revision plan for a student.

STUDENT'S GAP ANALYSIS:
{topics_text}

STRICT CONSTRAINTS:
- Exactly {available_days} days.
- Exactly {daily_minutes} minutes of study per day; do not exceed or underfill this limit.
- Use ONLY topics listed in the gap analysis above. Do NOT invent new topics or citations.
- Weak topics, topics with higher exam frequency, and low-confidence gaps get the most time.
- Strong topics get minimal review time.
- Include BOTH revision sessions and reassessment (self-test / practice question) sessions.
- Priority must be "High", "Medium", or "Low".

Return a JSON object with:
- "summary": a 2-3 sentence overview
- "days": array of objects, each with:
  - "day": day number (1, 2, ...)
  - "date": "Day 1", "Day 2", etc.
  - "focus": main topic of the day
  - "sessions": array of objects with:
    - "topic": topic name from the gap analysis
    - "duration": integer minutes
    - "activity": specific study activity grounded in the student's material
    - "priority": "High", "Medium", or "Low"
    - "type": "revision" or "reassessment"
- "tips": array of 3-4 general study tips

Return ONLY valid JSON, no markdown fences."""

    try:
        client = _get_genai_client()
        response = client.models.generate_content(model=GEMINI_MODEL, contents=prompt)
        parsed = json.loads(_clean_json_text(response.text))
        normalised = _normalise_ai_plan(parsed, gap_report)
        valid, issues = validate_plan_schedule(
            normalised, available_days, hours_per_day, allowed_topics=allowed_topics
        )
        if valid:
            plan = _finalize_plan(
                normalised, gap_report, available_days, hours_per_day,
                source="gemini", issues=[],
            )
            plan["validation"] = {
                "valid": True,
                "source": "gemini",
                "daily_limit_minutes": daily_minutes,
                "issues": [],
            }
            return plan
        reason = "AI plan failed validation: " + "; ".join(issues[:3])
    except Exception as exc:
        reason = f"AI plan generation failed: {exc}"

    fallback["source"] = "deterministic"
    fallback["validation"] = {
        "valid": True,
        "source": "fallback",
        "daily_limit_minutes": daily_minutes,
        "issues": [],
        "reason": reason,
    }
    return fallback


def _build_simple_plan(gap_report: list[dict], days: int, hours_per_day: float) -> dict:
    """Backward-compatible alias for the deterministic fallback planner."""
    return build_deterministic_plan(gap_report, days, hours_per_day)


def get_progress_data(topic_scores: list[dict], current_gap_report: list[dict] = None) -> dict:
    """
    Build progress data for the dashboard.

    Keeps the full topic-level assessment history for progress charts and
    summarizes the current diagnostic state in `overall`.
    """
    progress = defaultdict(list)

    for score in topic_scores or []:
        if not isinstance(score, dict):
            continue
        progress[score.get("topic")].append({
            "attempt_id": score.get("attempt_id"),
            "score_percent": score.get("score_percent", 0),
            "status": score.get("status", "weak"),
            "recorded_at": score.get("recorded_at"),
            "total_questions": score.get("total_questions", 0),
            "correct": score.get("correct", 0),
            "unanswered": score.get("unanswered", 0),
            "confidence": score.get("confidence"),
            "evidence_state": score.get("evidence_state"),
        })

    overall = {
        "total_topics": len(progress),
        "current_weak": 0,
        "current_medium": 0,
        "current_strong": 0,
        "current_unassessed": 0,
    }

    if current_gap_report:
        for item in current_gap_report:
            status = item["status"]
            overall[f"current_{status}"] = overall.get(f"current_{status}", 0) + 1
        assessed = [item["score_percent"] for item in current_gap_report
                    if item["status"] != "unassessed"]
        overall["total_topics"] = len(current_gap_report)
    else:
        for topic, scores in progress.items():
            if scores:
                latest = scores[-1]
                status = latest["status"]
                overall[f"current_{status}"] = overall.get(f"current_{status}", 0) + 1
        assessed = [scores[-1]["score_percent"] for scores in progress.values() if scores]

    overall["knowledge_score"] = round(
        sum(assessed) / len(assessed), 1
    ) if assessed else 0.0
    overall["knowledgeScore"] = overall["knowledge_score"]
    overall["totalTopics"] = overall["total_topics"]

    return {
        "overall": overall,
        "topic_progress": dict(progress),
    }
