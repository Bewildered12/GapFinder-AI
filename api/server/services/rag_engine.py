"""
RAG Engine for GapFinder AI.

Handles: PDF extraction, text chunking, embedding, vector storage (ChromaDB),
and retrieval with citations.

RETRIEVAL vs GENERATION boundary:
- RETRIEVAL: ChromaDB similarity search over student's uploaded chunks.
  Returns raw source text + metadata (filename, page, section).
- GENERATION: Gemini LLM receives ONLY retrieved chunks as context.
  It is prompted to use ONLY provided context and cite sources.
  No model memory / world knowledge is allowed in outputs.
"""

import os
import re
import json
import hashlib
from typing import Optional

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

try:
    import chromadb
except ImportError:
    chromadb = None

# PDF extraction
import PyPDF2
try:
    import pdfplumber
except ImportError:
    pdfplumber = None

# LLM
import google.generativeai as genai

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
CHROMA_DIR = os.environ.get(
    "CHROMA_DIR",
    os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "chroma_data"),
)
CHUNK_SIZE = 800  # characters per chunk
CHUNK_OVERLAP = 150
GEMINI_MODEL = "gemini-3.5-flash-lite"

# On hosted deployments (e.g. Vercel) the serverless filesystem is ephemeral,
# so retrieval runs against the rows already stored in Postgres instead.
USE_DB_STORE = bool(os.environ.get("DATABASE_URL"))

_client = None
_genai_configured = False


def _get_chroma_client():
    global _client
    if chromadb is None or USE_DB_STORE:
        return None
    if _client is None:
        os.makedirs(CHROMA_DIR, exist_ok=True)
        _client = chromadb.PersistentClient(path=CHROMA_DIR)
    return _client


def _local_store_path(user_id: int) -> str:
    os.makedirs(CHROMA_DIR, exist_ok=True)
    return os.path.join(CHROMA_DIR, f"user_{user_id}_store.json")


def _load_local_store(user_id: int) -> list[dict]:
    path = _local_store_path(user_id)
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    return []


def _save_local_store(user_id: int, items: list[dict]):
    path = _local_store_path(user_id)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False)


def _ensure_genai():
    global _genai_configured
    if not _genai_configured:
        api_key = os.environ.get("GEMINI_API_KEY", "")
        if api_key and api_key != "your-gemini-api-key-here":
            genai.configure(api_key=api_key)
            _genai_configured = True
        else:
            raise RuntimeError(
                "GEMINI_API_KEY not set. Please set it in your .env file."
            )


def _collection_name(user_id: int) -> str:
    return f"user_{user_id}_materials"


# ---------------------------------------------------------------------------
# PDF / Text Extraction
# ---------------------------------------------------------------------------

def extract_text_from_pdf(file_path: str) -> str:
    """Extract text from a PDF using pdfplumber (if available) with PyPDF2 fallback."""
    pages = []
    if pdfplumber is not None:
        try:
            with pdfplumber.open(file_path) as pdf:
                for i, page in enumerate(pdf.pages):
                    text = page.extract_text() or ""
                    if text.strip():
                        pages.append(f"[Page {i+1}]\n{text}")
            if pages:
                return "\n\n".join(pages)
        except Exception:
            pages = []

    with open(file_path, "rb") as f:
        reader = PyPDF2.PdfReader(f)
        for i, page in enumerate(reader.pages):
            text = page.extract_text() or ""
            if text.strip():
                pages.append(f"[Page {i+1}]\n{text}")
    return "\n\n".join(pages)


# ---------------------------------------------------------------------------
# Chunking
# ---------------------------------------------------------------------------

