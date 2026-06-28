"""
Unit tests for server.py guard pure functions.
No DB, no Apify, no network — only datetime arithmetic.
"""
from datetime import datetime, timezone, timedelta

from src.api.server import _check_cooldown, _check_daily_cap, _check_global_cap


# ─── _check_cooldown ──────────────────────────────────────────────────────────

class TestCheckCooldown:
    def test_no_limit_configured(self):
        recent = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
        assert _check_cooldown(recent, None) is None

    def test_no_previous_run(self):
        assert _check_cooldown(None, 30) is None

    def test_within_cooldown_returns_message(self):
        recent = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
        result = _check_cooldown(recent, 30)
        assert result is not None
        assert "try again in" in result

    def test_after_cooldown_allows(self):
        old = (datetime.now(timezone.utc) - timedelta(minutes=31)).isoformat()
        assert _check_cooldown(old, 30) is None

    def test_exactly_at_boundary_allows(self):
        # elapsed == cooldown → allowed (not strictly within window)
        exact = (datetime.now(timezone.utc) - timedelta(minutes=30)).isoformat()
        assert _check_cooldown(exact, 30) is None

    def test_z_suffix_timestamp_parsed(self):
        recent = (datetime.now(timezone.utc) - timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M:%SZ")
        result = _check_cooldown(recent, 30)
        assert result is not None

    def test_string_ceiling_value_coerced(self):
        # platform_config returns JSONB numbers; Python receives them as int/float/str
        recent = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
        assert _check_cooldown(recent, "30") is not None

    def test_remaining_minutes_shown_in_message(self):
        recent = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
        result = _check_cooldown(recent, 30)
        assert result is not None
        # remaining is ~25 minutes; message must contain a number
        assert any(ch.isdigit() for ch in result)


# ─── _check_daily_cap ─────────────────────────────────────────────────────────

class TestCheckDailyCap:
    def test_no_cap_configured(self):
        assert _check_daily_cap(100, None) is None

    def test_under_cap_allows(self):
        assert _check_daily_cap(2, 5) is None

    def test_zero_runs_allows(self):
        assert _check_daily_cap(0, 5) is None

    def test_at_cap_blocks(self):
        result = _check_daily_cap(5, 5)
        assert result is not None
        assert "Daily run limit" in result

    def test_over_cap_blocks(self):
        assert _check_daily_cap(10, 5) is not None

    def test_string_cap_coerced(self):
        assert _check_daily_cap(5, "5") is not None

    def test_message_includes_cap_value(self):
        result = _check_daily_cap(3, 3)
        assert result is not None
        assert "3" in result

    def test_message_includes_reset_info(self):
        result = _check_daily_cap(5, 5)
        assert result is not None
        assert "eastern" in result.lower()


# ─── _check_global_cap ────────────────────────────────────────────────────────

class TestCheckGlobalCap:
    def test_no_cap_configured(self):
        assert _check_global_cap(10, None) is None

    def test_zero_active_allows(self):
        assert _check_global_cap(0, 5) is None

    def test_under_cap_allows(self):
        assert _check_global_cap(4, 5) is None

    def test_at_cap_blocks(self):
        assert _check_global_cap(5, 5) is not None

    def test_over_cap_blocks(self):
        assert _check_global_cap(6, 5) is not None

    def test_cap_of_one_at_zero_allows(self):
        assert _check_global_cap(0, 1) is None

    def test_cap_of_one_at_one_blocks(self):
        assert _check_global_cap(1, 1) is not None

    def test_string_cap_coerced(self):
        assert _check_global_cap(5, "5") is not None

    def test_string_cap_under_allows(self):
        assert _check_global_cap(4, "5") is None

    def test_message_includes_cap_value(self):
        result = _check_global_cap(5, 5)
        assert result is not None
        assert "5" in result

    def test_message_suggests_retry(self):
        result = _check_global_cap(5, 5)
        assert result is not None
        assert "try again" in result.lower()
