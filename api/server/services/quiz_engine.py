"""
Quiz Engine for GapFinder AI.

Generates diagnostic questions grounded in retrieved source material,
and evaluates student answers with explanations.
"""

import json
import logging
import re

from server.services.rag_engine import retrieve, _get_genai_client, GEMINI_MODEL

logger = logging.getLogger(__name__)
OPTION_LETTERS = ("A", "B", "C", "D")


def generate_quiz(user_id: int, topics: list[str], num_questions: int = 10) -> list[dict]:
    """
    Generate a diagnostic quiz grounded in the student's uploaded material.

    Flow:
    1. RETRIEVAL: For each topic, retrieve relevant chunks from the source store.
    2. GENERATION: Use Gemini to create MCQ questions from ONLY the retrieved content.
    3. Each question includes citation to source material.
    """
    client = _get_genai_client()

    questions = []
    if not topics:
        return questions

    # Spread the requested total across topics instead of asking the model for
    # one question per topic (which produced more calls than questions asked
    # for, and silently truncated the extras at the end).
    per_topic, remainder = divmod(num_questions, len(topics))
    requested = [per_topic + (1 if index < remainder else 0) for index in range(len(topics))]

    for topic, target in zip(topics, requested):
        if target < 1:
            continue

        # STEP 1: RETRIEVAL — get source material for this topic
        try:
            retrieved = retrieve(user_id, topic, n_results=4)
        except Exception:
            logger.exception("Retrieval failed for topic %r", topic)
            continue
        if not retrieved:
            logger.info("No source chunks found for topic %r", topic)
            continue

        # Build context from retrieved chunks
        context_parts = []
        citations = []
        for i, chunk in enumerate(retrieved, 1):
            meta = chunk["metadata"]
            citation = f"{meta.get('filename', 'Unknown')}, Page {meta.get('page', '?')}, Section: {meta.get('section', 'General')}"
            context_parts.append(f"[Source {i}: {citation}]\n{chunk['text']}")
            citations.append(citation)

        context = "\n\n---\n\n".join(context_parts)

        # STEP 2: GENERATION — create questions from retrieved content only
        prompt = f"""Based ONLY on the source material provided below, generate {target} multiple-choice questions about "{topic}".

RULES:
- Every question MUST be answerable from the source material only.
- Each question must have exactly 4 options labeled A, B, C, D.
- Include the correct answer letter.
- Include a brief explanation of why the correct answer is right.
- Include which Source number the question is based on.

Return a JSON array where each item has:
- "question": the question text
- "options": {{"A": "...", "B": "...", "C": "...", "D": "..."}}
- "correct_answer": "A" or "B" or "C" or "D"
- "explanation": why this is correct, referencing the source
- "source_index": which Source number (1-based integer)

Return ONLY valid JSON, no markdown fences.

=== SOURCE MATERIAL ===
{context}
=== END SOURCE MATERIAL ==="""

        try:
            response = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=prompt,
            )
            text = (response.text or "").strip()

            # Clean markdown fences
            if text.startswith("```"):
                text = re.sub(r"^```(?:json)?\s*", "", text)
                text = re.sub(r"\s*```$", "", text)

            parsed = json.loads(text)
        except Exception:
            logger.exception("Question generation failed for topic %r", topic)
            continue

        if isinstance(parsed, dict):
            parsed = parsed.get("questions", [])
        if not isinstance(parsed, list):
            continue

        generated_for_topic = 0
        for q in parsed:
            if generated_for_topic >= target:
                break
            if not isinstance(q, dict) or not q.get("question"):
                continue

            raw_options = q.get("options")
            if isinstance(raw_options, dict):
                options = {
                    letter: str(raw_options.get(letter, ""))
                    for letter in OPTION_LETTERS
                }
            elif isinstance(raw_options, list):
                options = {
                    letter: str(raw_options[index]) if index < len(raw_options) else ""
                    for index, letter in enumerate(OPTION_LETTERS)
                }
            else:
                continue
            if not all(options.values()):
                continue

            answer = str(q.get("correct_answer", "")).strip().upper()
            if answer not in OPTION_LETTERS:
                continue

            src_idx = q.get("source_index", 1)
            if not isinstance(src_idx, int) or not 1 <= src_idx <= len(citations):
                src_idx = 1
            citation = citations[src_idx - 1] if citations else "Unknown source"
            source_chunk = retrieved[src_idx - 1]["text"]

            questions.append({
                "topic": topic,
                "question_text": str(q["question"]),
                "options": options,
                "correct_answer": answer,
                "explanation": str(q.get("explanation", "")),
                "citation": citation,
                "source_chunk": source_chunk[:500],
            })
            generated_for_topic += 1

    return questions[:num_questions]


def evaluate_answer(question: dict, student_answer: str) -> dict:
    """
    Evaluate a student's answer.

    Uses the pre-stored correct answer and explanation.
    Optionally enriches with Gemini for deeper explanation.
    """
    is_correct = student_answer.upper().strip() == question.get("correct_answer", "").upper().strip()

    # Build detailed explanation
    explanation = question.get("explanation", "")
    if not is_correct and explanation:
        explanation = f"The correct answer is {question['correct_answer']}. {explanation}"

    return {
        "is_correct": is_correct,
        "correct_answer": question["correct_answer"],
        "student_answer": student_answer.upper().strip(),
        "explanation": explanation,
        "citation": question.get("citation", ""),
    }


def evaluate_answer_detailed(question_text: str, options: dict, correct_answer: str,
                              student_answer: str, source_chunk: str, citation: str) -> dict:
    """
    Use Gemini to generate a detailed explanation of why the answer is right/wrong,
    grounded in the source material.
    """
    client = _get_genai_client()

    is_correct = student_answer.upper().strip() == correct_answer.upper().strip()

    prompt = f"""A student answered a quiz question. Explain why their answer is {"correct" if is_correct else "incorrect"}.

Question: {question_text}
Options: {json.dumps(options)}
Correct Answer: {correct_answer}
Student's Answer: {student_answer}

Source Material (the question was based on this):
{source_chunk}

Source: {citation}

Give a clear, concise explanation (2-3 sentences) using ONLY the source material.
Reference the source in your explanation."""

    try:
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
        )
        explanation = response.text.strip()
    except Exception:
        explanation = f"The correct answer is {correct_answer}." if not is_correct else "Correct!"

    return {
        "is_correct": is_correct,
        "correct_answer": correct_answer,
        "student_answer": student_answer.upper().strip(),
        "explanation": explanation,
        "citation": citation,
    }
