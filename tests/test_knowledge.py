"""Source-backed hierarchy, question parsing and match confidence."""
from types import SimpleNamespace

from server.services import exams, syllabus


def material(text, name="course.txt"):
    return SimpleNamespace(id=19, filename=name, content_text=text)


def test_complete_batches_and_hierarchy(monkeypatch):
    calls = []

    def model(batch):
        calls.append(batch)
        return {}

    monkeypatch.setattr(syllabus, "hints", model)
    outline = """Subject: Electronics
Module 1: Signals
Chapter 1: Fourier methods
Topic: Signal analysis
Subtopic: Spectrum
Concept: Harmonics
Topic: SIGNAL-ANALYSIS
"""
    outline += "\n".join(f"Topic: Learning item {i}" for i in range(900))
    rows, offline = syllabus.extract(material(outline + "\nRequires: Signal analysis"))
    assert not offline and len(calls) > 2
    nodes, _ = syllabus.combine([rows], {})
    assert len(nodes) == 906
    assert [n["kind"] for n in rows[:6]] == list(syllabus.KINDS)
    assert len(rows[3]["sources"]) == 2
    assert len(list(syllabus.ancestors(nodes, rows[5]["id"]))) == 6
    assert rows[-1]["name"] == "Learning item 899"
    assert nodes[rows[-1]["id"]]["prerequisites"] == [rows[3]["id"]]
    assert rows == syllabus.extract(material(outline + "\nRequires: Signal analysis"))[0]


def test_rejects_ungrounded_model_labels(monkeypatch):
    fake = SimpleNamespace(generate_content=lambda **kw: SimpleNamespace(text='''[
        {"line":0,"kind":"topic","name":"Algebra"},
        {"line":0,"kind":"topic","name":"Invented"},
        {"line":3,"kind":"topic","name":"Algebra"}]'''))
    monkeypatch.setattr(syllabus.rag_engine, "_get_genai_client", lambda: SimpleNamespace(models=fake))
    rows, _ = syllabus.extract(material("This course explores Algebra."))
    assert [n["name"] for n in rows] == ["Algebra"]


def test_extracts_parts_and_locations():
    rows = exams.extract(material("""[Page 1]
Final examination 2022
Subject: Signals
Section A
Q1. Given the circuit:
(a) Compute resistance. [3 marks]
(b) Explain current. (2 marks)
[Page 2]
Section B
2. Define power. [5]""", "paper.pdf"))
    assert len(rows) == 3
    assert [(q["number"], q["part"], q["marks"]) for q in rows] == [
        ("1", "a", 3), ("1", "b", 2), ("2", None, 5)]
    assert rows[0]["stem"] == "Given the circuit:"
    assert [q["type"] for q in rows] == ["numerical", "theoretical", "theoretical"]
    assert rows[2]["subject"] == "Signals" and rows[2]["year"] == 2022
    assert rows[2]["exam_type"] == "Final" and rows[2]["section"] == "B"
    assert rows[2]["source"]["page"] == "2"


def test_no_invented_metadata_or_weak_semantic_matches():
    q, = exams.extract(material("What is torque?"))
    assert all(q[k] is None for k in ("number", "year", "section", "marks", "subject", "exam_type"))
    assert q["source"]["page"] is None
    nodes = {"a": {"name": "Moment of force", "aliases": []}}
    cache = {"Moment of force": [1., 0.]}
    assert not exams.matches(q["text"], [.2, .98], nodes, cache)
    assert exams.matches(q["text"], [.9, .43], nodes, cache) == [{"id": "a", "confidence": .9}]
    nodes["b"] = {"name": "Rotation", "aliases": []}
    cache["Rotation"] = [1., 0.]
    assert not exams.matches(q["text"], [.82, .57], nodes, cache)


def test_booklet_resets_headers_and_does_not_count_metres_as_marks():
    rows = exams.extract(material("Final examination 2022\nSection B\nQ1. Find distance in 5 m\nFinal examination 2024\nQ1. Explain force. [4M]"))
    assert [(q["year"], q["section"], q["marks"]) for q in rows] == [(2022, "B", None), (2024, None, 4)]


def test_mcq_options_are_not_four_subquestions():
    rows = exams.extract(material("1. Which is a metal?\n(a) Iron\n(b) Air\n(c) Plastic\n(d) Wood [1]\n2. Define friction. (4)"))
    assert [(q["type"], q["marks"]) for q in rows] == [("mcq", 1), ("theoretical", 4)]


def test_explicit_priority_and_inline_module_topics(monkeypatch):
    monkeypatch.setattr(syllabus, "hints", lambda _: {})
    rows, _ = syllabus.extract(material("Unit II: Charge (core), Potential; Energy"))
    assert [r["name"] for r in rows] == ["Unit II", "Charge", "Potential", "Energy"]
    assert rows[1]["importance"] == "High" and "importance" not in rows[2]
    assert all(r["parent"] == rows[0]["id"] for r in rows[1:])


def test_distinct_questions_and_cross_year_repeats():
    base = "Explain the principle of superposition in a linear circuit."
    rows = []
    for year, text in [(2021, base), (2021, base), (2022, base),
                       (2023, base.replace("a linear", "any linear")), (2024, "Describe circuit superposition.")]:
        rows.extend(exams.extract(material(f"Final {year}\nQ1. {text}")))
    distinct = exams.distinct(rows)
    assert len(distinct) == 4 and len(distinct[0]["copies"]) == 1
    cache = {base: [1., 0.], "Describe circuit superposition.": [.96, .28]}
    pairs = exams.repeats(distinct, cache)
    assert {p["kind"] for p in pairs} == {"exact", "near", "possible paraphrase"}
    assert all(p["across_years"] for p in pairs)
