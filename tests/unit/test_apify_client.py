import pytest
import httpx
from unittest.mock import patch, MagicMock
from src.fetch.apify_client import (
    _resolve_runs,
    _resolve_ats,
    _normalize_location,
    _normalize_url,
    _fetch_single_run,
    normalize_item,
    MAX_RUNS,
)


# ---------------------------------------------------------------------------
# _resolve_runs — new format (base + runs)
# ---------------------------------------------------------------------------

class TestResolveRunsNewFormat:
    def _cfg(self, base=None, runs=None):
        cfg = {}
        if base is not None:
            cfg["base"] = base
        if runs is not None:
            cfg["runs"] = runs
        return cfg

    def test_single_run_merges_base(self):
        cfg = self._cfg(
            base={"timeRange": "24h", "limit": 100},
            runs=[{"label": "Workday", "ats": ["workday"]}],
        )
        result = _resolve_runs(cfg)
        assert len(result) == 1
        label, run_input = result[0]
        assert label == "Workday"
        assert run_input["timeRange"] == "24h"
        assert run_input["limit"] == 100
        assert run_input["ats"] == ["workday"]

    def test_run_key_overrides_base(self):
        cfg = self._cfg(
            base={"limit": 100},
            runs=[{"label": "Custom", "limit": 50, "ats": ["greenhouse"]}],
        )
        _, run_input = _resolve_runs(cfg)[0]
        assert run_input["limit"] == 50

    def test_four_runs_returned(self):
        cfg = self._cfg(
            base={"timeRange": "24h"},
            runs=[
                {"label": "Workday",    "ats": ["workday"]},
                {"label": "Greenhouse", "ats": ["greenhouse"]},
                {"label": "Ashby",      "ats": ["ashby"]},
                {"label": "All others"},
            ],
        )
        result = _resolve_runs(cfg)
        assert len(result) == 4

    def test_all_others_run_has_no_ats_key(self):
        cfg = self._cfg(
            base={"timeRange": "24h"},
            runs=[{"label": "All others", "atsExclusionFilter": ["workday", "greenhouse", "ashby"]}],
        )
        _, run_input = _resolve_runs(cfg)[0]
        assert "ats" not in run_input

    def test_all_others_run_has_exclusion_filter(self):
        cfg = self._cfg(
            base={"timeRange": "24h"},
            runs=[{"label": "All others", "atsExclusionFilter": ["workday", "greenhouse", "ashby"]}],
        )
        _, run_input = _resolve_runs(cfg)[0]
        assert run_input["atsExclusionFilter"] == ["workday", "greenhouse", "ashby"]

    def test_label_stripped_from_run_input(self):
        cfg = self._cfg(
            base={},
            runs=[{"label": "Workday", "ats": ["workday"]}],
        )
        _, run_input = _resolve_runs(cfg)[0]
        assert "label" not in run_input

    def test_label_returned_as_first_tuple_element(self):
        cfg = self._cfg(base={}, runs=[{"label": "Greenhouse", "ats": ["greenhouse"]}])
        label, _ = _resolve_runs(cfg)[0]
        assert label == "Greenhouse"

    def test_exceeding_max_runs_raises(self):
        cfg = self._cfg(
            base={},
            runs=[{"label": str(i)} for i in range(MAX_RUNS + 1)],
        )
        with pytest.raises(ValueError, match="maximum is"):
            _resolve_runs(cfg)

    def test_runs_not_a_list_raises(self):
        cfg = self._cfg(base={}, runs="not-a-list")
        with pytest.raises(ValueError, match="must be a list"):
            _resolve_runs(cfg)

    def test_base_not_mutated_across_runs(self):
        cfg = self._cfg(
            base={"limit": 100},
            runs=[
                {"label": "A", "ats": ["workday"]},
                {"label": "B", "ats": ["greenhouse"]},
            ],
        )
        result = _resolve_runs(cfg)
        _, input_a = result[0]
        _, input_b = result[1]
        assert input_a["ats"] == ["workday"]
        assert input_b["ats"] == ["greenhouse"]
        # original base dict is unchanged
        assert "ats" not in cfg["base"]


# ---------------------------------------------------------------------------
# _resolve_runs — legacy format (single run_input)
# ---------------------------------------------------------------------------

class TestResolveRunsLegacyFormat:
    def test_legacy_single_run(self):
        cfg = {"run_input": {"timeRange": "24h", "ats": ["workday"]}}
        result = _resolve_runs(cfg)
        assert len(result) == 1
        label, run_input = result[0]
        assert label is None
        assert run_input["ats"] == ["workday"]

    def test_legacy_empty_run_input(self):
        result = _resolve_runs({})
        assert len(result) == 1
        label, run_input = result[0]
        assert label is None
        assert run_input == {}