def chunk_text(text: str, filename: str, chunk_size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP):
    """Split text into overlapping chunks with metadata."""
    # Try to detect sections/chapters
    section_pattern = re.compile(
        r"(?:^|\n)((?:Chapter|Unit|Module|Section|Topic|Part)\s*[\d.:]+[^\n]*)",
        re.IGNORECASE,
    )

    chunks = []
    current_section = "General"

    # Split into paragraphs first
    paragraphs = re.split(r"\n\s*\n", text)
    current_chunk = ""
    current_page = "1"

    for para in paragraphs:
        # Track page numbers
        page_match = re.search(r"\[Page (\d+)\]", para)
        if page_match:
            current_page = page_match.group(1)

        # Track section headers
        section_match = section_pattern.search(para)
        if section_match:
            current_section = section_match.group(1).strip()

        if len(current_chunk) + len(para) <= chunk_size:
            current_chunk += "\n\n" + para if current_chunk else para
        else:
            if current_chunk.strip():
                chunk_id = hashlib.md5(current_chunk.encode()).hexdigest()[:12]
                chunks.append({
                    "id": f"{filename}_{chunk_id}",
                    "text": current_chunk.strip(),
                    "metadata": {
                        "filename": filename,
                        "page": current_page,
                        "section": current_section,
                    },
                })
            # Start new chunk with overlap
            overlap_text = current_chunk[-overlap:] if len(current_chunk) > overlap else current_chunk
            current_chunk = overlap_text + "\n\n" + para

    # Last chunk
    if current_chunk.strip():
        chunk_id = hashlib.md5(current_chunk.encode()).hexdigest()[:12]
        chunks.append({
            "id": f"{filename}_{chunk_id}",
            "text": current_chunk.strip(),
            "metadata": {
                "filename": filename,
                "page": current_page,
                "section": current_section,
            },
        })

    return chunks


# ---------------------------------------------------------------------------
# Embedding & Storage
# ---------------------------------------------------------------------------

def store_chunks(user_id: int, chunks: list[dict], material_type: str = "notes"):
    """Embed and store chunks in ChromaDB (or local vector store fallback) for a user."""
    if USE_DB_STORE:
        # Full material text is already persisted in the Material row. Retrieval
        # chunks it on demand, so no separate vector files are needed.
        return len(chunks)

    client = _get_chroma_client()
    if client is not None:
        collection = client.get_or_create_collection(
            name=_collection_name(user_id),
            metadata={"hnsw:space": "cosine"},
        )

        ids = []
        documents = []
        metadatas = []

        for chunk in chunks:
            ids.append(chunk["id"])
            documents.append(chunk["text"])
            meta = chunk["metadata"].copy()
            meta["material_type"] = material_type
            metadatas.append(meta)

        if ids:
            collection.upsert(ids=ids, documents=documents, metadatas=metadatas)

        return len(ids)

    # Local persistent JSON store fallback
    existing = {item["id"]: item for item in _load_local_store(user_id)}
    for chunk in chunks:
        meta = chunk["metadata"].copy()
        meta["material_type"] = material_type
        existing[chunk["id"]] = {
            "id": chunk["id"],
            "text": chunk["text"],
            "metadata": meta,
        }
    _save_local_store(user_id, list(existing.values()))
    return len(chunks)


def _tfidf_rank(items: list[dict], query: str, n_results: int) -> list[dict]:
    """Rank stored chunks against a query with TF-IDF cosine similarity."""
    if not items:
        return []

    texts = [it["text"] for it in items]
    vectorizer = TfidfVectorizer(stop_words="english")
    tfidf_matrix = vectorizer.fit_transform(texts + [query])
    sims = cosine_similarity(tfidf_matrix[-1], tfidf_matrix[:-1]).flatten()

    top_indices = np.argsort(sims)[::-1][:n_results]
    retrieved = []
    for idx in top_indices:
        score = float(sims[idx])
        if score > 0 or len(retrieved) < min(n_results, len(items)):
            retrieved.append({
                "text": items[idx]["text"],
                "metadata": items[idx]["metadata"],
                "relevance_score": round(score, 3),
            })
    return retrieved


def _db_items(user_id: int, material_type: str = None) -> list[dict]:
    """Rebuild searchable chunks from the material rows stored in Postgres."""
    from server.models import Material

    rows = Material.query.filter_by(user_id=user_id).all()
    if material_type:
        rows = [row for row in rows if row.material_type == material_type]

    items = []
    for row in rows:
        for chunk in chunk_text(row.content_text or "", row.filename):
            meta = chunk["metadata"].copy()
            meta["material_type"] = row.material_type
            items.append({
                "id": chunk["id"],
                "text": chunk["text"],
                "metadata": meta,
            })
    return items


