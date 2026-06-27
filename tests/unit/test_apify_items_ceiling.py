"""Unit tests for _apply_items_ceiling — no DB or Apify calls."""

import pytest
from src.fetch.apify_client import _apply_items_ceiling


def _runs(*limits):
    """Build a runs list with the given limit values (None = omit limit key)."""
    result = []
    for i, lim in enumerate(limits):
        run_input = {"ats": "greenhouse"}
        if lim is not None:
            run_input["limit"] = lim
        result.append((f"label_{i}", run_input))
    return result


def test_no_ceiling_leaves_limits_unchanged():
    runs = _runs(1000, 2000)
    _apply_items_ceiling(runs, ceiling=None)
    assert runs[0][1]["limit"] == 1000
    assert runs[1][1]["limit"] == 2000


def test_ceiling_clamps_over_limit():
    runs = _runs(800)
    _apply_items_ceiling(runs, ceiling=500)
    assert runs[0][1]["limit"] == 500


def test_ceiling_does_not_clamp_under_limit():
    runs = _runs(200)
    _apply_items_ceiling(runs, ceiling=500)
    assert runs[0][1]["limit"] == 200


def test_ceiling_does_not_clamp_at_exactly_ceiling():
    runs = _runs(500)
    _apply_items_ceiling(runs, ceiling=500)
    assert runs[0][1]["limit"] == 500


def test_ceiling_clamps_each_run_independently():
    runs = _runs(200, 800, 500, 1000)
    _apply_items_ceiling(runs, ceiling=500)
    limits = [r[1]["limit"] for r in runs]
    assert limits == [200, 500, 500, 500]


def test_run_without_limit_key_is_untouched():
    runs = _runs(None)
    _apply_items_ceiling(runs, ceiling=500)
    assert "limit" not in runs[0][1]


def test_ceiling_as_string_is_coerced():
    runs = _runs(800)
    _apply_items_ceiling(runs, ceiling="500")
    assert runs[0][1]["limit"] == 500
