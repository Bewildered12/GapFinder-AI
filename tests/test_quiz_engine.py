import json
from types import SimpleNamespace

from server.services import quiz_engine


def _chunk(text="Source text about the topic."):
    return {
        "text": text,
        "metadata": {"filename": "notes.txt", "page": "1", "section": "Chapter 1"},
    }


def _question(letter="A", options=None, question_text="What does the source say?"):
    return {
        "question": question_text,
        "options": options or {"A": "Yes", "B": "No", "C": "Maybe", "D": "Unknown"},
        "correct_answer": letter,
        "explanation": "The source states it directly.",
        "source_index": 1,
    }


def _stub_client(monkeypatch, replies, retrieved=None):
    calls = []

    def generate_content(*, model, contents):
        calls.append(contents)
        reply = replies[(len(calls) - 1) % len(replies)]
        return SimpleNamespace(text=reply)

    client = SimpleNamespace(models=SimpleNamespace(generate_content=generate_content))
    monkeypatch.setattr(quiz_engine, "_get_genai_client", lambda: client)
    monkeypatch.setattr(
        quiz_engine, "retrieve",
        lambda *args, **kwargs: retrieved if retrieved is not None else [_chunk()],
    )
    return calls


def test_generate_quiz_spreads_requested_count_across_topics(monkeypatch):
    counter = {"n": 0}

    calls = []

    def generate_content(*, model, contents):
        calls.append(contents)
        suffix = len(calls)
        payload = [
            _question("B", question_text=f"What does the source say first for call {suffix}?"),
            _question("C", question_text=f"What does the source say second for call {suffix}?"),
        ]
        return SimpleNamespace(text=json.dumps(payload))

    monkeypatch.setattr(quiz_engine, "_get_genai_client", lambda: SimpleNamespace(
        models=SimpleNamespace(generate_content=generate_content)
    ))
    monkeypatch.setattr(quiz_engine, "retrieve", lambda *args, **kwargs: [_chunk()])

    questions = quiz_engine.generate_quiz(1, ["t1", "t2", "t3", "t4", "t5"], 8)

    assert len(questions) == 8
    assert len(calls) == 5
    assert [q["topic"] for q in questions].count("t1") == 2
    assert [q["topic"] for q in questions].count("t5") == 1
    assert all(set(q["options"]) == {"A", "B", "C", "D"} for q in questions)
    assert all(q["correct_answer"] in {"A", "B", "C", "D"} for q in questions)
    assert all(q["citation"] == "notes.txt, Page 1, Section: Chapter 1" for q in questions)


def test_generate_quiz_accepts_array_options_and_markdown_fences(monkeypatch):
    payload = "```json\n" + json.dumps([_question("c", ["One", "Two", "Three", "Four"])]) + "\n```"
    _stub_client(monkeypatch, [payload])

    questions = quiz_engine.generate_quiz(1, ["topic"], 5)

    assert len(questions) == 1
    assert questions[0]["correct_answer"] == "C"
    assert questions[0]["options"] == {"A": "One", "B": "Two", "C": "Three", "D": "Four"}


def test_generate_quiz_skips_malformed_responses(monkeypatch):
    _stub_client(monkeypatch, ["not json", json.dumps({"questions": [_question()]})])

    questions = quiz_engine.generate_quiz(1, ["t1", "t2"], 5)

    assert len(questions) == 1
    assert questions[0]["question_text"] == "What does the source say?"


def test_generate_quiz_skips_topic_when_generation_raises(monkeypatch):
    def fail(*, model, contents):
        raise RuntimeError("quota exceeded")

    monkeypatch.setattr(quiz_engine, "_get_genai_client", lambda: SimpleNamespace(
        models=SimpleNamespace(generate_content=fail)
    ))
    monkeypatch.setattr(quiz_engine, "retrieve", lambda *args, **kwargs: [_chunk()])

    assert quiz_engine.generate_quiz(1, ["topic"], 5) == []


def test_generate_quiz_rejects_missing_or_invalid_source_index(monkeypatch):
    no_source = _question()
    del no_source["source_index"]
    out_of_range = {**_question(), "source_index": 9}
    string_index = {**_question(question_text="Which source mentions the topic?"), "source_index": "1"}
    _stub_client(monkeypatch, [json.dumps([no_source, out_of_range, string_index])])

    questions = quiz_engine.generate_quiz(1, ["topic"], 5)

    assert len(questions) == 1
    assert questions[0]["citation"] == "notes.txt, Page 1, Section: Chapter 1"
    assert "text about the topic" in questions[0]["source_chunk"]


def test_generate_quiz_never_uses_model_supplied_citation(monkeypatch):
    forged = {**_question(), "citation": "Invented Book, Page 999"}
    _stub_client(monkeypatch, [json.dumps([forged])])

    questions = quiz_engine.generate_quiz(1, ["topic"], 5)

    assert len(questions) == 1
    assert questions[0]["citation"] == "notes.txt, Page 1, Section: Chapter 1"
    assert "Invented Book" not in questions[0]["citation"]


def test_generate_quiz_rejects_duplicate_questions(monkeypatch):
    first = _question(question_text="What does the source say about the topic?")
    duplicate = {**first, "correct_answer": "D"}
    _stub_client(monkeypatch, [json.dumps([first, duplicate])])

    questions = quiz_engine.generate_quiz(1, ["topic"], 5)

    assert len(questions) == 1


def test_generate_quiz_uses_previous_questions_to_avoid_repeats(monkeypatch):
    payload = json.dumps([_question()])
    _stub_client(monkeypatch, [payload])

    questions = quiz_engine.generate_quiz(
        1, ["topic"], 5,
        previous_questions=["What does the source say?"],
    )

    assert questions == []


