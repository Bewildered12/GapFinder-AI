"""Extract physical pages separately: uploaded text cannot set its own page number."""
from dataclasses import dataclass, field
from io import BytesIO
import os
import re
import threading
from zipfile import ZipFile

from docx import Document
from docx.table import Table
from PIL import Image
import pdfplumber
from pptx import Presentation
from pypdf import PdfReader

from .hybrid import VERSION, digest

SIZE = max(64, int(os.getenv("RAG_CHUNK_SIZE", "800")))
OVERLAP = int(os.getenv("RAG_CHUNK_OVERLAP", "150"))
HEADING = re.compile(r"^(?:#{1,6}\s+|(?:chapter|unit|section|part|module|topic|lesson)\s+\S|"
                     r"\d+(?:\.\d+)+\s+\S)", re.I)
_render_lock = threading.Lock()  # PDFium is not thread-safe.


class ProcessingError(ValueError):
    pass


@dataclass
class DocumentText:
    pages: list
    ocr: str = "not_required"
    warnings: list = field(default_factory=list)

    @property
    def text(self):
        return "\n\n".join((f"[Page {n}]\n" if n else "") + text for n, text in self.pages)

    def details(self):
        readable = sum(bool(text.strip()) for _, text in self.pages)
        if not readable:
            raise ProcessingError("No readable text. Check the file or retry with OCR enabled.")
        if readable < len(self.pages):
            self.warnings.append("Some pages are blank or unreadable. Check the original.")
        if sum(len(t.strip()) for _, t in self.pages) < 40 * readable or "�" in self.text:
            self.warnings.append("Sparse or damaged text detected. Verify the extraction.")
        return {"pagesIndexed": readable, "ocrStatus": self.ocr, "warnings": self.warnings,
                "quality": "review" if self.warnings else "good", "indexVersion": VERSION}


def render(path, index):
    import pypdfium2
    with _render_lock, pypdfium2.PdfDocument(path) as pdf:
        page = pdf[index]
        scale = min(2, 2400 / max(page.get_size()))
        bitmap = page.render(scale=scale)
        buf = BytesIO()
        bitmap.to_pil().save(buf, format="PNG")
        return buf.getvalue()


def pdf_text(path, ocr):
    doc = DocumentText([])
    reader = PdfReader(path, strict=False)
    if reader.is_encrypted and not reader.decrypt(""):
        raise ProcessingError("Remove PDF password protection before uploading.")
    try:
        pdf = pdfplumber.open(path)
    except Exception:
        pdf = None
    try:
        for i, page in enumerate(reader.pages):
            text = ""
            tables = []
            if pdf:
                try:
                    layout = pdf.pages[i]
                    text = (layout.extract_text() or "").strip()
                    if layout.lines or layout.rects:
                        tables = layout.extract_tables()
                    layout.close()
                except Exception:
                    pass  # Fall through to pypdf for unsupported layouts.
            if not text:
                try:
                    text = (page.extract_text() or "").strip()
                except Exception:
                    text = ""
            if tables:
                rows = [" | ".join(cell or "" for cell in row) for table in tables for row in table]
                text += "\n\n" + "\n".join(rows)
            if not text.strip() and doc.ocr not in ("partial", "unavailable"):
                try:
                    text = ocr(render(path, i), "image/png")
                    doc.ocr = "completed"
                except Exception:
                    doc.ocr = "partial" if doc.ocr == "completed" else "unavailable"
                    doc.warnings.append("OCR unavailable. Scanned pages may be missing; retry with Gemini configured.")
            doc.pages.append((i + 1, text))
    finally:
        if pdf:
            pdf.close()
    return doc


def word_text(path):
    parts = []
    for block in Document(path).iter_inner_content():
        if isinstance(block, Table):
            parts.extend(" | ".join(cell.text for cell in row.cells) for row in block.rows)
        else:
            # Include inline Office Math text in document order.
            text = block.text
            if block._p.xpath(".//m:t"):
                text = "".join(n.text or "" for n in block._p.xpath(".//w:t | .//m:t"))
            if block.style and block.style.name.startswith("Heading"):
                text = "# " + text
            parts.append(text)
    return "\n\n".join(parts).strip()


def slide_text(shapes):
    for shape in shapes:
        if hasattr(shape, "shapes"):
            yield from slide_text(shape.shapes)
        elif shape.has_table:
            for row in shape.table.rows:
                yield " | ".join(cell.text for cell in row.cells)
        elif shape.has_text_frame:
            yield shape.text_frame.text.strip()


def extract(path, name, ocr):
    ext = os.path.splitext(name)[1].lower()
    if ext == ".pdf":
        return pdf_text(path, ocr)
    if ext in (".docx", ".pptx"):
        with ZipFile(path) as archive:
            if sum(z.file_size for z in archive.infolist()) > 100 * 1024**2:
                raise ProcessingError("Expanded Office file exceeds the 100 MB safety limit.")
        if ext == ".docx":
            return DocumentText([(None, word_text(path))])
        return DocumentText([(i, "\n".join(slide_text(s.shapes)).strip())
                             for i, s in enumerate(Presentation(path).slides, 1)])
    if ext in (".png", ".jpg", ".jpeg"):
        with Image.open(path) as image:
            if image.format != ("PNG" if ext == ".png" else "JPEG"):
                raise ProcessingError("Image format does not match its extension.")
            image.verify()
        try:
            with open(path, "rb") as stream:
                text = ocr(stream.read(), "image/png" if ext == ".png" else "image/jpeg")
        except Exception:
            raise ProcessingError("Image OCR unavailable. Check Gemini configuration and retry.") from None
        return DocumentText([(None, text)], "completed")
    with open(path, encoding="utf-8-sig") as stream:
        text = stream.read()
    if "\x00" in text:
        raise ProcessingError("Binary file detected. Upload UTF-8 text or Markdown.")
    return DocumentText([(None, text)])


def windows(text, size, overlap):
    overlap = max(0, min(overlap, size // 2))
    start = 0
    prefix = ""
    while start < len(text):
        # The inserted paragraph separator is not part of the overlap budget.
        end = min(len(text), start + size - len(prefix.rstrip("\n")))
        if end < len(text):
            for sep in ("\n\n", "\n", " "):
                pos = text.rfind(sep, start + (end - start) // 2, end)
                if pos > start:
                    end = pos
                    break
        part = (prefix + text[start:end]).strip()
        if part:
            yield part
        if end == len(text):
            break
        prefix = part[-overlap:] if overlap else ""
        start = end
        while start < len(text) and text[start].isspace():
            start += 1
        if start > end and prefix:
            prefix += "\n"


def chunks(pages, name, doc_id, category, size=SIZE, overlap=OVERLAP):
    result = []
    seen = set()
    section = None
    for number, text in pages:
        sections = []
        lines = []
        for line in text.splitlines():
            if HEADING.match(line.strip()):
                sections.append((section, lines))
                section = line.strip().lstrip("# ").strip()
                lines = []
            lines.append(line)
        sections.append((section, lines))
        for heading, lines in sections:
            for part in windows("\n".join(lines).strip(), size, overlap):
                fingerprint = digest(part.encode())
                if fingerprint in seen:
                    continue
                seen.add(fingerprint)
                uid = digest(f"{doc_id}:{name}:{number}:{fingerprint}".encode())
                result.append({"id": uid, "text": part, "hash": fingerprint, "metadata": {
                    "chunk_id": uid, "document_id": doc_id, "filename": name,
                    "material_type": category, "page": str(number) if number else None,
                    "section": heading, "index_version": VERSION, "embedding_model": None,
                }})
    return result
