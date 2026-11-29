"""
RAG Engine for GapFinder AI.

Handles document/image text extraction, chunking, retrieval, and grounded generation.

RETRIEVAL vs GENERATION boundary:
- RETRIEVAL: TF-IDF similarity search over chunks rebuilt from the student's
  stored material (database rows in production, a local JSON cache in
  development). Returns raw source text + metadata (filename, page, section).
- GENERATION: Gemini receives ONLY those chunks as context, is told to use no
  outside knowledge, and must cite sources.
"""

import os
import re
import json
import hashlib
import math
import threading

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from pypdf import PdfReader
try:
    import pdfplumber
except ImportError:
    pdfplumber = None

from docx import Document
from pptx import Presentation

from google import genai
from google.genai import types

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
LOCAL_STORE_DIR = os.environ.get("RAG_STORE_DIR") or os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "rag_store"
)
CHUNK_SIZE = 800  # characters per chunk
CHUNK_OVERLAP = 150
SECTION_PATTERN = re.compile(
    r"(?:^|\n)((?:Chapter|Unit|Module|Section|Topic|Part)\s*[\d.:]+[^\n]*)",
    re.IGNORECASE,
)
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
IMAGE_MIME_TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}
IMAGE_SIGNATURES = {
    ".png": b"\x89PNG\r\n\x1a\n",
    ".jpg": b"\xff\xd8\xff",
    ".jpeg": b"\xff\xd8\xff",
}

# Serverless filesystems are ephemeral, so hosted deployments retrieve directly
# from the rows already stored in Postgres instead of a local cache.
USE_DB_STORE = bool(os.environ.get("DATABASE_URL"))

_genai_client = None
_local_store_locks = {}
_local_store_locks_guard = threading.Lock()


def _local_store_lock(user_id: int):
    with _local_store_locks_guard:
        lock = _local_store_locks.get(user_id)
        if lock is None:
            lock = threading.Lock()
            _local_store_locks[user_id] = lock
        return lock


def _local_store_path(user_id: int) -> str:
    os.makedirs(LOCAL_STORE_DIR, exist_ok=True)
    return os.path.join(LOCAL_STORE_DIR, f"user_{user_id}_store.json")


def _load_local_store(user_id: int) -> list[dict]:
    path = _local_store_path(user_id)
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    return []


def _save_local_store(user_id: int, items: list[dict]):
    path = _local_store_path(user_id)
    tmp_path = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False)
    os.replace(tmp_path, path)


def _get_genai_client():
    global _genai_client
    if _genai_client is None:
        api_key = os.environ.get("GEMINI_API_KEY", "")
        if not api_key or api_key == "your-gemini-api-key-here":
            raise RuntimeError(
                "GEMINI_API_KEY not set. Please set it in your .env file."
            )
        _genai_client = genai.Client(api_key=api_key)
    return _genai_client


# ---------------------------------------------------------------------------
# PDF / Text Extraction
# ---------------------------------------------------------------------------

def extract_text_from_pdf(file_path: str) -> str:
    """Extract text from a PDF using pdfplumber (if available) with pypdf fallback."""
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

    reader = PdfReader(file_path)
    for i, page in enumerate(reader.pages):
        text = page.extract_text() or ""
        if text.strip():
            pages.append(f"[Page {i+1}]\n{text}")
    return "\n\n".join(pages)


def extract_text_from_docx(file_path: str) -> str:
    """Extract paragraphs and table cells from a Word .docx document."""
    document = Document(file_path)
    parts = [paragraph.text.strip() for paragraph in document.paragraphs if paragraph.text.strip()]
    for table in document.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells]
            if any(cells):
                parts.append(" | ".join(cells))
    return "\n\n".join(parts)


def extract_text_from_pptx(file_path: str) -> str:
    """Extract text from slides, using page markers for slide numbers."""
    presentation = Presentation(file_path)
    slides = []
    for number, slide in enumerate(presentation.slides, start=1):
        texts = []
        for shape in slide.shapes:
            if not shape.has_text_frame:
                continue
            text = shape.text_frame.text.strip()
            if text:
                texts.append(text)
        if texts:
            slides.append(f"[Page {number}]\n" + "\n".join(texts))
    return "\n\n".join(slides)


def extract_text_from_image(file_path: str, filename: str) -> str:
    """Transcribe visible text from PNG/JPEG images with Gemini Vision."""
    extension = os.path.splitext(filename)[1].lower()
    mime_type = IMAGE_MIME_TYPES.get(extension)
    if mime_type is None:
        raise ValueError("Only PNG and JPG/JPEG images are supported")

    with open(file_path, "rb") as image_file:
        image_data = image_file.read()
    if not image_data.startswith(IMAGE_SIGNATURES[extension]):
        raise ValueError(f"{filename} is not a valid PNG or JPEG image")

    client = _get_genai_client()
    image_part = types.Part.from_bytes(data=image_data, mime_type=mime_type)
    response = client.models.generate_content(
        model=GEMINI_MODEL,
        contents=[
            "Transcribe all visible text from this image. Preserve headings, lists, and reading order. "
            "Return only the transcribed text. If the image has no readable text, return an empty string.",
            image_part,
        ],
    )
    return (response.text or "").strip()


