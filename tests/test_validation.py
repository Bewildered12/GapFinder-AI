from server.validation import bounded_float, bounded_int, clean_answers


def test_bounded_int_uses_default_and_rejects_out_of_range():
    assert bounded_int(None, 10, 5, 20) == 10
    assert bounded_int("7", 10, 5, 20) == 7
    assert bounded_int(21, 10, 5, 20) is None
    assert bounded_int("many", 10, 5, 20) is None
    assert bounded_int(True, 10, 5, 20) is None


def test_bounded_float_accepts_numeric_strings():
    assert bounded_float(None, 2.0, 0.5, 12) == 2.0
    assert bounded_float("1.5", 2.0, 0.5, 12) == 1.5
    assert bounded_float(13, 2.0, 0.5, 12) is None
    assert bounded_float("abc", 2.0, 0.5, 12) is None


def test_clean_answers_normalizes_keys_and_values():
    assert clean_answers({"1": " a ", 2: "D"}) == {"1": "A", "2": "D"}


def test_clean_answers_rejects_invalid_payloads():
    assert clean_answers([]) is None
    assert clean_answers({"abc": "A"}) is None
    assert clean_answers({"1": "E"}) is None
    assert clean_answers({"1": 1}) is None
