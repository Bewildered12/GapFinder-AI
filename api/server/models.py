"""Database models for GapFinder AI."""

from flask_sqlalchemy import SQLAlchemy
from flask_login import UserMixin
from sqlalchemy.orm import deferred
from datetime import datetime, timezone
import json
import math
import re

db = SQLAlchemy()

SECTION_PATTERN = re.compile(
    r"(?:^|\n)((?:Chapter|Unit|Module|Section|Topic|Part)\s*[\d.:]+[^\n]*)",
    re.IGNORECASE,
)
MATERIAL_TYPE_LABELS = {
    "syllabus": "Syllabus",
    "textbook": "Textbook chapter",
    "notes": "Personal notes",
    "past_paper": "Past paper",
}


def _estimate_pages(text):
    markers = [int(value) for value in re.findall(r"\[Page (\d+)\]", text or "")]
    if markers:
        return max(markers)
    return max(1, math.ceil(len(text or "") / 3000))


def _estimate_topics(text):
    headings = {match.strip().lower() for match in SECTION_PATTERN.findall(text or "")}
    return len(headings)


class User(UserMixin, db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(256), nullable=False)
    full_name = db.Column(db.String(120))
    phone = db.Column(db.String(30))
    roll_number = db.Column(db.String(40))
    teacher_id_number = db.Column(db.String(40))
    course = db.Column(db.String(120))
    semester = db.Column(db.String(40))
    department = db.Column(db.String(120))
    email_verified = db.Column(db.Boolean, default=False, nullable=False)
    auth_provider = db.Column(db.String(20), default="password", nullable=False)
    role = db.Column(db.String(20), default="student", nullable=False)
    google_sub = db.Column(db.String(255), unique=True)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    deleted_at = db.Column(db.DateTime, nullable=True)

    materials = db.relationship("Material", backref="user", lazy=True, cascade="all, delete-orphan")
    quizzes = db.relationship("QuizAttempt", backref="user", lazy=True, cascade="all, delete-orphan")
    topic_scores = db.relationship("TopicScore", backref="user", lazy=True, cascade="all, delete-orphan")

    def initials(self):
        parts = (self.full_name or self.username or "Student").strip().split()
        return "".join(part[0].upper() for part in parts[:2]) or "AM"

    def to_dict(self):
        name = self.full_name or self.username
        return {
            "id": self.id,
            "username": self.username,
            "email": self.email,
            "name": name,
            "fullName": name,
            "phone": self.phone or "",
            "rollNumber": self.roll_number or "",
            "teacherIdNumber": self.teacher_id_number or "",
            "course": self.course or "",
            "semester": self.semester or "",
            "department": self.department or "",
            "initials": self.initials(),
            "emailVerified": bool(self.email_verified),
            "provider": self.auth_provider or "password",
            "role": self.role or "student",
        }


class Classroom(db.Model):
    """A teacher-owned group. Students join with the class code."""

    __tablename__ = "classrooms"

    id = db.Column(db.Integer, primary_key=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    name = db.Column(db.String(120), nullable=False)
    code = db.Column(db.String(12), unique=True, nullable=False, index=True)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    def to_dict(self, student_count=0):
        return {
            "id": self.id,
            "name": self.name,
            "code": self.code,
            "studentCount": student_count,
            "student_count": student_count,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
        }


class ClassMembership(db.Model):
    """Links a student to a classroom. One membership per student and class."""

    __tablename__ = "class_memberships"
    __table_args__ = (
        db.UniqueConstraint("classroom_id", "student_id", name="uq_class_membership"),
    )

    id = db.Column(db.Integer, primary_key=True)
    classroom_id = db.Column(
        db.Integer, db.ForeignKey("classrooms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_id = db.Column(
        db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    joined_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))


class PendingRegistration(db.Model):
    """Short-lived OTP challenge for two-step account creation."""

    __tablename__ = "pending_registrations"
    id = db.Column(db.Integer, primary_key=True)
    token = db.Column(db.String(64), unique=True, nullable=False, index=True)
    payload = db.Column(db.Text, nullable=False)
    otp_hash = db.Column(db.String(256), nullable=False)
    expires_at = db.Column(db.DateTime, nullable=False)
    attempts = db.Column(db.Integer, default=0, nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc).replace(tzinfo=None))


