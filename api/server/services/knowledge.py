"""Material-derived knowledge snapshots; student performance stays in TopicScore."""
from collections import defaultdict
from copy import deepcopy

from server.models import db, KnowledgeMap, Material, TopicMap
from . import exams, hybrid, rag_engine, syllabus


def learning(nodes):
    parents = {n["parent"] for n in nodes.values()}
    return {k: n for k, n in nodes.items()
            if n["kind"] in ("topic", "subtopic", "concept") or (k not in parents and n["kind"] != "subject")}


def legacy(rows):
    roots = {r.topic_name: syllabus.key("legacy", r.id) for r in rows if not r.parent_topic}
    return [{"id": syllabus.key("legacy", r.id), "name": r.topic_name,
             "kind": "subtopic" if r.parent_topic else "topic", "parent": roots.get(r.parent_topic),
             "requires": [], "sources": []} for r in rows]


def project(owner, nodes, stats):
    """Maintain the flat compatibility view consumed by quizzes and reports."""
    rows = {(r.topic_name, r.parent_topic): r for r in TopicMap.query.filter_by(user_id=owner)}
    target = {}
    leaves = learning(nodes)
    for uid, n in leaves.items():
        parent = next((nodes[k]["name"] for k in syllabus.ancestors(nodes, n["parent"]) if k in leaves), None)
        pair = (n["name"], parent)
        row = target.get(pair) or rows.pop(pair, None)
        if not row:
            row = TopicMap(user_id=owner, topic_name=n["name"], parent_topic=parent)
            db.session.add(row)
        target[pair] = row
        row.exam_frequency = stats[uid]["count"]
        row.source_material_id = n["sources"][0]["document_id"] if n["sources"] else None
    for row in rows.values():
        db.session.delete(row)


def refresh(owner, *, rebuild=False, correction=None):
    snapshot = db.session.get(KnowledgeMap, owner)
    old = snapshot.data if snapshot else {}
    edits = deepcopy(old.get("edits", {}))
    manual = deepcopy(old.get("manual", {}))
    if correction:
        validate(old, correction, edits, manual)
    materials = Material.query.filter_by(user_id=owner).order_by(Material.id).all()
    parsed, lessons, papers, passages = {}, [], [], []
    for m in materials:
        if m.material_type in ("notes", "textbook"):
            passages.extend(m.search_index.chunks if m.search_index else rag_engine.legacy_chunks(m))
            continue
        mid = str(m.id)
        record = old.get("parsed", {}).get(mid)
        if not record or rebuild:
            if m.material_type == "syllabus":
                rows, offline = syllabus.extract(m)
                record = {"nodes": rows, "offline": offline}
            elif m.material_type == "past_paper":
                record = {"questions": exams.extract(m)}
            else:
                continue
        parsed[mid] = record
        if "nodes" in record:
            lessons.append(record["nodes"])
        papers.extend(record.get("questions", []))

    if rebuild and lessons and not any(lessons):
        raise ValueError("No supported syllabus headings found")
    if not lessons and not old:
        rows = TopicMap.query.filter_by(user_id=owner).all()
        if not rows and not papers:
            return None
        fallback = legacy(rows)
    else:
        fallback = old.get("legacy", []) if not lessons else []
    nodes, redirects = syllabus.combine(lessons or [fallback], edits)
    targets = learning(nodes)
    questions = exams.distinct(papers)
    texts = [n["name"] for n in targets.values()] + [exams.prompt(q) for q in questions]
    previous = old.get("vectors", {}) if old.get("model") == hybrid.MODEL else {}
    cache = exams.vectors(texts, previous)
    for q in questions:
        if q["id"] in manual:
            selected = {redirects.get(k, k) for k in manual[q["id"]]}
            q["mappings"] = [{"id": k, "confidence": None} for k in sorted(selected) if k in targets]
            q["manual"] = True
        else:
            candidates = targets
            if q["subject"]:
                candidates = {k: n for k, n in targets.items() if all(
                    nodes[p]["kind"] != "subject" or syllabus.norm(nodes[p]["name"]) == syllabus.norm(q["subject"])
                    for p in syllabus.ancestors(nodes, k))}
            text = exams.prompt(q)
            q["mappings"] = exams.matches(text, cache.get(text), candidates, cache)
            q["manual"] = False

    support = defaultdict(dict)
    for chunk in passages:
        meta = chunk["metadata"]
        vector = chunk.get("vector") if meta.get("embedding_model") == hybrid.MODEL else None
        for match in exams.matches(chunk["text"], vector, targets, cache):
            for uid in syllabus.ancestors(nodes, match["id"]):
                support[uid][chunk["hash"]] = meta
    for uid, n in nodes.items():
        n["passages"] = list(support[uid].values())
        n["material_status"] = ("missing" if not n["passages"] else
                                "limited" if len(n["passages"]) == 1 else "available")
        n["mappable"] = uid in targets
    summary = exams.summarize(nodes, questions)
    active = {n["id"] for group in lessons or [fallback] for n in group}
    data = {"nodes": nodes, "questions": questions, "parsed": parsed,
            "edits": {k: v for k, v in edits.items() if k in active},
            "manual": {q["id"]: manual[q["id"]] for q in questions if q["id"] in manual},
            "legacy": fallback, "model": hybrid.MODEL, "vectors": cache,
            "repeats": exams.repeats(questions, cache), **summary}
    if not snapshot:
        snapshot = KnowledgeMap(user_id=owner)
        db.session.add(snapshot)
    snapshot.data = data
    project(owner, nodes, data["stats"])
    db.session.flush()
    return snapshot


