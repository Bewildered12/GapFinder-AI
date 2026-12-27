"""Extract only labels present in syllabus lines, maintaining hierarchy across batches."""
import json
import re
import unicodedata
from collections import defaultdict

from . import hybrid, rag_engine

KINDS = ("subject", "module", "chapter", "topic", "subtopic", "concept")
LABEL = re.compile(
    r"^(subject|course|module|unit|chapter|topic|sub[- ]?topic|concept)s?\b"
    r"(?:\s+(?:\d+(?:\.\d+)*|[ivxlcdm]+)\b)?\s*[:.|\-–—]?\s*(.*)$", re.I)
PREREQ = re.compile(r"^(?:prerequisites?|pre-requisites?|requires)\s*[:\-]\s*(.+)", re.I)


def norm(text):
    text = unicodedata.normalize("NFKC", text).casefold().replace("’", "'")
    return " ".join(re.findall(r"[\w]+|[+#]", text.replace("'", "")))


def key(*parts):
    return hybrid.digest(json.dumps(parts, ensure_ascii=False).encode())[:24]


def pages(material):
    """Use original extracted order, not overlapping retrieval windows."""
    text = material.content_text
    if material.filename.lower().endswith((".pdf", ".pptx")):
        parts = re.split(r"(?m)^\[Page (\d+)\]\s*$", text)
        if parts[0].strip():
            yield None, parts[0]
        for i in range(1, len(parts), 2):
            yield parts[i], parts[i + 1]
    else:
        yield None, text


def lines(material):
    for page, text in pages(material):
        for line, raw in enumerate(text.splitlines(), 1):
            if raw.strip():
                yield raw.rstrip(), {"document_id": material.id, "filename": material.filename,
                                     "page": page, "line": line}


def batches(rows, size=6000):
    batch, length = [], 0
    for raw, ref in rows:
        for start in range(0, len(raw), size):
            line = raw[start:start + size]
            if batch and length + len(line) > size:
                yield batch
                batch, length = [], 0
            batch.append((line, ref))
            length += len(line)
    if batch:
        yield batch


def hints(batch):
    """Allow the model to select verbatim spans, never to author topic names."""
    prompt = ("Extract syllabus headings and learning items in order. Return only a JSON array "
              "of {line: zero-based integer, kind: subject/module/chapter/topic/subtopic/concept, "
              "name: exact contiguous words from that line}. Exclude instructions, assessments, "
              "references and administrative text. Input lines:\n")
    result = rag_engine._get_genai_client().models.generate_content(
        model=rag_engine.GEMINI_MODEL,
        contents=prompt + json.dumps([text for text, _ in batch], ensure_ascii=False))
    items = json.loads(re.sub(r"^```(?:json)?\s*|\s*```$", "", result.text.strip()))
    found = defaultdict(list)
    for item in items:
        if not isinstance(item, dict):
            continue
        i, kind, name = item.get("line"), item.get("kind"), item.get("name")
        if (type(i) is int and 0 <= i < len(batch) and kind in KINDS and
                isinstance(name, str) and name.strip() and name.casefold() in batch[i][0].casefold()):
            found[i].append((kind, name.strip()))
    return found


