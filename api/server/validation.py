"""Small explicit validators for client-controlled API input."""

MATERIAL_TYPES = {"syllabus", "textbook", "notes", "past_paper"}
ANSWER_CHOICES = {"A", "B", "C", "D"}
MAX_QUERY_LENGTH = 1000

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
ALLOWED_EXTENSIONS = {
    "pdf",
    "docx",
    "txt",
    "md",
    "png",
    "jpg",
    "jpeg",
    "pptx",
}
UPLOAD_FORMATS_LABEL = "PDF, DOCX, TXT, MD, PNG, JPG/JPEG, and PPTX"


def allowed_file(filename):
    """Return True when the filename has an accepted upload extension."""
    if not filename or "." not in filename:
        return False
    return filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


def bounded_int(value, default, minimum, maximum):
    """Return an int in [minimum, maximum], or None when the input is invalid."""
    if value is None or value == "":
        return default
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return None
    if isinstance(value, bool) or not minimum <= parsed <= maximum:
        return None
    return parsed


def bounded_float(value, default, minimum, maximum):
    """Return a float in [minimum, maximum], or None when the input is invalid."""
    if value is None or value == "":
        return default
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    if isinstance(value, bool) or not minimum <= parsed <= maximum:
        return None
    return parsed


def clean_answers(value):
    """Normalize a {question_id: 'A'/'B'/'C'/'D'} map, or return None."""
    if not isinstance(value, dict) or len(value) > 200:
        return None

    cleaned = {}
    for question_id, answer in value.items():
        if not str(question_id).isdigit():
            return None
        if not isinstance(answer, str):
            return None
        normalized = answer.strip().upper()
        if normalized not in ANSWER_CHOICES:
            return None
        cleaned[str(int(question_id))] = normalized
    return cleaned
