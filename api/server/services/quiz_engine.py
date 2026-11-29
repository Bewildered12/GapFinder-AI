"""
Quiz Engine for GapFinder AI.

Generates diagnostic questions grounded in retrieved source material,
and evaluates student answers with explanations.
"""

import json
import re
import os

from server.services.rag_engine import retrieve, _get_genai_client, GEMINI_MODEL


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
    questions_per_topic = max(1, num_questions // len(topics)) if topics else num_questions

    for topic in topics:
        # STEP 1: RETRIEVAL — get source material for this topic
        retrieved = retrieve(user_id, topic, n_results=4)
        if not retrieved:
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
        prompt = f"""Based ONLY on the source material provided below, generate {questions_per_topic} multiple-choice questions about "{topic}".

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

        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
        )
        text = response.text.strip()

        # Clean markdown fences
        if text.startswith("```"):
            text = re.sub(r"^```(?:json)?\s*", "", text)
            text = re.sub(r"\s*```$", "", text)

        try:
            parsed = json.loads(text)
            for q in parsed:
                src_idx = q.get("source_index", 1)
                if isinstance(src_idx, int) and 1 <= src_idx <= len(citations):
                    citation = citations[src_idx - 1]
                else:
                    citation = citations[0] if citations else "Unknown source"

                # Get the source chunk text for reference
                source_chunk = retrieved[min(src_idx - 1, len(retrieved) - 1)]["text"] if retrieved else ""

                questions.append({
                    "topic": topic,
                    "question_text": q["question"],
                    "options": q["options"],
                    "correct_answer": q["correct_answer"],
                    "explanation": q.get("explanation", ""),
                    "citation": citation,
                    "source_chunk": source_chunk[:500],
                })
        except (json.JSONDecodeError, KeyError, TypeError):
            continue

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