def validate(old, correction, edits, manual):
    nodes = old.get("nodes", {})
    uid = correction.get("id")
    if not isinstance(uid, str):
        raise ValueError("Select an item to edit")
    if "topics" in correction:
        selection = correction["topics"]
        if not any(q["id"] == uid for q in old.get("questions", [])):
            raise ValueError("Unknown question")
        if not isinstance(selection, list) or not all(
                isinstance(k, str) and k in nodes and nodes[k]["mappable"] for k in selection):
            raise ValueError("Unknown topic")
        manual[uid] = list(dict.fromkeys(selection))
        return
    if uid not in nodes:
        raise ValueError("Unknown node")
    change = edits.setdefault(uid, {})
    if "merge" in correction:
        other = correction["merge"]
        if (not isinstance(other, str) or other not in nodes or other == uid
                or nodes[other]["kind"] != nodes[uid]["kind"]):
            raise ValueError("Select another item of the same kind")
        change["merge"] = other
        return
    name = correction.get("name", nodes[uid]["name"])
    parent = correction.get("parent", nodes[uid]["parent"])
    kind = correction.get("kind", nodes[uid]["kind"])
    if not isinstance(name, str) or not name.isprintable() or not syllabus.norm(name) or len(name) > 255:
        raise ValueError("Provide a name of up to 255 characters")
    if parent is not None and (not isinstance(parent, str) or parent not in nodes):
        raise ValueError("Unknown parent")
    if kind not in syllabus.KINDS:
        raise ValueError("Unknown level")
    change.update(name=name.strip(), parent=parent, kind=kind)


def view(snapshot, report):
    if not snapshot:
        return {}
    data = snapshot.data
    by_name = {syllabus.norm(r["topic"]): r for r in report}
    # Historic attempts use names, not hierarchy IDs. Never assign a single
    # topic's performance to multiple identically named branches.
    owners = defaultdict(set)
    for uid, n in data["nodes"].items():
        for name in [n["name"], *n["aliases"]]:
            owners[syllabus.norm(name)].add(uid)
    hierarchy = []
    for uid, n in data["nodes"].items():
        labels = dict.fromkeys(syllabus.norm(s) for s in [n["name"], *n["aliases"]])
        evidence = [by_name.get(label) for label in labels if len(owners[label]) == 1]
        evidence = [r for r in evidence if r and r["assessment_attempts"]]
        stats = data["stats"][uid]
        hierarchy.append({**n, **stats, "examFrequency": stats["count"],
                          "attempts": sum(r["assessment_attempts"] for r in evidence),
                          "answered": sum(r["answered"] + r["historical_questions"] for r in evidence),
                          "status": evidence[0]["status"] if evidence else "unassessed",
                          "mastery": evidence[0]["score_percent"] if evidence else None})
    return {"hierarchy": hierarchy, "questions": data["questions"], "sections": data["sections"],
            "repeats": data["repeats"], "revision": snapshot.revision,
            "unparsed_papers": [int(k) for k, v in data["parsed"].items() if v.get("questions") == []]}
