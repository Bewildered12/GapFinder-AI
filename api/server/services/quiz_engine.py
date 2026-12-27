"""
Quiz Engine for GapFinder AI.

Generates diagnostic questions grounded in retrieved source material,
and evaluates student answers with explanations tied to that material.
"""

import json
import logging
import re

from server.services.rag_engine import retrieve, _get_genai_client, GEMINI_MODEL

logger = logging.getLogger(__name__)
OPTION_LETTERS = ("A", "B", "C", "D")
MIN_QUESTION_LENGTH = 10
MIN_EXPLANATION_LENGTH = 15
STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "does", "do",
    "for", "from", "has", "have", "how", "in", "is", "it", "of", "on", "or",
    "that", "the", "this", "to", "was", "were", "what", "which", "why",
    "with", "you", "your", "text", "page", "section", "given",
    "following", "statement", "answer", "option", "correct", "question",
}


def _normalise_question_key(text):
    """Canonical key used to detect duplicate questions."""
    return re.sub(r"[^a-z0-9]+", " ", str(text or "").lower()).strip()


def _content_tokens(text):
    return {
        token for token in re.findall(r"[a-z0-9]+", str(text or "").lower())
        if len(token) >= 3 and token not in STOPWORDS
    }


def _is_grounded_text(text, source_chunk):
    """Check that text shares substantive vocabulary with the cited source chunk.

    Short source chunks require one shared content word; longer passages
    require two, which filters out generic or fabricated explanations.
    """
    tokens = _content_tokens(text)
    source_tokens = _content_tokens(source_chunk)
    if not tokens or not source_tokens:
        return False
    threshold = 2 if len(source_tokens) >= 15 else 1
    return len(tokens & source_tokens) >= threshold


def _parse_source_index(value, max_index):
    """Require an explicit, valid 1-based source index - never default to one."""
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int):
        index = value
    elif isinstance(value, str) and re.fullmatch(r"\d+", value.strip()):
        index = int(value.strip())
    else:
        return None
    return index if 1 <= index <= max_index else None


def _validate_generated_question(raw, citations, retrieved, seen_keys):
    """Validate one generated question against structure, citations and source.

    Returns (question_dict, None) on success or (None, rejection_reason).
    """
    if not isinstance(raw, dict):
        return None, "question is not an object"

    question_text = str(raw.get("question") or "").strip()
    if len(question_text) < MIN_QUESTION_LENGTH:
        return None, "question text is missing or too short"
    key = _normalise_question_key(question_text)
    if not key:
        return None, "question text has no usable content"
    if key in seen_keys:
        return None, "duplicate question"

    raw_options = raw.get("options")
    if isinstance(raw_options, dict):
        options = {letter: str(raw_options.get(letter, "")).strip() for letter in OPTION_LETTERS}
        if set(raw_options) - set(OPTION_LETTERS):
            return None, "unexpected option keys"
    elif isinstance(raw_options, list) and len(raw_options) == len(OPTION_LETTERS):
        options = {letter: str(raw_options[index]).strip() for index, letter in enumerate(OPTION_LETTERS)}
    else:
        return None, "options must be exactly four choices (A-D)"
    if not all(options.values()):
        return None, "one or more options are empty"
    normalised_options = [_normalise_question_key(value) for value in options.values()]
    if len(set(normalised_options)) != len(OPTION_LETTERS):
        return None, "options are not distinct"

    answer = str(raw.get("correct_answer", "")).strip().upper()
    if answer not in OPTION_LETTERS:
        return None, "invalid correct_answer"

    # Reject missing or invalid source references instead of inventing a citation.
    src_idx = _parse_source_index(raw.get("source_index"), len(citations))
    if src_idx is None:
        return None, "missing or invalid source_index"
    meta = retrieved[src_idx - 1]["metadata"]
    if not str(meta.get("filename") or "").strip():
        return None, "source chunk is missing a filename"
    citation = citations[src_idx - 1]
    source_chunk = str(retrieved[src_idx - 1].get("text") or "").strip()
    if not source_chunk or citation == "Unknown source":
        return None, "source chunk has no traceable citation"

    explanation = str(raw.get("explanation") or "").strip()
    if len(explanation) < MIN_EXPLANATION_LENGTH or not _is_grounded_text(explanation, source_chunk):
        return None, "explanation is not grounded in the cited source"
    if not _is_grounded_text(question_text, source_chunk):
        return None, "question is not grounded in the cited source"
    correct_option = options[answer]
    if len(_content_tokens(correct_option)) >= 2 and not _is_grounded_text(correct_option, source_chunk):
        return None, "correct answer is not grounded in the cited source"

    return {
        "question_text": question_text,
        "options": options,
        "correct_answer": answer,
        "explanation": explanation,
        "citation": citation,
        "source_chunk": source_chunk[:500],
    }, None


