"""Serialization tests for material analysis metadata."""

from flask import Flask

from server.models import Material, MaterialAnalysis, db


def _make_app():
    flask_app = Flask(__name__)
    flask_app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///:memory:"
    flask_app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
    db.init_app(flask_app)
    return flask_app


def test_material_serialization_includes_analysis_metrics():
    flask_app = _make_app()

    with flask_app.app_context():
        db.create_all()
        material = Material(
            user_id=1,
            filename="notes.pdf",
            material_type="notes",
            content_text="Chapter 1: Signals",
            chunk_count=86,
        )
        db.session.add(material)
        db.session.commit()
        db.session.add(
            MaterialAnalysis(
                material_id=material.id,
                file_size=8_400_000,
                page_count=45,
                topics_detected=12,
                chunks_created=86,
            )
        )
        db.session.commit()

        data = material.to_dict()
        assert data["status"] == "indexed"
        assert data["pages"] == 45
        assert data["topicsDetected"] == 12
        assert data["analysis"]["fileSize"] == 8_400_000
        assert data["analysis"]["pagesIndexed"] == 45
        assert data["analysis"]["topicsFound"] == 12
        assert data["analysis"]["chunksCreated"] == 86


def test_material_serialization_falls_back_for_existing_rows():
    flask_app = _make_app()

    with flask_app.app_context():
        db.create_all()
        text = "[Page 1]\nChapter 1: Signals\n\n[Page 3]\nChapter 2: Systems"
        material = Material(
            user_id=1,
            filename="legacy.txt",
            material_type="notes",
            content_text=text,
            chunk_count=4,
        )
        db.session.add(material)
        db.session.commit()

        data = material.to_dict()
        assert data["pages"] == 3
        assert data["topicsDetected"] == 2
        assert data["analysis"]["fileSize"] == len(text.encode("utf-8"))
