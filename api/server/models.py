"""Database models for GapFinder AI."""

from flask_sqlalchemy import SQLAlchemy
from flask_login import UserMixin
from datetime import datetime, timezone
import json

db = SQLAlchemy()


class User(UserMixin, db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(256), nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    materials = db.relationship("Material", backref="user", lazy=True, cascade="all, delete-orphan")
    quizzes = db.relationship("QuizAttempt", backref="user", lazy=True, cascade="all, delete-orphan")
    topic_scores = db.relationship("TopicScore", backref="user", lazy=True, cascade="all, delete-orphan")

    def to_dict(self):
        return {"id": self.id, "username": self.username, "email": self.email}


class Material(db.Model):
    __tablename__ = "materials"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    filename = db.Column(db.String(255), nullable=False)
    material_type = db.Column(db.String(50), nullable=False)  # syllabus, notes, past_paper
    content_text = db.Column(db.Text, nullable=False)
    uploaded_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    chunk_count = db.Column(db.Integer, default=0)

    def to_dict(self):
        return {
            "id": self.id,
            "filename": self.filename,
            "material_type": self.material_type,
            "uploaded_at": self.uploaded_at.isoformat() if self.uploaded_at else None,
            "chunk_count": self.chunk_count,
            "content_preview": self.content_text[:200] + "..." if len(self.content_text) > 200 else self.content_text,
        }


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
    status = db.Column(db.String(20), default="weak")  # weak, medium, strong
    recorded_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    def to_dict(self):
        return {
            "id": self.id,
            "topic": self.topic,
            "attempt_id": self.attempt_id,
            "total_questions": self.total_questions,
            "correct": self.correct,
            "score_percent": self.score_percent,
            "status": self.status,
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
