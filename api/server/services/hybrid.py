"""Persist sparse term counts and optional dense vectors with each chunk."""
from collections import Counter
import hashlib
import math
import os
import re

import numpy as np


MODEL = os.getenv("RAG_EMBEDDING_MODEL", "gemini-embedding-001").strip()
VERSION = 1
BATCH = 32
DEPTH = max(1, int(os.getenv("RAG_CANDIDATES", "24")))
K = max(1, int(os.getenv("RAG_RRF_K", "60")))
KEYWORD_MIN = float(os.getenv("RAG_KEYWORD_MIN", "0.02"))
SEMANTIC_MIN = float(os.getenv("RAG_SEMANTIC_MIN", "0.65"))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def terms(text):
    return Counter(re.findall(r"\w+", text.casefold()))


def embed(client_factory, texts, task):
    """Reject incomplete or invalid batches rather than misaligning vectors."""
    client = client_factory()
    for start in range(0, len(texts), BATCH):
        batch = texts[start:start + BATCH]
        response = client.models.embed_content(
            model=MODEL, contents=batch,
            config={"task_type": task, "output_dimensionality": 768},
        )
        vectors = np.asarray([e.values for e in response.embeddings], dtype=float)
        if vectors.ndim != 2 or len(vectors) != len(batch) or not np.isfinite(vectors).all():
            raise ValueError("Invalid embeddings")
        norms = np.linalg.norm(vectors, axis=1)
        if not norms.all():
            raise ValueError("Empty embedding")
        yield from (vectors / norms[:, None]).round(7).tolist()


def prepare(chunks, existing, client_factory):
    # Caller supplies only this owner's stored chunks.
    needed = {c["hash"] for c in chunks}
    cache = {c["hash"]: c["vector"] for c in existing
             if c["hash"] in needed and c.get("vector") and c["metadata"].get("embedding_model") == MODEL}
    missing = {}
    for chunk in chunks:
        chunk["terms"] = dict(terms(chunk["text"]))
        if chunk["hash"] not in cache:
            missing[chunk["hash"]] = chunk["text"]
    if MODEL and missing:
        try:
            vectors = embed(client_factory, list(missing.values()), "RETRIEVAL_DOCUMENT")
            cache.update(zip(missing, vectors))
        except Exception:
            # Keep complete batches, never log provider errors containing input.
            pass
    for chunk in chunks:
        chunk.pop("vector", None)
        chunk["metadata"]["embedding_model"] = None
        if chunk["hash"] in cache:
            chunk["vector"] = cache[chunk["hash"]]
            chunk["metadata"]["embedding_model"] = MODEL
    return sum("vector" in chunk for chunk in chunks)


def lexical(items, query):
    """TF-IDF cosine; derive IDF from the live, owner-filtered corpus."""
    counts = [c["terms"] if "terms" in c else terms(c["text"]) for c in items]
    df = Counter(token for row in counts for token in row)
    idf = {t: 1 + math.log((len(items) + 1) / (n + 1)) for t, n in df.items()}

    def unit(row):
        weights = {t: n * idf[t] for t, n in row.items() if t in idf}
        norm = math.sqrt(sum(v*v for v in weights.values())) or 1
        return {t: v / norm for t, v in weights.items()}

    q = unit(terms(query))
    for i, row in enumerate(counts):
        if not q.keys().isdisjoint(row):
            doc = unit(row)
            yield i, sum(v * doc.get(t, 0) for t, v in q.items())


def rank(items, query, limit, client_factory=None):
    unique = {}
    for c in items:
        key = c.get("hash") or digest(c["text"].encode())
        if key not in unique or c["metadata"].get("embedding_model") == MODEL:
            unique[key] = c
    items = list(unique.values())
    if not items or not query.strip() or limit < 1:
        return []
    sparse = {i: v for i, v in lexical(items, query) if v >= KEYWORD_MIN}
    dense = {}
    candidates = [(i, c["vector"]) for i, c in enumerate(items)
                  if "vector" in c and c["metadata"].get("embedding_model") == MODEL]
    if client_factory and MODEL and candidates:
        try:
            q = next(embed(client_factory, [query], "RETRIEVAL_QUERY"))
            for i, vec in candidates:
                if len(vec) == len(q):
                    score = float(np.dot(vec, q))
                    if score >= SEMANTIC_MIN:
                        dense[i] = score
        except Exception:
            dense.clear()
    fused = Counter()
    for scores in (sparse, dense):
        order = sorted(scores, key=scores.get, reverse=True)[:max(limit, DEPTH)]
        for pos, idx in enumerate(order, 1):
            fused[idx] += 1 / (K + pos)
    return [{
        "text": items[i]["text"], "metadata": items[i]["metadata"],
        "relevance_score": round(min(1, max(sparse.get(i, 0), dense.get(i, 0))), 3),
        "rrf_score": value,
    } for i, value in fused.most_common(limit)]