def extract_text(file_path: str, filename: str) -> str:
    """Dispatch text extraction based on the upload's extension."""
    extension = os.path.splitext(filename)[1].lower()
    if extension == ".pdf":
        return extract_text_from_pdf(file_path)
    if extension == ".docx":
        return extract_text_from_docx(file_path)
    if extension == ".pptx":
        return extract_text_from_pptx(file_path)
    if extension in IMAGE_MIME_TYPES:
        return extract_text_from_image(file_path, filename)

    with open(file_path, "r", encoding="utf-8", errors="ignore") as text_file:
        return text_file.read()


def count_pages(text: str) -> int:
    """Return the page/slide count from extracted markers, with a text fallback."""
    markers = [int(value) for value in re.findall(r"\[Page (\d+)\]", text)]
    if markers:
        return max(markers)
    return max(1, math.ceil(len(text) / 3000))


def count_topics(text: str) -> int:
    """Count unique chapter/unit/section headings detected in extracted text."""
    headings = {match.strip().lower() for match in SECTION_PATTERN.findall(text)}
    return len(headings)


# ---------------------------------------------------------------------------
# Chunking
# ---------------------------------------------------------------------------

def chunk_text(text: str, filename: str, chunk_size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP):
    """Split text into overlapping chunks with metadata."""
    chunks = []
    current_section = "General"
    current_page = "1"
    chunk_section = "General"
    chunk_page = "1"
    paragraphs = re.split(r"\n\s*\n", text)
    current_chunk = ""

    def append_chunk():
        if not current_chunk.strip():
            return
        chunk_id = hashlib.md5(current_chunk.encode()).hexdigest()[:12]
        chunks.append({
            "id": f"{filename}_{chunk_id}",
            "text": current_chunk.strip(),
            "metadata": {
                "filename": filename,
                "page": chunk_page,
                "section": chunk_section,
            },
        })

    for para in paragraphs:
        page_match = re.search(r"\[Page (\d+)\]", para)
        if page_match:
            current_page = page_match.group(1)

        section_match = SECTION_PATTERN.search(para)
        if section_match:
            current_section = section_match.group(1).strip()

        if not current_chunk:
            chunk_page = current_page
            chunk_section = current_section

        if len(current_chunk) + len(para) <= chunk_size:
            current_chunk += "\n\n" + para if current_chunk else para
        else:
            append_chunk()
            overlap_text = current_chunk[-overlap:] if len(current_chunk) > overlap else current_chunk
            current_chunk = overlap_text + "\n\n" + para
            chunk_page = current_page
            chunk_section = current_section

    append_chunk()

    return chunks


# ---------------------------------------------------------------------------
# Storage & Retrieval
# ---------------------------------------------------------------------------

def store_chunks(user_id: int, chunks: list[dict], material_type: str = "notes"):
    """Persist chunks for retrieval.

    With DATABASE_URL the material rows are the source of truth and are chunked
    on demand. Locally, chunks are cached as JSON under api/rag_store/.
    """
    if USE_DB_STORE:
        return len(chunks)

    lock = _local_store_lock(user_id)
    with lock:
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
        if score <= 0:
            continue
        retrieved.append({
            "text": items[idx]["text"],
            "metadata": items[idx]["metadata"],
            "relevance_score": round(score, 3),
        })
    return retrieved


def _db_items(user_id: int, material_type: str = None) -> list[dict]:
    """Rebuild searchable chunks from the material rows stored in the database."""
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
        items = _db_items(user_id, material_type)
    else:
        items = _load_local_store(user_id)
        if material_type:
            items = [it for it in items if it.get("metadata", {}).get("material_type") == material_type]
    return _tfidf_rank(items, query, n_results)


def clear_user_data(user_id: int):
    """Delete all cached chunks for a user."""
    if USE_DB_STORE:
        return
    lock = _local_store_lock(user_id)
    with lock:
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
    client = _get_genai_client()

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

    response = client.models.generate_content(
        model=GEMINI_MODEL,
        contents=full_prompt,
    )
    return response.text


def generate_topic_map(user_id: int, syllabus_text: str) -> list[dict]:
    """Use Gemini to parse syllabus text into structured topics."""
    client = _get_genai_client()

    prompt = f"""Analyze this syllabus and extract a structured topic map.
Return a JSON array where each item has:
- "topic": main topic name
- "subtopics": array of subtopic strings
- "description": brief description of what this topic covers

ONLY extract topics that are explicitly mentioned in the syllabus below.
Return ONLY valid JSON, no markdown fences or extra text.

SYLLABUS:
{syllabus_text[:8000]}"""

    response = client.models.generate_content(
        model=GEMINI_MODEL,
        contents=prompt,
    )
    text = response.text.strip()

    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)

    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return [{"topic": "Could not parse syllabus", "subtopics": [], "description": text[:200]}]


def count_exam_frequency(user_id: int, topics: list[str]) -> dict[str, int]:
    """Count how often each topic appears in past paper chunks."""
    freq = {}
    for topic in topics:
        results = retrieve(user_id, topic, n_results=10, material_type="past_paper")
        freq[topic] = sum(1 for r in results if r["relevance_score"] > 0.3)
    return freq
