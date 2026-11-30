import json
from types import SimpleNamespace

from server.services import quiz_engine


def _chunk(text="Source text about the topic."):
    return {
        "text": text,
        "metadata": {"filename": "notes.txt", "page": "1", "section": "Chapter 1"},
    }


def _question(letter="A", options=None):
    return {
        "question": "What does the source say?",
        "options": options or {"A": "Yes", "B": "No", "C": "Maybe", "D": "Unknown"},
        "correct_answer": letter,
        "explanation": "The source states it directly.",
        "source_index": 1,
    }


def _stub_client(monkeypatch, replies):
    calls = []

    def generate_content(*, model, contents):
        calls.append(contents)
        reply = replies[(len(calls) - 1) % len(replies)]
        return SimpleNamespace(text=reply)

    client = SimpleNamespace(models=SimpleNamespace(generate_content=generate_content))
    monkeypatch.setattr(quiz_engine, "_get_genai_client", lambda: client)
    monkeypatch.setattr(quiz_engine, "retrieve", lambda *args, **kwargs: [_chunk()])
    return calls


def test_generate_quiz_spreads_requested_count_across_topics(monkeypatch):
    payload = json.dumps([_question("B"), _question("C")])
    calls = _stub_client(monkeypatch, [payload])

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