# ---------------------------------------------------------------------------
# _resolve_ats
# ---------------------------------------------------------------------------

class TestResolveAts:
    def test_workday_myworkdayjobs(self):
        assert _resolve_ats("jobs.myworkdayjobs.com") == "workday"

    def test_workday_myworkdaysite(self):
        assert _resolve_ats("acme.myworkdaysite.com") == "workday"

    def test_greenhouse(self):
        assert _resolve_ats("boards.greenhouse.io") == "greenhouse"

    def test_lever(self):
        assert _resolve_ats("jobs.lever.co") == "lever"

    def test_ashby(self):
        assert _resolve_ats("jobs.ashbyhq.com") == "ashby"

    def test_unknown_domain_returned_as_is(self):
        assert _resolve_ats("careers.example.com") == "careers.example.com"

    def test_none_returns_none(self):
        assert _resolve_ats(None) is None

    def test_empty_string_returns_none(self):
        assert _resolve_ats("") is None


# ---------------------------------------------------------------------------
# _normalize_location
# ---------------------------------------------------------------------------

class TestNormalizeLocation:
    def test_string_passthrough(self):
        from src.fetch.apify_client import _normalize_location
        assert _normalize_location("Austin, TX") == "Austin, TX"

    def test_dict_extracts_locality(self):
        from src.fetch.apify_client import _normalize_location
        raw = {"@type": "Place", "address": {"addressLocality": "Seattle"}}
        assert _normalize_location(raw) == "Seattle"

    def test_list_joins_localities(self):
        from src.fetch.apify_client import _normalize_location
        raw = [
            {"address": {"addressLocality": "New York"}},
            {"address": {"addressLocality": "Remote"}},
        ]
        assert _normalize_location(raw) == "New York, Remote"

    def test_none_returns_none(self):
        from src.fetch.apify_client import _normalize_location
        assert _normalize_location(None) is None

    def test_empty_string_returns_none(self):
        from src.fetch.apify_client import _normalize_location
        assert _normalize_location("") is None


# ---------------------------------------------------------------------------
# _normalize_url
# ---------------------------------------------------------------------------

class TestNormalizeUrl:
    def test_returns_none_for_none(self):
        assert _normalize_url(None) is None

    def test_returns_none_for_empty_string(self):
        assert _normalize_url("") is None

    def test_clean_url_unchanged(self):
        url = "https://boards.greenhouse.io/company/jobs/123456"
        assert _normalize_url(url) == url

    def test_strips_utm_params(self):
        url = "https://boards.greenhouse.io/company/jobs/123456?utm_source=linkedin&utm_medium=organic"
        assert _normalize_url(url) == "https://boards.greenhouse.io/company/jobs/123456"

    def test_strips_linkedin_trk(self):
        url = "https://www.linkedin.com/jobs/view/4123456789?trk=jobs_biz_pref_badge"
        assert _normalize_url(url) == "https://www.linkedin.com/jobs/view/4123456789"

    def test_strips_ref_param(self):
        url = "https://jobs.lever.co/company/uuid?ref=linkedin"
        assert _normalize_url(url) == "https://jobs.lever.co/company/uuid"

    def test_strips_src_param(self):
        url = "https://jobs.ashbyhq.com/company/uuid?src=Linkedin"
        assert _normalize_url(url) == "https://jobs.ashbyhq.com/company/uuid"

    def test_preserves_non_tracking_params(self):
        url = "https://careers.example.com/apply?jobId=12345&dept=eng"
        result = _normalize_url(url)
        assert "jobId=12345" in result
        assert "dept=eng" in result

    def test_strips_tracking_but_keeps_job_param(self):
        url = "https://careers.example.com/apply?jobId=12345&utm_source=indeed"
        result = _normalize_url(url)
        assert "jobId=12345" in result
        assert "utm_source" not in result

    def test_lowercases_host(self):
        url = "https://BOARDS.Greenhouse.IO/company/jobs/123456"
        assert _normalize_url(url) == "https://boards.greenhouse.io/company/jobs/123456"

    def test_strips_trailing_slash_from_path(self):
        url = "https://jobs.lever.co/company/uuid/"
        assert _normalize_url(url) == "https://jobs.lever.co/company/uuid"

    def test_preserves_scheme(self):
        url = "http://jobs.example.com/job/1"
        assert _normalize_url(url).startswith("http://")

    def test_multiple_tracking_params_all_stripped(self):
        url = "https://boards.greenhouse.io/company/jobs/99?utm_source=li&utm_campaign=spring&trk=abc&ref=home"
        assert _normalize_url(url) == "https://boards.greenhouse.io/company/jobs/99"

    def test_malformed_url_returned_as_is(self):
        url = "not_a_url_at_all"
        assert _normalize_url(url) == url

    def test_same_params_different_order_produce_same_output(self):
        url_a = "https://example.com/job?b=2&a=1"
        url_b = "https://example.com/job?a=1&b=2"
        assert _normalize_url(url_a) == _normalize_url(url_b)