def retrieve(user_id: int, query: str, n_results: int = 5, material_type: str = None) -> list[dict]:
    """
    RETRIEVAL step: search the student's uploaded material.
    Returns list of {text, metadata} dicts — no generation here.
    """
    if USE_DB_STORE:
        return _tfidf_rank(_db_items(user_id, material_type), query, n_results)

    client = _get_chroma_client()
    if client is not None:
        try:
            collection = client.get_collection(name=_collection_name(user_id))
        except Exception:
            return []

        where_filter = None
        if material_type:
            where_filter = {"material_type": material_type}

        results = collection.query(
            query_texts=[query],
            n_results=n_results,
            where=where_filter,
            include=["documents", "metadatas", "distances"],
        )

        retrieved = []
        if results and results["documents"]:
            for doc, meta, dist in zip(
                results["documents"][0],
                results["metadatas"][0],
                results["distances"][0],
            ):
                retrieved.append({
                    "text": doc,
                    "metadata": meta,
                    "relevance_score": round(1 - dist, 3),
                })

        return retrieved

    # Local TF-IDF cosine similarity fallback
    items = _load_local_store(user_id)
    if material_type:
        items = [it for it in items if it.get("metadata", {}).get("material_type") == material_type]
    return _tfidf_rank(items, query, n_results)


def clear_user_data(user_id: int):
    """Delete all stored chunks for a user."""
    if USE_DB_STORE:
        return

    client = _get_chroma_client()
    if client is not None:
        try:
            client.delete_collection(name=_collection_name(user_id))
        except Exception:
            pass
    path = _local_store_path(user_id)
    if os.path.exists(path):
        os.remove(path)


# ---------------------------------------------------------------------------
# GENERATION with retrieved context (RAG)
# ---------------------------------------------------------------------------

def generate_with_context(
    prompt: str,
    retrieved_chunks: list[dict],
    system_instruction: str = "",
) -> str:
    """
    GENERATION step: send retrieved chunks + prompt to Gemini.
    The model is strictly instructed to use ONLY the provided context.
    """
    _ensure_genai()

    # Build context block with citations
    context_parts = []
    for i, chunk in enumerate(retrieved_chunks, 1):
        meta = chunk["metadata"]
        citation = f"[Source {i}: {meta.get('filename', '?')}, Page {meta.get('page', '?')}, Section: {meta.get('section', '?')}]"
        context_parts.append(f"{citation}\n{chunk['text']}")

    context_block = "\n\n---\n\n".join(context_parts)

    full_prompt = f"""You are a study assistant. You must answer ONLY using the provided source material below.
Do NOT use any outside knowledge. If the answer is not in the sources, say "This is not covered in your uploaded material."
Always cite your sources using the [Source N] labels.

{system_instruction}

=== SOURCE MATERIAL (from student's uploads) ===
{context_block}
=== END SOURCE MATERIAL ===

{prompt}"""

    model = genai.GenerativeModel(GEMINI_MODEL)
    response = model.generate_content(full_prompt)
    return response.text


def generate_topic_map(user_id: int, syllabus_text: str) -> list[dict]:
    """Use Gemini to parse syllabus text into structured topics."""
    _ensure_genai()

    prompt = f"""Analyze this syllabus and extract a structured topic map.
Return a JSON array where each item has:
- "topic": main topic name
- "subtopics": array of subtopic strings
- "description": brief description of what this topic covers

ONLY extract topics that are explicitly mentioned in the syllabus below.
Return ONLY valid JSON, no markdown fences or extra text.

SYLLABUS:
{syllabus_text[:8000]}"""

    model = genai.GenerativeModel(GEMINI_MODEL)
    response = model.generate_content(prompt)
    text = response.text.strip()

    # Clean up markdown fences if present
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)

    import json
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return [{"topic": "Could not parse syllabus", "subtopics": [], "description": text[:200]}]


def count_exam_frequency(user_id: int, topics: list[str]) -> dict[str, int]:
    """Count how often each topic appears in past paper chunks."""
    freq = {}
    for topic in topics:
        results = retrieve(user_id, topic, n_results=10, material_type="past_paper")
        # Count results with reasonable relevance
        count = sum(1 for r in results if r["relevance_score"] > 0.3)
        freq[topic] = count
    return freq