def labels(raw):
    line = raw.strip()
    heading = re.match(r"^(#{1,6})\s+", line)
    bullet = re.match(r"^(?:[-•*]|\d+[.)])\s+", line)
    line = re.sub(r"^(?:#{1,6}|[-•*]|\d+[.)])\s+", "", line).strip("* ")
    match = LABEL.match(line)
    if match:
        kind = re.sub("[- ]", "", match[1].lower())
        kind = {"course": "subject", "unit": "module"}.get(kind, kind)
        name = match[2].strip()
        if kind in ("module", "chapter"):
            # Keep numbering so distinct modules with similar labels stay distinct.
            prefix, _, rest = line.partition(":")
            if rest and re.search(r"[,;|]", rest):
                return [(kind, prefix.strip()), *[("topic", s.strip()) for s in re.split(r"[,;|]", rest)]]
            return [(kind, line)]
        return [(kind, n.strip()) for n in re.split(r"[,;|]", name) if n.strip()]
    if heading:
        return [(KINDS[len(heading[1]) - 1], line)]
    if bullet or re.match(r"^\d+(?:\.\d+)+\s+", line):
        level = min(2, (len(raw.expandtabs(2)) - len(raw.expandtabs(2).lstrip())) // 2)
        return [(KINDS[3 + level], re.sub(r"^\d+(?:\.\d+)+\s+", "", line))]
    return []


def extract(material):
    nodes, path, last = {}, {}, None
    offline = False
    for batch in batches(lines(material)):
        extra = {}
        if not offline:
            try:
                extra = hints(batch)
            except Exception:
                offline = True
        for i, (raw, ref) in enumerate(batch):
            prereq = PREREQ.match(raw.strip())
            if prereq and last:
                nodes[last]["requires"].extend(map(norm, re.split(r"[,;]", prereq[1])))
                continue
            items = labels(raw) or extra.get(i, [])
            if not items and not re.search(
                    r"^(?:syllabus|credits?|hours?|marks?|references?|objectives?|assessment|outcomes?|"
                    r"ignore|instructions?|textbooks?|total|prerequisites?)\b|[.?!]$", raw.strip(), re.I):
                items = [("topic", s.strip()) for s in re.split(r"[,;|]", raw) if len(s.split()) <= 12]
            for kind, name in items:
                priority = re.search(r"\s*[\[(](?:important|core|required|compulsory|high priority)[\])]\s*$", name, re.I)
                if priority:
                    name = name[:priority.start()].strip()
                if not norm(name) or len(name) > 255:
                    continue
                depth = KINDS.index(kind)
                path = {d: v for d, v in path.items() if d < depth}
                parent = path[max(path)] if path else None
                uid = key(parent, kind, norm(name))
                node = nodes.setdefault(uid, {"id": uid, "parent": parent, "name": name,
                                               "kind": kind, "sources": [], "requires": []})
                if priority:
                    node["importance"] = "High"
                if ref not in node["sources"]:
                    node["sources"].append(ref)
                path[depth] = last = uid
    return list(nodes.values()), offline


def ancestors(nodes, uid):
    seen = set()
    while uid in nodes and uid not in seen:
        yield uid
        seen.add(uid)
        uid = nodes[uid]["parent"]


def combine(groups, edits):
    nodes = {}
    for group in groups:
        for row in group:
            n = nodes.setdefault(row["id"], {**row, "sources": [], "requires": [], "aliases": []})
            n["sources"].extend(row["sources"])
            n["requires"].extend(row["requires"])
            if row.get("importance"):
                n["importance"] = row["importance"]
    redirects = {}
    for uid, change in edits.items():
        if uid not in nodes:
            continue
        n = nodes[uid]
        if "name" in change and n["name"] != change["name"]:
            n["aliases"].append(n["name"])
            n["name"] = change["name"]
        if "parent" in change and (change["parent"] is None or change["parent"] in nodes):
            n["parent"] = change["parent"]
        if "kind" in change:
            n["kind"] = change["kind"]
        if change.get("merge") in nodes:
            redirects[uid] = change["merge"]

    for uid in redirects:
        target, visited = redirects[uid], {uid}
        while target in redirects:
            if target in visited:
                raise ValueError("Circular merge")
            visited.add(target)
            target = redirects[target]
        redirects[uid] = target
        src, dst = nodes[uid], nodes[target]
        dst["aliases"].extend([src["name"], *src["aliases"]])
        dst["sources"].extend(src["sources"])
        dst["requires"].extend(src["requires"])
        if src.get("importance"):
            dst["importance"] = src["importance"]
    for uid in redirects:
        del nodes[uid]
    lookup = defaultdict(set)
    for uid, n in nodes.items():
        parent = n["parent"] = redirects.get(n["parent"], n["parent"])
        if parent and KINDS.index(nodes[parent]["kind"]) >= KINDS.index(n["kind"]):
            raise ValueError("Parent must be higher in the hierarchy")
        for name in [n["name"], *n["aliases"]]:
            lookup[norm(name)].add(uid)
    for uid, n in nodes.items():
        refs = set()
        for name in n.pop("requires"):
            matches = lookup[name] - {uid}
            if len(matches) == 1:
                refs.update(matches)
        n["prerequisites"] = sorted(refs)
    return nodes, redirects
