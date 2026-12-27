"""Past-paper extraction and descriptive analytics over individual question occurrences."""
from collections import Counter, defaultdict
from difflib import SequenceMatcher
import re

import numpy as np

from . import hybrid, rag_engine
from .syllabus import ancestors, key, lines, norm

YEAR = re.compile(r"\b(?:19|20)\d{2}\b")
SECTION = re.compile(r"^(?:section|part)\s*[:–-]?\s*([a-z0-9]+)\b", re.I)
QUESTION = re.compile(r"^(?:(?:q(?:uestion)?\.?\s*(?:no\.?)?\s*[:.]?\s*)(\d+)\b[.):\-]*|"
                      r"(\d{1,3})[.):](?!\d)|\((\d+)\))\s*", re.I)
PART = re.compile(r"^(?:\(([a-z]|[ivx]{2,5})\)|([a-z])[.)])\s*", re.I)
MARKS = re.compile(r"[\[(]?\s*(\d{1,3}(?:\.\d+)?)\s*(?:marks?|pts?|points?)\s*[\])]?$|"
                   r"\[(\d{1,3}(?:\.\d+)?)\]$|[\[(]marks?\s*[:=]\s*(\d{1,3})[\])]$|"
                   r"\s+\((\d{1,2})\)$|[\[(](\d{1,3})\s*m[\])]$", re.I)
ACTION = re.compile(r"^(what|why|how|when|where|which|state|find|derive|calculate|solve|compute|"
                    r"evaluate|determine|explain|discuss|describe|define|prove|compare|list|draw)\b", re.I)


def question_type(text):
    if re.search(r"\b(?:mcq|multiple choice)\b|A[.)].+B[.)].+C[.)].+D[.)]", text, re.I):
        return "mcq"
    if re.search(r"\b(calculate|solve|compute|numerical|evaluate|determine the value)\b", text, re.I) or (
            re.search(r"\b(find|determine)\b", text, re.I) and re.search(r"\d", text)):
        return "numerical"
    if ACTION.search(text) or re.search(r"\b(define|explain|describe|discuss|theory)\b", text, re.I):
        return "theoretical"
    return None


def extract(material):
    header = {"year": None, "subject": None, "exam_type": None, "section": None}
    rows, current, number, stem = [], None, None, ""

    def finish():
        if not current:
            return
        text = current["text"].strip()
        marks = MARKS.search(text)
        if marks:
            current["marks"] = float(next(v for v in marks.groups() if v))
            text = text[:marks.start()].strip()
        if not text:
            return
        current["text"] = text
        current["type"] = question_type(text)
        current["id"] = key(material.id, current["source"], current["number"], current["part"], text)
        rows.append(current)

    content = list(lines(material))
    for index, (raw, source) in enumerate(content):
        line = raw.strip().strip("#* ")
        if re.match(r"^page\s+\d+", line, re.I):
            continue
        # A multi-year booklet can restart numbering at a new exam header.
        if current and YEAR.search(line) and re.match(
                r"^(?:year\s*[:\-]|(?:final|mid[- ]?term|annual|end[- ]?semester)\s+exam)", line, re.I):
            finish()
            current, number, stem = None, None, ""
            header.update(section=None, subject=None, exam_type=None)
        section = SECTION.match(line)
        if section:
            finish()
            current, number, stem = None, None, ""
            header["section"] = section[1].upper()
            continue
        subject = re.match(r"^(?:subject|course|paper)(?: name)?\s*[:\-]\s*(.+)", line, re.I)
        if subject:
            header["subject"] = subject[1].strip()
            continue
        if not current and not QUESTION.match(line) and not ACTION.match(line) and not PART.match(line):
            year = YEAR.search(line)
            exam = re.search(r"\b(mid[- ]?(?:term|sem(?:ester)?)|end[- ]?sem(?:ester)?|"
                             r"final|supplementary|regular|annual|internal|external)\b", line, re.I)
            if year:
                header["year"] = int(year[0])
            if exam:
                header["exam_type"] = exam[0]
            if year or exam or re.match(r"^(?:time|total|instructions?|answer any|attempt any|page)\b", line, re.I):
                continue
        # Split inline lettered parts but preserve a multiple-choice option list.
        if current and PART.match(line) and (current.get("options") or (
                current["text"].endswith("?") and all(
                    re.match(rf"^\(?{label}[.)]", row[0].strip(), re.I)
                    for label, row in zip("abcd", content[index:index + 4]))
                and index + 4 <= len(content))):
            current["text"] += " " + line
            current["options"] = True
            continue
        pieces = [line] if re.search(r"\([cC]\).*\([dD]\)", line) else re.split(r"\s+(?=\([a-z]\)\s+)", line)
        for piece in pieces:
            start = QUESTION.match(piece)
            if start:
                finish()
                current, stem = None, ""
                number = next(g for g in start.groups() if g)
                piece = piece[start.end():]
            part = PART.match(piece)
            if part and current and not current["part"] and not start:
                stem = current["text"].strip()
                current = None
            new = start or part or (number is None and (ACTION.match(piece) or piece.endswith("?")))
            if new:
                finish()
                sub = None
                if part:
                    sub = (part[1] or part[2]).lower()
                    piece = piece[part.end():]
                current = {**header, "number": number, "part": sub, "stem": stem,
                           "text": piece.strip(), "source": source, "marks": None}
            elif current:
                current["text"] += " " + piece
    finish()
    return rows


