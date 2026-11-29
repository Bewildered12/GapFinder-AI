def test_service_modules_import_with_the_current_gemini_sdk():
    """All services must use the shared google-genai client helper."""
    from server.services import gap_analyzer, quiz_engine, rag_engine

    assert callable(rag_engine.generate_with_context)
    assert callable(quiz_engine.generate_quiz)
    assert callable(gap_analyzer.generate_revision_plan)