# ---------------------------------------------------------------------------
# normalize_item
# ---------------------------------------------------------------------------

class TestNormalizeItem:
    def _item(self, **kwargs):
        base = {
            "url": "https://example.com/job/1",
            "title": "Software Engineer",
            "organization": "Acme",
            "source": "greenhouse",
        }
        base.update(kwargs)
        return base

    def test_returns_none_when_no_url(self):
        assert normalize_item({}) is None
        assert normalize_item({"title": "SWE"}) is None

    def test_maps_fields_correctly(self):
        result = normalize_item(self._item())
        assert result["listing_link"] == "https://example.com/job/1"
        assert result["job_title"] == "Software Engineer"
        assert result["company_name"] == "Acme"
        assert result["source"] == "greenhouse"

    def test_source_uses_source_key_not_domain(self):
        result = normalize_item(self._item(source="workday", source_domain="recruit.hirebridge.com"))
        assert result["source"] == "workday"

    def test_empty_source_returns_none(self):
        result = normalize_item(self._item(source=""))
        assert result["source"] is None

    def test_missing_optional_fields_are_none(self):
        result = normalize_item({"url": "https://example.com/job/2"})
        assert result["job_title"] is None
        assert result["company_name"] is None
        assert result["location"] is None
        assert result["jd"] is None
        assert result["posted_at"] is None
        assert result["job_id"] is None
        assert result["source"] is None

    def test_tracking_params_stripped_from_listing_link(self):
        item = self._item(url="https://boards.greenhouse.io/company/jobs/123?utm_source=linkedin&trk=abc")
        result = normalize_item(item)
        assert result["listing_link"] == "https://boards.greenhouse.io/company/jobs/123"

    def test_listing_link_host_lowercased(self):
        item = self._item(url="https://Jobs.Lever.CO/company/uuid/")
        result = normalize_item(item)
        assert result["listing_link"] == "https://jobs.lever.co/company/uuid"


# ---------------------------------------------------------------------------
# _fetch_single_run — error sanitization (token must never appear in errors)
# ---------------------------------------------------------------------------

class TestFetchSingleRunErrorSanitization:
    def _make_mock_response(self, status_code: int, token: str):
        mock_resp = MagicMock()
        mock_resp.status_code = status_code
        mock_resp.raise_for_status.side_effect = httpx.HTTPStatusError(
            f"{status_code} Error — URL: https://api.apify.com/v2/acts/actor%2Fid/run-sync?token={token}",
            request=MagicMock(),
            response=mock_resp,
        )
        return mock_resp

    def test_http_401_raises_runtime_error_not_http_status_error(self):
        token = "secret_apify_token_xyz"
        mock_resp = self._make_mock_response(401, token)
        with patch("httpx.post", return_value=mock_resp):
            with pytest.raises(RuntimeError):
                _fetch_single_run("actor/id", token, {}, None, set())

    def test_http_error_message_contains_status_code(self):
        token = "secret_apify_token_xyz"
        mock_resp = self._make_mock_response(403, token)
        with patch("httpx.post", return_value=mock_resp):
            with pytest.raises(RuntimeError) as exc_info:
                _fetch_single_run("actor/id", token, {}, None, set())
        assert "403" in str(exc_info.value)

    def test_http_error_message_does_not_expose_token(self):
        token = "secret_apify_token_xyz"
        mock_resp = self._make_mock_response(401, token)
        with patch("httpx.post", return_value=mock_resp):
            with pytest.raises(RuntimeError) as exc_info:
                _fetch_single_run("actor/id", token, {}, None, set())
        assert token not in str(exc_info.value)

    def test_http_error_does_not_chain_original_exception(self):
        token = "secret_apify_token_xyz"
        mock_resp = self._make_mock_response(500, token)
        with patch("httpx.post", return_value=mock_resp):
            with pytest.raises(RuntimeError) as exc_info:
                _fetch_single_run("actor/id", token, {}, None, set())
        assert exc_info.value.__cause__ is None