class MaterialIndex(db.Model):
    """One portable, transactionally replaceable search index per document."""
    __tablename__ = "material_indexes"
    material_id = db.Column(db.Integer, db.ForeignKey("materials.id", ondelete="CASCADE"), primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    digest = db.Column(db.String(64), nullable=False)
    chunks = deferred(db.Column(db.JSON, nullable=False))
    details = db.Column(db.JSON, nullable=False)
    __table_args__ = (db.UniqueConstraint("user_id", "digest"),)


class Material(db.Model):
    __tablename__ = "materials"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    filename = db.Column(db.String(255), nullable=False)
    material_type = db.Column(db.String(50), nullable=False)  # syllabus, textbook, notes, past_paper
    content_text = db.Column(db.Text, nullable=False)
    uploaded_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    chunk_count = db.Column(db.Integer, default=0)
    search_index = db.relationship(MaterialIndex, uselist=False, lazy="selectin", cascade="all, delete-orphan")

    def to_dict(self):
        analysis = MaterialAnalysis.query.filter_by(material_id=self.id).first()
        file_size = analysis.file_size if analysis else len((self.content_text or "").encode("utf-8"))
        pages = analysis.page_count if analysis else _estimate_pages(self.content_text)
        topics = analysis.topics_detected if analysis else _estimate_topics(self.content_text)
        uploaded_at = self.uploaded_at.isoformat() if self.uploaded_at else None
        return {
            "id": self.id,
            "filename": self.filename,
            "material_type": self.material_type,
            "materialType": self.material_type,
            "typeLabel": MATERIAL_TYPE_LABELS.get(self.material_type, "Study material"),
            "uploaded_at": uploaded_at,
            "uploadedAt": uploaded_at,
            "chunk_count": self.chunk_count,
            "chunkCount": self.chunk_count,
            "size": file_size,
            "pages": pages,
            "topicsDetected": topics,
            "status": "indexed" if self.chunk_count else "processing",
            "extracted": 100 if self.chunk_count else 12,
            "description": "Text extracted and indexed for retrieval",
            "analysis": {
                "filename": self.filename,
                "fileSize": file_size,
                "pages": pages,
                "pagesIndexed": pages,
                "topicsFound": topics,
                "chunksCreated": self.chunk_count,
                "status": "indexed" if self.chunk_count else "processing",
                **(self.search_index.details if self.search_index else {}),
            },
            "content_preview": self.content_text[:200] + "..." if len(self.content_text) > 200 else self.content_text,
        }


class MaterialAnalysis(db.Model):
    __tablename__ = "material_analyses"

    id = db.Column(db.Integer, primary_key=True)
    material_id = db.Column(
        db.Integer, db.ForeignKey("materials.id"), nullable=False, unique=True
    )
    file_size = db.Column(db.Integer, nullable=False, default=0)
    page_count = db.Column(db.Integer, nullable=False, default=1)
    topics_detected = db.Column(db.Integer, nullable=False, default=0)
    chunks_created = db.Column(db.Integer, nullable=False, default=0)
    analyzed_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    def to_dict(self):
        return {
            "filename": None,
            "fileSize": self.file_size,
            "pages": self.page_count,
            "pagesIndexed": self.page_count,
            "topicsFound": self.topics_detected,
            "chunksCreated": self.chunks_created,
            "status": "indexed",
            "analyzedAt": self.analyzed_at.isoformat() if self.analyzed_at else None,
        }


class KnowledgeMap(db.Model):
    """Owner-scoped derived data and durable corrections, separate from quiz history."""
    __tablename__ = "knowledge_maps"
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    data = db.Column(db.JSON, nullable=False)
    revision = db.Column(db.Integer, nullable=False, default=1)
    __mapper_args__ = {"version_id_col": revision}


class TopicMap(db.Model):
    __tablename__ = "topic_maps"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    topic_name = db.Column(db.String(255), nullable=False)
    parent_topic = db.Column(db.String(255), nullable=True)
    description = db.Column(db.Text, nullable=True)
    exam_frequency = db.Column(db.Integer, default=0)  # how often it appears in past papers
    source_material_id = db.Column(db.Integer, db.ForeignKey("materials.id"), nullable=True)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    def to_dict(self):
        return {
            "id": self.id,
            "topic_name": self.topic_name,
            "parent_topic": self.parent_topic,
            "description": self.description,
            "exam_frequency": self.exam_frequency,
        }


class QuizAttempt(db.Model):
    __tablename__ = "quiz_attempts"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    started_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    completed_at = db.Column(db.DateTime, nullable=True)
    total_questions = db.Column(db.Integer, default=0)
    correct_answers = db.Column(db.Integer, default=0)
    score_percent = db.Column(db.Float, default=0.0)

    questions = db.relationship("QuizQuestion", backref="attempt", lazy=True, cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "total_questions": self.total_questions,
            "correct_answers": self.correct_answers,
            "score_percent": self.score_percent,
            "questions": [q.to_dict() for q in self.questions],
        }


class QuizQuestion(db.Model):
    __tablename__ = "quiz_questions"
    id = db.Column(db.Integer, primary_key=True)
    attempt_id = db.Column(db.Integer, db.ForeignKey("quiz_attempts.id"), nullable=False)
    topic = db.Column(db.String(255), nullable=False)
    question_text = db.Column(db.Text, nullable=False)
    options_json = db.Column(db.Text, nullable=False)  # JSON array of options
    correct_answer = db.Column(db.String(10), nullable=False)  # A, B, C, or D
    student_answer = db.Column(db.String(10), nullable=True)
    is_correct = db.Column(db.Boolean, nullable=True)
    explanation = db.Column(db.Text, nullable=True)
    citation = db.Column(db.Text, nullable=True)  # source reference
    source_chunk = db.Column(db.Text, nullable=True)  # the actual retrieved content

    @property
    def options(self):
        return json.loads(self.options_json) if self.options_json else []

    @options.setter
    def options(self, val):
        self.options_json = json.dumps(val)

    def to_dict(self):
        return {
            "id": self.id,
            "topic": self.topic,
            "question_text": self.question_text,
            "options": self.options,
            "correct_answer": self.correct_answer,
            "student_answer": self.student_answer,
            "is_correct": self.is_correct,
            "explanation": self.explanation,
            "citation": self.citation,
        }


class TopicScore(db.Model):
    __tablename__ = "topic_scores"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    topic = db.Column(db.String(255), nullable=False)
    attempt_id = db.Column(db.Integer, db.ForeignKey("quiz_attempts.id"), nullable=False)
    total_questions = db.Column(db.Integer, default=0)
    correct = db.Column(db.Integer, default=0)
    score_percent = db.Column(db.Float, default=0.0)
    status = db.Column(db.String(20), default="weak")  # weak, medium, strong, unassessed
    recorded_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    # Backward-compatible additive diagnostic evidence fields.
    answered = db.Column(db.Integer, nullable=True)
    unanswered = db.Column(db.Integer, nullable=True, default=0)
    confidence = db.Column(db.String(20), nullable=True)  # low, medium, high
    evidence_state = db.Column(db.String(30), nullable=True)  # unassessed, insufficient_evidence, established

    def to_dict(self):
        total = self.total_questions or 0
        answered = self.answered if self.answered is not None else total - (self.unanswered or 0)
        return {
            "id": self.id,
            "topic": self.topic,
            "attempt_id": self.attempt_id,
            "total_questions": total,
            "totalQuestions": total,
            "correct": self.correct,
            "answered": answered,
            "unanswered": self.unanswered if self.unanswered is not None else max(total - answered, 0),
            "score_percent": self.score_percent,
            "scorePercent": self.score_percent,
            "status": self.status,
            "confidence": self.confidence or "low",
            "evidence_state": self.evidence_state or "insufficient_evidence",
            "evidenceState": self.evidence_state or "insufficient_evidence",
            "recorded_at": self.recorded_at.isoformat() if self.recorded_at else None,
        }


class RevisionPlan(db.Model):
    __tablename__ = "revision_plans"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    plan_json = db.Column(db.Text, nullable=False)  # JSON of the full plan
    available_days = db.Column(db.Integer, default=7)
    hours_per_day = db.Column(db.Float, default=2.0)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    @property
    def plan(self):
        return json.loads(self.plan_json) if self.plan_json else {}

    @plan.setter
    def plan(self, val):
        self.plan_json = json.dumps(val)

    def to_dict(self):
        return {
            "id": self.id,
            "plan": self.plan,
            "available_days": self.available_days,
            "hours_per_day": self.hours_per_day,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
