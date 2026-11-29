import sys
from pathlib import Path

import pytest

API_DIR = Path(__file__).resolve().parents[1] / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))


@pytest.fixture
def local_rag(monkeypatch, tmp_path):
    """Use an isolated local retrieval cache and disable the database store."""
    from server.services import rag_engine

    monkeypatch.setattr(rag_engine, "LOCAL_STORE_DIR", str(tmp_path))
    monkeypatch.setattr(rag_engine, "USE_DB_STORE", False)
    return rag_engine
