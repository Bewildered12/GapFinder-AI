from types import SimpleNamespace

from server.services import rag_engine
from server.services.rag_engine import chunk_text


def test_chunk_text_keeps_source_metadata():
    text = (
        "Chapter 1: Algebra\n\n"
        "[Page 1]\nVariables and expressions.\n\n"
        "Chapter 2: Geometry\n\n"
        "[Page 2]\nAngles and triangles."
    )

    chunks = chunk_text(text, "syllabus.txt", chunk_size=400, overlap=20)

    assert chunks
    assert all(chunk["metadata"]["filename"] == "syllabus.txt" for chunk in chunks)
    assert chunks[0]["metadata"]["section"].startswith("Chapter 1")
    assert chunks[0]["metadata"]["page"] == "1"

    split_chunks = chunk_text(text, "syllabus.txt", chunk_size=80, overlap=10)

    assert any(chunk["metadata"]["page"] == "2" for chunk in split_chunks)
    assert any(chunk["metadata"]["section"].startswith("Chapter 2") for chunk in split_chunks)


def test_chunk_text_uses_overlap_between_chunks():
    text = ("A" * 100) + "\n\n" + ("B" * 100)

    chunks = chunk_text(text, "notes.txt", chunk_size=120, overlap=20)

    assert len(chunks) == 2
    assert chunks[0]["text"][-20:] in chunks[1]["text"]


def test_chunk_text_returns_nothing_for_empty_input():
    assert chunk_text("", "empty.txt") == []
    assert chunk_text("   \n\n", "empty.txt") == []


def test_store_retrieve_and_clear_local_cache(local_rag):
    chunks = chunk_text(
        "Photosynthesis converts light into chemical energy. "
        "Chlorophyll absorbs sunlight in plant cells.",
        "biology.txt",
    )
    local_rag.store_chunks(7, chunks, material_type="notes")

    results = local_rag.retrieve(7, "How do plants convert light?", n_results=2)

    assert results
    assert results[0]["metadata"]["filename"] == "biology.txt"
    assert results[0]["metadata"]["material_type"] == "notes"
    assert 0 <= results[0]["relevance_score"] <= 1

    local_rag.clear_user_data(7)

    assert local_rag.retrieve(7, "How do plants convert light?") == []


def test_retrieve_filters_by_material_type(local_rag):
    notes = chunk_text("Lecture notes about mitosis and cell division.", "notes.txt")
    papers = chunk_text("Past paper question about mitosis in plant cells.", "paper.txt")
    local_rag.store_chunks(7, notes, material_type="notes")
    local_rag.store_chunks(7, papers, material_type="past_paper")

    results = local_rag.retrieve(7, "mitosis", material_type="past_paper")

    assert results
    assert all(item["metadata"]["material_type"] == "past_paper" for item in results)


def test_tfidf_rank_prefers_the_closer_chunk(local_rag):
    items = [
        {"text": "The water cycle includes evaporation and rainfall.", "metadata": {"id": 1}},
        {"text": "Photosynthesis converts sunlight into chemical energy.", "metadata": {"id": 2}},
    ]

    results = local_rag._tfidf_rank(items, "How does photosynthesis use sunlight?", 1)

    assert len(results) == 1
    assert results[0]["metadata"]["id"] == 2


def test_tfidf_rank_ignores_chunks_without_overlap(local_rag):
    items = [{"text": "The water cycle includes rainfall.", "metadata": {"id": 1}}]

    assert local_rag._tfidf_rank(items, "Photosynthesis", 5) == []


def test_generation_uses_only_retrieved_context(monkeypatch):
    captured = {}

    class FakeModels:
        def generate_content(self, *, model, contents):
            captured.update(model=model, contents=contents)
            return SimpleNamespace(text="Plants use light. [Source 1]")

    monkeypatch.setattr(rag_engine, "_genai_client", SimpleNamespace(models=FakeModels()))
    chunk = {
        "text": "Photosynthesis converts light into chemical energy.",
        "metadata": {"filename": "biology.txt", "page": "4", "section": "Plants"},
    }

    answer = rag_engine.generate_with_context("How do plants use light?", [chunk])

    assert answer == "Plants use light. [Source 1]"
    assert captured["model"] == rag_engine.GEMINI_MODEL
    assert "How do plants use light?" in captured["contents"]
    assert "Photosynthesis converts light into chemical energy." in captured["contents"]
    assert "[Source 1: biology.txt, Page 4, Section: Plants]" in captured["contents"]


def test_missing_api_key_is_reported(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(rag_engine, "_genai_client", None)

    try:
        rag_engine._get_genai_client()
    except RuntimeError as exc:
        assert "GEMINI_API_KEY" in str(exc)
    else:
        raise AssertionError("Expected RuntimeError when the API key is missing")


def test_extract_text_reads_docx_and_pptx(tmp_path):
    from docx import Document
    from pptx import Presentation
    from pptx.util import Inches

    docx_path = tmp_path / "syllabus.docx"
    document = Document()
    document.add_paragraph("Chapter 1: Algebra")
    table = document.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "Topic"
    table.cell(0, 1).text = "Weightage"
    document.save(str(docx_path))

    docx_text = rag_engine.extract_text(str(docx_path), "syllabus.docx")
    assert "Chapter 1: Algebra" in docx_text
    assert "Topic | Weightage" in docx_text

    pptx_path = tmp_path / "lecture.pptx"
    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    textbox = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(4), Inches(1))
    textbox.text_frame.text = "Photosynthesis converts sunlight"
    presentation.save(str(pptx_path))

    pptx_text = rag_engine.extract_text(str(pptx_path), "lecture.pptx")
    assert "[Page 1]" in pptx_text
    assert "Photosynthesis converts sunlight" in pptx_text


def test_image_extraction_uses_gemini_vision(monkeypatch, tmp_path):
    captured = {}

    class FakeModels:
        def generate_content(self, *, model, contents):
            captured.update(model=model, contents=contents)
            return SimpleNamespace(text="Chapter 1: Algebra")

    monkeypatch.setattr(rag_engine, "_genai_client", SimpleNamespace(models=FakeModels()))
    image_path = tmp_path / "page.png"
    image_path.write_bytes(b"\x89PNG\r\n\x1a\n" + b"fake image bytes")

    text = rag_engine.extract_text(str(image_path), "page.png")

    assert text == "Chapter 1: Algebra"
    assert captured["model"] == rag_engine.GEMINI_MODEL
    assert "Transcribe all visible text" in captured["contents"][0]
    assert isinstance(captured["contents"][1], rag_engine.types.Part)


def test_image_extraction_rejects_invalid_image_bytes(tmp_path):
    image_path = tmp_path / "fake.png"
    image_path.write_bytes(b"not an image")

    try:
        rag_engine.extract_text(str(image_path), "fake.png")
    except ValueError as exc:
        assert "not a valid PNG or JPEG" in str(exc)
    else:
        raise AssertionError("Expected ValueError for invalid image bytes")


def test_count_pages_prefers_extracted_page_markers():
    text = "[Page 1]\nFirst page.\n\n[Page 45]\nLast page."

    assert rag_engine.count_pages(text) == 45
    assert rag_engine.count_pages("A long document with no markers") >= 1


def test_count_topics_counts_unique_headings():
    text = (
        "Chapter 1: Algebra\n\nChapter 1: Algebra\n\n"
        "Unit 2: Geometry\n\nSection 3.1: Triangles"
    )

    assert rag_engine.count_topics(text) == 3
    assert rag_engine.count_topics("No headings here") == 0