def generate_quiz(user_id: int, topics: list[str], num_questions: int = 10,
                  previous_questions=None) -> list[dict]:
    """
    Generate a diagnostic quiz grounded in the student's uploaded material.

    Flow:
    1. RETRIEVAL: For each topic, retrieve relevant chunks from the source store.
    2. GENERATION: Use Gemini to create MCQ questions from ONLY the retrieved content.
    3. VALIDATION: Reject malformed, duplicate, uncited or ungrounded questions.

    `previous_questions` is an optional iterable of previously asked question
    strings (or question dicts) used to avoid repeating questions across quizzes.
    """
    try:
        client = _get_genai_client()
    except Exception:
        logger.exception("Gemini client unavailable for quiz generation")
        return []

    seen_keys = set()
    for existing in previous_questions or []:
        if isinstance(existing, dict):
            existing = existing.get("question_text") or existing.get("text") or ""
        key = _normalise_question_key(existing)
        if key:
            seen_keys.add(key)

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

        # STEP 1: RETRIEVAL - get source material for this topic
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

        # STEP 2: GENERATION - create questions from retrieved content only
        prompt = f"""Based ONLY on the source material provided below, generate {target} multiple-choice questions about "{topic}".

RULES:
- Every question MUST be answerable from the source material only.
- Every question and explanation must use ideas and wording from its cited source.
- Each question must have exactly 4 DIFFERENT options labeled A, B, C, D.
- Include the correct answer letter.
- Include a brief explanation of why the correct answer is right, using the cited source.
- Include the exact Source number (1-based integer) the question is based on.
- Do NOT invent citations, page numbers, or facts not present in the source material.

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
        for raw in parsed:
            if generated_for_topic >= target:
                break
            question, reason = _validate_generated_question(raw, citations, retrieved, seen_keys)
            if question is None:
                logger.info("Rejected generated question for %r: %s", topic, reason)
                continue
            seen_keys.add(_normalise_question_key(question["question_text"]))
            questions.append({"topic": topic, **question})
            generated_for_topic += 1

    return questions[:num_questions]


def evaluate_answer(question: dict, student_answer: str) -> dict:
    """
    Evaluate a student's answer.

    Uses the pre-stored correct answer and explanation.
    """
    is_correct = student_answer.upper().strip() == question.get("correct_answer", "").upper().strip()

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


def _fallback_explanation(stored_explanation, source_chunk, correct_answer):
    """Return a source-backed explanation without calling Gemini."""
    stored = str(stored_explanation or "").strip()
    # Stored explanations were already grounded against the cited chunk at
    # generation time, so they remain usable even if the chunk text is absent.
    if stored and (not source_chunk or _is_grounded_text(stored, source_chunk)):
        return stored, "stored", True
    if source_chunk:
        excerpt = source_chunk[:240].strip()
        return f"According to the cited source: {excerpt}", "excerpt", True
    return f"The correct answer is {correct_answer}.", "generic", False


def evaluate_answer_detailed(question_text: str, options: dict, correct_answer: str,
                              student_answer: str, source_chunk: str, citation: str,
                              stored_explanation: str = "") -> dict:
    """
    Evaluate an MCQ answer and explain it using Gemini when available.

    Answer scoring never depends on Gemini: if the API key is missing, the client
    fails, or the model output is not grounded in the cited chunk, the validated
    stored explanation (or a direct source excerpt) is used instead. A citation
    is never invented.
    """
    source_chunk = str(source_chunk or "").strip()
    citation = str(citation or "").strip()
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
Do not mention any page or document that is not listed in Source above."""

    explanation = ""
    explanation_source = "generic"
    grounded = False
    try:
        client = _get_genai_client()
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
        )
        candidate = (response.text or "").strip()
        if source_chunk and candidate and _is_grounded_text(candidate, source_chunk):
            explanation = candidate
            explanation_source = "gemini"
            grounded = True
    except Exception:
        logger.warning("Detailed explanation generation unavailable; using stored source explanation")

    if not explanation:
        explanation, explanation_source, grounded = _fallback_explanation(
            stored_explanation, source_chunk, correct_answer
        )

    if not is_correct and not explanation.startswith(f"The correct answer is {correct_answer}"):
        explanation = f"The correct answer is {correct_answer}. {explanation}"

    return {
        "is_correct": is_correct,
        "correct_answer": correct_answer,
        "student_answer": student_answer.upper().strip(),
        "explanation": explanation,
        "citation": citation,
        "grounded": grounded,
        "explanation_source": explanation_source,
    }