def test_generate_quiz_rejects_invalid_option_structures(monkeypatch):
    bad_keys = {**_question(), "options": {"A": "One", "B": "Two", "C": "Three", "E": "Five"}}
    empty_option = {**_question(), "options": {"A": "One", "B": "", "C": "Three", "D": "Four"}}
    duplicate_option = {**_question(), "options": {"A": "One", "B": "One", "C": "Three", "D": "Four"}}
    bad_answer = {**_question(), "correct_answer": "E"}
    _stub_client(monkeypatch, [json.dumps([bad_keys, empty_option, duplicate_option, bad_answer])])

    assert quiz_engine.generate_quiz(1, ["topic"], 5) == []


def test_generate_quiz_rejects_explanations_not_grounded_in_source(monkeypatch):
    source = (
        "Photosynthesis converts sunlight into chemical energy inside chloroplasts. "
        "Chlorophyll pigments absorb light during the light-dependent reactions. "
        "Glucose is later assembled during the Calvin cycle in the stroma."
    )
    hallucinated = {
        "question": "Where does photosynthesis assemble glucose?",
        "options": {"A": "Stroma", "B": "Nucleus", "C": "Ribosome", "D": "Golgi"},
        "correct_answer": "A",
        "explanation": "The mitochondria synthesise glucose using nuclear DNA.",
        "source_index": 1,
    }
    _stub_client(monkeypatch, [json.dumps([hallucinated])], retrieved=[_chunk(source)])

    assert quiz_engine.generate_quiz(1, ["topic"], 5) == []


def test_generate_quiz_uses_explicit_source_index_for_citation(monkeypatch):
    chunks = [
        _chunk("Photosynthesis converts sunlight into chemical energy."),
        {
            "text": "The Calvin cycle assembles glucose inside the stroma of chloroplasts.",
            "metadata": {"filename": "chapter2.txt", "page": "7", "section": "Calvin"},
        },
    ]
    question = {
        "question": "Where is glucose assembled in the Calvin cycle?",
        "options": {"A": "Stroma", "B": "Nucleus", "C": "Ribosome", "D": "Membrane"},
        "correct_answer": "A",
        "explanation": "The Calvin cycle assembles glucose inside the stroma.",
        "source_index": 2,
    }
    _stub_client(monkeypatch, [json.dumps([question])], retrieved=chunks)

    questions = quiz_engine.generate_quiz(1, ["topic"], 5)

    assert len(questions) == 1
    assert questions[0]["citation"] == "chapter2.txt, Page 7, Section: Calvin"
    assert "Calvin cycle" in questions[0]["source_chunk"]


def test_evaluate_answer_detailed_falls_back_to_grounded_explanation(monkeypatch):
    def hallucinate(*, model, contents):
        return SimpleNamespace(text="This is explained in chapter 99 of an unrelated textbook.")

    monkeypatch.setattr(quiz_engine, "_get_genai_client", lambda: SimpleNamespace(
        models=SimpleNamespace(generate_content=hallucinate)
    ))
    source = "Photorespiration occurs when RuBisCO binds oxygen instead of carbon dioxide."
    result = quiz_engine.evaluate_answer_detailed(
        "What does RuBisCO bind during photorespiration?",
        {"A": "Oxygen", "B": "Nitrogen", "C": "Helium", "D": "Argon"},
        "A", "C", source, "notes.txt, Page 3, Section: Plants",
        stored_explanation="RuBisCO binds oxygen instead of carbon dioxide.",
    )

    assert result["is_correct"] is False
    assert "RuBisCO binds oxygen" in result["explanation"]
    assert "chapter 99" not in result["explanation"]
    assert result["citation"] == "notes.txt, Page 3, Section: Plants"
    assert result["grounded"] is True


def test_evaluate_answer_detailed_works_without_api_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr("server.services.rag_engine._genai_client", None)
    source = "Kirchhoff's voltage law states that the sum of voltages around a closed loop is zero."
    result = quiz_engine.evaluate_answer_detailed(
        "What does KVL state about a closed loop?",
        {"A": "Sum is zero", "B": "Sum is infinite", "C": "Current is zero", "D": "Resistance is zero"},
        "A", "A", source, "circuits.txt, Page 4, Section: KVL",
        stored_explanation="The sum of voltages around a closed loop is zero.",
    )

    assert result["is_correct"] is True
    assert result["explanation_source"] == "stored"
    assert result["grounded"] is True
    assert result["citation"] == "circuits.txt, Page 4, Section: KVL"
    assert "closed loop is zero" in result["explanation"]


def test_evaluate_answer_detailed_falls_back_on_ai_outage(monkeypatch):
    def fail(*, model, contents):
        raise RuntimeError("503 service unavailable")

    monkeypatch.setattr(quiz_engine, "_get_genai_client", lambda: SimpleNamespace(
        models=SimpleNamespace(generate_content=fail)
    ))
    source = "Ohm's law relates voltage, current, and resistance as V equals I times R."
    result = quiz_engine.evaluate_answer_detailed(
        "How does Ohm's law relate V, I, and R?",
        {"A": "V = I * R", "B": "V = I / R", "C": "V = R / I", "D": "V = I + R"},
        "A", "B", source, "circuits.txt, Page 1, Section: Basics",
        stored_explanation="",
    )

    assert result["is_correct"] is False
    assert result["explanation_source"] == "excerpt"
    assert result["grounded"] is True
    assert result["explanation"].startswith("The correct answer is A.")
    assert "Ohm's law relates voltage" in result["explanation"]


def test_generate_quiz_returns_empty_without_api_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr("server.services.rag_engine._genai_client", None)
    assert quiz_engine.generate_quiz(1, ["Signals"], 5) == []