def vectors(texts, previous):
    """Batch only new phrases, keeping caches private and model-specific."""
    unique = list(dict.fromkeys(texts))
    cache = {t: previous[t] for t in unique if t in previous}
    missing = [t for t in unique if t not in cache]
    if missing and hybrid.MODEL:
        try:
            cache.update(zip(missing, hybrid.embed(rag_engine._get_genai_client, missing, "RETRIEVAL_DOCUMENT")))
        except Exception:
            pass
    return cache


def similarity(a, b):
    return float(np.dot(a, b)) if a and b and len(a) == len(b) else 0


def matches(text, vector, nodes, cache):
    """Keep multiple strong labels. Abstain on tied homonyms or weak semantic hits."""
    cleaned = f" {norm(text)} "
    scores = {}
    for uid, n in nodes.items():
        names = [n["name"], *n["aliases"]]
        if any(len(norm(s)) >= 2 and f" {norm(s)} " in cleaned for s in names):
            scores[uid] = 1.0
        else:
            sim = similarity(vector, cache.get(n["name"]))
            if sim >= 0.76:
                scores[uid] = round(min(sim, 1), 3)
    best = max(scores.values(), default=0)
    if best < .8 or (best < .9 and sum(score > best - .04 for score in scores.values()) > 1):
        return []
    names = Counter(norm(nodes[k]["name"]) for k in scores)
    return [{"id": k, "confidence": score} for k, score in scores.items()
            if score >= max(.8, best - .06) and names[norm(nodes[k]["name"])] == 1]


def prompt(q):
    return (q["stem"] + " " + q["text"]).strip()


def canonical(q):
    # Preserve operators and constants: changing a sign changes a numerical problem.
    return " ".join(prompt(q).casefold().split()).rstrip("?.")


def distinct(questions):
    found = {}
    for question in questions:
        q = dict(question)
        signature = (q["year"] or q["source"]["document_id"], norm(q["subject"] or ""),
                     norm(q["exam_type"] or ""), q["section"], q["number"], q["part"], canonical(q))
        if signature in found:
            found[signature]["copies"].append(q["source"])
        else:
            found[signature] = dict(q, copies=[])
    return list(found.values())


def repeats(questions, cache):
    pairs = []
    texts = [canonical(q) for q in questions]
    vectors = [np.asarray(cache[prompt(q)]) if prompt(q) in cache else None for q in questions]
    for i, q in enumerate(questions):
        a = texts[i]
        matcher = SequenceMatcher(None, "", a)
        for j in range(i):
            other = questions[j]
            b = texts[j]
            matcher.set_seq1(b)
            if a == b:
                kind = "exact"
            elif (min(len(a), len(b)) >= 15 and matcher.real_quick_ratio() >= .85
                  and matcher.quick_ratio() >= .85 and matcher.ratio() >= .85):
                kind = "near"
            elif (vectors[i] is not None and vectors[j] is not None and vectors[i].shape == vectors[j].shape
                  and vectors[i] @ vectors[j] >= .93):
                kind = "possible paraphrase"
            else:
                continue
            pairs.append({"first": other["id"], "second": q["id"], "kind": kind,
                          "across_years": bool(q["year"] and other["year"] and q["year"] != other["year"])})
    return pairs


def summarize(nodes, questions):
    """Each question counts once per ancestor; split known marks over distinct targets."""
    totals = {uid: {"count": 0, "marks": 0, "known_marks": 0, "numerical": 0,
                    "theoretical": 0, "years": Counter()} for uid in nodes}
    sections = defaultdict(lambda: {"count": 0, "marks": 0, "known_marks": 0})
    for q in questions:
        section = sections[q["section"] or "Unknown"]
        section["count"] += 1
        if q["marks"] is not None:
            section["marks"] += q["marks"]
            section["known_marks"] += 1
        paths = {m["id"]: set(ancestors(nodes, m["id"])) for m in q["mappings"]}
        parents = {p for uid, path in paths.items() for p in path if p != uid}
        leaves = [path for uid, path in paths.items() if uid not in parents]
        for uid in set().union(*leaves):
            row = totals[uid]
            row["count"] += 1
            if q["marks"] is not None:
                row["marks"] += q["marks"] * sum(uid in p for p in leaves) / len(leaves)
                row["known_marks"] += 1
            if q["type"] in ("numerical", "theoretical"):
                row[q["type"]] += 1
            if q["year"]:
                row["years"][str(q["year"])] += 1
    for row in [*totals.values(), *sections.values()]:
        row["marks"] = round(row["marks"], 2) if row["known_marks"] else None
    return {"stats": totals, "sections": dict(sections)}
