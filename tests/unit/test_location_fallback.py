from src.pipeline.location_fallback import resolve_location


def test_apify_location_takes_priority():
    assert resolve_location("Seattle, WA", "Austin, TX office") == "Seattle, WA"


def test_apify_location_whitespace_trimmed():
    assert resolve_location("  Boston, MA  ", None) == "Boston, MA"


def test_empty_apify_falls_back_to_jd():
    result = resolve_location("", "This role is based in Austin, TX.")
    assert result is not None
    assert "Austin" in result and "TX" in result


def test_none_apify_falls_back_to_jd():
    result = resolve_location(None, "Located in San Francisco, CA.")
    assert result is not None
    assert "San Francisco" in result and "CA" in result


def test_remote_extracted_from_jd():
    result = resolve_location(None, "This is a fully remote position.")
    assert result is not None
    assert "remote" in result.lower()


def test_city_state_abbreviation_extracted():
    result = resolve_location(None, "Office is in Austin, TX with hybrid option.")
    assert result is not None
    assert "Austin" in result and "TX" in result


def test_city_state_full_name_extracted():
    result = resolve_location(None, "Based in Austin, Texas.")
    assert result is not None
    assert "Austin" in result


def test_hybrid_with_city_extracted():
    result = resolve_location(None, "Hybrid - New York, NY preferred.")
    assert result is not None
    assert "New York" in result


def test_returns_none_when_no_location_found():
    assert resolve_location(None, "We are looking for a Python developer.") is None


def test_returns_none_when_both_none():
    assert resolve_location(None, None) is None
