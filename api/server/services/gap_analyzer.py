"""
Gap Analyzer for GapFinder AI.

Analyzes quiz results to identify weak/medium/strong topics
and generates personalized revision plans.
"""

import json
import re
import os
from collections import defaultdict

import google.generativeai as genai
from server.services.rag_engine import _ensure_genai, GEMINI_MODEL


def analyze_gaps(quiz_questions: list[dict], topic_exam_frequency: dict = None) -> list[dict]:
    """
    Analyze quiz results to categorize topics into weak/medium/strong.

    Args:
        quiz_questions: list of question dicts with 'topic', 'is_correct' fields
        topic_exam_frequency: dict of topic -> exam frequency count

    Returns:
        list of topic analysis dicts
    """
    if not quiz_questions:
        return []

    # Group by topic
    topic_stats = defaultdict(lambda: {"total": 0, "correct": 0, "wrong_questions": []})

    for q in quiz_questions:
        topic = q.get("topic", "Unknown")
        topic_stats[topic]["total"] += 1
        if q.get("is_correct"):
            topic_stats[topic]["correct"] += 1
        else:
            topic_stats[topic]["wrong_questions"].append(q.get("question_text", ""))

    # Analyze each topic
    gap_report = []
    for topic, stats in topic_stats.items():
        score_pct = (stats["correct"] / stats["total"]) * 100 if stats["total"] > 0 else 0

        # Classify
        if score_pct >= 75:
            status = "strong"
            emoji = "🟢"
        elif score_pct >= 40:
            status = "medium"
            emoji = "🟡"
        else:
            status = "weak"
            emoji = "🔴"

        # Build reason
        wrong_count = stats["total"] - stats["correct"]
        if wrong_count > 0:
            reason = f"You got {wrong_count} of {stats['total']} questions wrong on {topic}."
            if stats["wrong_questions"]:
                reason += f" Struggled with: {stats['wrong_questions'][0][:100]}..."
        else:
            reason = f"You answered all {stats['total']} questions correctly on {topic}."

        exam_freq = (topic_exam_frequency or {}).get(topic, 0)

        gap_report.append({
            "topic": topic,
            "status": status,
            "emoji": emoji,
            "score_percent": round(score_pct, 1),
            "total_questions": stats["total"],
            "correct": stats["correct"],
            "wrong": wrong_count,
            "reason": reason,
            "exam_frequency": exam_freq,
            "priority_score": _calculate_priority(score_pct, exam_freq),
        })

    # Sort by priority (weakest + most exam-frequent first)
    gap_report.sort(key=lambda x: x["priority_score"], reverse=True)

    return gap_report


def _calculate_priority(score_pct: float, exam_frequency: int) -> float:
    """
    Priority = (100 - score) * weight + exam_frequency * weight.
    Higher = more urgent to study.
    """
    weakness_score = (100 - score_pct) * 0.7
    frequency_score = min(exam_frequency * 10, 30) * 0.3  # cap frequency contribution
    return round(weakness_score + frequency_score, 1)


def generate_revision_plan(
    gap_report: list[dict],
    available_days: int = 7,
    hours_per_day: float = 2.0,
) -> dict:
    """
    Generate a prioritized revision plan based on gap analysis.

    Uses Gemini to create a human-readable, structured plan.
    """
    _ensure_genai()

    total_hours = available_days * hours_per_day

    # Build topic summary for the prompt
    topic_summary = []
    for item in gap_report:
        topic_summary.append(
            f"- {item['emoji']} {item['topic']}: {item['status']} "
            f"({item['score_percent']}% correct, exam frequency: {item['exam_frequency']}). "
            f"Reason: {item['reason']}"
        )

    topics_text = "\n".join(topic_summary)

    prompt = f"""Create a detailed, day-by-day revision plan for a student.

STUDENT'S GAP ANALYSIS:
{topics_text}

CONSTRAINTS:
- Available time: {available_days} days, {hours_per_day} hours per day ({total_hours} total hours)
- Weak (🔴) topics get the most time
- Topics with higher exam frequency get higher priority
- Strong (🟢) topics get minimal review time
- Include specific study activities for each session

Return a JSON object with:
- "summary": a 2-3 sentence overview
- "daily_plan": array of objects, each with:
  - "day": day number (1, 2, ...)
  - "date_label": "Day 1", "Day 2", etc.
  - "sessions": array of objects with:
    - "topic": topic name
    - "duration_minutes": time in minutes
    - "activity": what to do (e.g., "Review light reactions", "Practice problems")
    - "priority": "high", "medium", or "low"
- "tips": array of 3-4 general study tips

Return ONLY valid JSON, no markdown fences."""

    model = genai.GenerativeModel(GEMINI_MODEL)
    response = model.generate_content(prompt)
    text = response.text.strip()

    # Clean markdown fences
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)

    try:
        plan = json.loads(text)
    except json.JSONDecodeError:
        # Fallback: build a simple plan
        plan = _build_simple_plan(gap_report, available_days, hours_per_day)

    plan["gap_report"] = gap_report
    plan["total_hours"] = total_hours
    plan["available_days"] = available_days
    plan["hours_per_day"] = hours_per_day

    return plan


def _build_simple_plan(gap_report: list[dict], days: int, hours_per_day: float) -> dict:
    """Fallback simple plan if Gemini fails."""
    total_minutes = int(days * hours_per_day * 60)

    # Allocate time proportional to priority
    total_priority = sum(item["priority_score"] for item in gap_report) or 1
    daily_plan = []

    for day in range(1, days + 1):
        sessions = []
        day_minutes = int(hours_per_day * 60)
        for item in gap_report:
            share = item["priority_score"] / total_priority
            minutes = max(10, int(day_minutes * share))
            if item["status"] == "strong":
                activity = f"Quick review of {item['topic']}"
                priority = "low"
            elif item["status"] == "medium":
                activity = f"Practice problems on {item['topic']}"
                priority = "medium"
            else:
                activity = f"Deep study: {item['topic']} — focus on weak areas"
                priority = "high"

            sessions.append({
                "topic": item["topic"],
                "duration_minutes": minutes,
                "activity": activity,
                "priority": priority,
            })

        daily_plan.append({
            "day": day,
            "date_label": f"Day {day}",
            "sessions": sessions[:4],  # limit sessions per day
        })

    return {
        "summary": f"Your {days}-day revision plan focuses on your weakest topics first.",
        "daily_plan": daily_plan,
        "tips": [
            "Start each session by reviewing what you got wrong last time.",
            "Take short breaks every 25 minutes (Pomodoro technique).",
            "Test yourself at the end of each session.",
            "Sleep well — memory consolidation happens during sleep.",
        ],
    }


def get_progress_data(topic_scores: list[dict]) -> dict:
    """
    Build progress data for the dashboard.
    Groups scores by topic across attempts.
    """
    progress = defaultdict(list)

    for score in topic_scores:
        progress[score["topic"]].append({
            "attempt_id": score.get("attempt_id"),
            "score_percent": score.get("score_percent", 0),
            "status": score.get("status", "weak"),
            "recorded_at": score.get("recorded_at"),
        })

    # Calculate overall stats
    topics = list(progress.keys())
    overall = {
        "total_topics": len(topics),
        "current_weak": 0,
        "current_medium": 0,
        "current_strong": 0,
    }

    for topic, scores in progress.items():
        if scores:
            latest = scores[-1]
            if latest["status"] == "weak":
                overall["current_weak"] += 1
            elif latest["status"] == "medium":
                overall["current_medium"] += 1
            else:
                overall["current_strong"] += 1

    return {
        "overall": overall,
        "topic_progress": dict(progress),
    }
