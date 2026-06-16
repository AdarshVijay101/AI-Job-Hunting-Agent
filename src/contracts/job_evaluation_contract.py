"""
Job Evaluation Contract — Pydantic v2 models and deterministic scoring logic.

LLMEvaluationResponse:      Validated LLM output (flat JSON, extra="forbid").
ComputedEvaluation:          Python-computed ATS score and final bucket.
compute_ats_score():         Weighted formula with neutral domain/clearance.
decide_final_bucket():       Hard-gate + threshold routing.
build_computed_evaluation():  LLMEvaluationResponse → ComputedEvaluation.

The LLM's self-reported ats_score and bucket are debug fields only.
Dashboard, CSV, and jobs table must use computed_ats_score and final_bucket.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, model_validator
from typing import List, Literal, Optional


# ─── Requirement Match Contracts ─────────────────────────────────────────


# Allowed requirement_type categories
REQUIREMENT_TYPES = (
    "SKILL", "TOOL", "EXPERIENCE", "RESPONSIBILITY", "DOMAIN",
    "CLEARANCE", "LOCATION", "AUTHORIZATION", "EDUCATION",
    "CERTIFICATION", "OTHER",
)

# Allowed requirement_importance values
REQUIREMENT_IMPORTANCE = ("HARD_GATE", "REQUIRED", "RESPONSIBILITY", "PREFERRED")

# Allowed match_strength values
MATCH_STRENGTHS = ("EXACT", "STRONG", "PARTIAL", "WEAK", "NONE")

# Deterministic max_score by importance
MAX_SCORE_BY_IMPORTANCE: dict[str, float] = {
    "HARD_GATE": 0.0,
    "REQUIRED": 10.0,
    "RESPONSIBILITY": 5.0,
    "PREFERRED": 3.0,
}

# Deterministic score percentage by match_strength
SCORE_PCT_BY_STRENGTH: dict[str, float] = {
    "EXACT": 1.0,
    "STRONG": 0.8,
    "PARTIAL": 0.5,
    "WEAK": 0.2,
    "NONE": 0.0,
}


def compute_max_score(importance: str) -> float:
    """Return the max points for a requirement based on importance."""
    return MAX_SCORE_BY_IMPORTANCE.get(importance, 0.0)


def compute_score_awarded(matched: bool, match_strength: str, max_score: float) -> float:
    """Return the Python-computed points for a requirement match."""
    if not matched:
        return 0.0

    pct = SCORE_PCT_BY_STRENGTH.get(match_strength, 0.0)
    return round(pct * max_score, 2)


class LLMRequirementMatch(BaseModel):
    """What the LLM returns per requirement. No scores — Python computes those."""

    model_config = ConfigDict(extra="forbid")

    requirement_type: Literal[
        "SKILL", "TOOL", "EXPERIENCE", "RESPONSIBILITY", "DOMAIN",
        "CLEARANCE", "LOCATION", "AUTHORIZATION", "EDUCATION",
        "CERTIFICATION", "OTHER",
    ]
    requirement_importance: Literal["HARD_GATE", "REQUIRED", "RESPONSIBILITY", "PREFERRED"]
    requirement_text: str
    matched: bool
    match_strength: Literal["EXACT", "STRONG", "PARTIAL", "WEAK", "NONE"]
    jd_evidence_quote: Optional[str] = None
    resume_evidence_quote: Optional[str] = None
    explanation: str
    uncertainty_reason: Optional[str] = None

    @model_validator(mode="before")
    @classmethod
    def coerce_matched_boolean(cls, values):
        """Fix LLM confusion where a match_strength string lands in matched.

        e.g. matched="PARTIAL" → matched=True, and backfill match_strength if missing.
        NONE → False; any other strength value → True.
        """
        if not isinstance(values, dict):
            return values

        matched = values.get("matched")
        if isinstance(matched, str):
            upper = matched.upper()
            if upper in MATCH_STRENGTHS:
                values["matched"] = upper != "NONE"
                if not values.get("match_strength"):
                    values["match_strength"] = upper
            elif upper in ("TRUE", "YES"):
                values["matched"] = True
            elif upper in ("FALSE", "NO"):
                values["matched"] = False

        return values

    @model_validator(mode="before")
    @classmethod
    def sanitize_swapped_type_importance(cls, values):
        """Fix LLM confusion where importance values land in requirement_type.

        If requirement_type is one of the REQUIREMENT_IMPORTANCE values
        (HARD_GATE, REQUIRED, PREFERRED) but NOT a valid REQUIREMENT_TYPES
        value, move it to requirement_importance and set requirement_type
        to OTHER.

        RESPONSIBILITY is valid in both enums, so we only move it when
        the existing requirement_importance is missing or invalid.
        """
        if not isinstance(values, dict):
            return values

        rt = values.get("requirement_type")
        ri = values.get("requirement_importance")

        # Values that are ONLY valid as importance (not in REQUIREMENT_TYPES)
        importance_only = {"HARD_GATE", "REQUIRED", "PREFERRED"}

        if rt in importance_only:
            # Move to importance if importance is missing or already invalid
            if ri is None or ri not in REQUIREMENT_IMPORTANCE:
                values["requirement_importance"] = rt
            values["requirement_type"] = "OTHER"

        return values

    @model_validator(mode="after")
    def validate_evidence_for_strong_match(self):
        """No resume evidence quote means match_strength cannot be EXACT or STRONG."""
        if self.match_strength in ("EXACT", "STRONG") and not self.resume_evidence_quote:
            self.match_strength = "PARTIAL"
        
        if self.matched is False:
            self.match_strength = "NONE"
            
        return self


class RequirementMatch(BaseModel):
    """Full requirement match with Python-computed scores."""

    model_config = ConfigDict(extra="forbid")

    requirement_type: str
    requirement_importance: Literal["HARD_GATE", "REQUIRED", "RESPONSIBILITY", "PREFERRED"]
    requirement_text: str
    matched: bool
    match_strength: Literal["EXACT", "STRONG", "PARTIAL", "WEAK", "NONE"]
    jd_evidence_quote: Optional[str] = None
    resume_evidence_quote: Optional[str] = None
    score_awarded: float
    max_score: float
    explanation: str
    uncertainty_reason: Optional[str] = None


def build_requirement_match(llm_match: LLMRequirementMatch) -> RequirementMatch:
    """Transform a validated LLM requirement match into a scored RequirementMatch."""
    max_sc = compute_max_score(llm_match.requirement_importance)
    awarded = compute_score_awarded(llm_match.matched, llm_match.match_strength, max_sc)
    return RequirementMatch(
        requirement_type=llm_match.requirement_type,
        requirement_importance=llm_match.requirement_importance,
        requirement_text=llm_match.requirement_text,
        matched=llm_match.matched,
        match_strength=llm_match.match_strength,
        jd_evidence_quote=llm_match.jd_evidence_quote,
        resume_evidence_quote=llm_match.resume_evidence_quote,
        score_awarded=awarded,
        max_score=max_sc,
        explanation=llm_match.explanation,
        uncertainty_reason=llm_match.uncertainty_reason,
    )


# ─── LLM Output Contract ────────────────────────────────────────────────


class LLMEvaluationResponse(BaseModel):
    """Validated JSON output from the LLM evaluation call.

    extra='forbid' ensures no unvetted fields sneak through.
    All scores are integers 0-100.
    """

    model_config = ConfigDict(extra="forbid")

    # ── dimension scores (0-100) ──
    tech_stack_score: int = Field(..., ge=0, le=100)
    seniority_score: int = Field(..., ge=0, le=100)
    domain_score: int = Field(..., ge=0, le=100)
    clearance_score: int = Field(..., ge=0, le=100)
    overall_fit_score: int = Field(..., ge=0, le=100)

    # ── requirement flags ──
    domain_required: bool
    clearance_required: bool
    explicit_clearance_required: bool = False
    hard_disqualifier: bool
    hard_disqualifier_reason: Optional[str] = None
    sponsorship_conflict: bool = False
    itar_conflict: bool = False

    # ── skill evidence ──
    matched_required_skills: List[str]
    missing_required_skills: List[str]
    matched_preferred_skills: List[str]
    missing_preferred_skills: List[str]
    evidence_quotes: List[str] = []

    # ── reasoning ──
    reasoning: str
    risk_notes: List[str] = []
    recommended_next_action: str

    # ── LLM self-reported (debug only — never used for dashboard) ──
    llm_claimed_ats_score: Optional[float] = Field(None, ge=0, le=100)
    llm_claimed_bucket: Optional[str] = None

    # ── requirement-by-requirement proof (ATS Verification Layer v1) ──
    requirement_matches: List[LLMRequirementMatch] = Field(default_factory=list)


# ─── Python-Computed Evaluation ──────────────────────────────────────────


class ComputedEvaluation(BaseModel):
    """Python-computed evaluation result built from LLMEvaluationResponse.

    computed_ats_score and final_bucket are the ONLY source of truth
    for the dashboard, CSV exports, and the jobs table.
    """

    model_config = ConfigDict(extra="forbid")

    # ── Python-computed fields (source of truth) ──
    computed_ats_score: int = Field(..., ge=0, le=100)
    final_bucket: str  # "QUALIFIED", "AMBIGUOUS", "DISQUALIFIED"

    # ── carried from LLM response ──
    tech_stack_score: int
    seniority_score: int
    domain_score: int
    clearance_score: int
    overall_fit_score: int
    domain_required: bool
    clearance_required: bool
    explicit_clearance_required: bool
    hard_disqualifier: bool
    hard_disqualifier_reason: Optional[str]
    sponsorship_conflict: bool
    itar_conflict: bool
    matched_required_skills: List[str]
    missing_required_skills: List[str]
    matched_preferred_skills: List[str]
    missing_preferred_skills: List[str]
    evidence_quotes: List[str]
    reasoning: str
    risk_notes: List[str]
    recommended_next_action: str
    llm_claimed_ats_score: Optional[float]
    llm_claimed_bucket: Optional[str]

    # ── requirement-by-requirement proof (ATS Verification Layer v1) ──
    requirement_matches: List[RequirementMatch] = Field(default_factory=list)

    # ── metadata ──
    parse_status: str = "valid"


# ─── Scoring Functions ──────────────────────────────────────────────────


def compute_ats_score(
    tech_stack_score: int,
    seniority_score: int,
    domain_score: int,
    clearance_score: int,
    domain_required: bool,
    clearance_required: bool,
) -> int:
    """Weighted ATS score with neutral substitution for unrequired dimensions.

    Formula:
        adjusted_domain   = domain_score   if domain_required   else 70
        adjusted_clearance = clearance_score if clearance_required else 70
        score = round(tech * 0.45 + seniority * 0.30 + domain * 0.15 + clearance * 0.10)
    """
    adjusted_domain = domain_score if domain_required else 70
    adjusted_clearance = clearance_score if clearance_required else 70
    raw = (
        tech_stack_score * 0.45
        + seniority_score * 0.30
        + adjusted_domain * 0.15
        + adjusted_clearance * 0.10
    )
    return round(raw)


def decide_final_bucket(
    computed_ats_score: int,
    tech_stack_score: int,
    seniority_score: int,
    clearance_score: int,
    true_hard_gate_failed: bool,
    sponsorship_conflict: bool,
    itar_conflict: bool,
    explicit_clearance_required: bool,
    requirement_matches: list[RequirementMatch] | None = None,
    mode: str = "practical",
) -> str:
    """Threshold-aware routing with hard-gate overrides based on the active mode.
    
    Modes: strict | practical | aggressive
    """
    if requirement_matches is None:
        requirement_matches = []
        
    # Always block legal/security/work-auth conflicts in ALL modes
    if sponsorship_conflict or itar_conflict or (explicit_clearance_required and clearance_score < 70):
        return "DISQUALIFIED"
        
    if true_hard_gate_failed:
        return "DISQUALIFIED"

    if mode == "strict":
        if computed_ats_score >= 70 and tech_stack_score >= 70 and seniority_score >= 70:
            return "QUALIFIED"
        if 55 <= computed_ats_score < 70:
            return "AMBIGUOUS"
        return "DISQUALIFIED"

    elif mode == "aggressive":
        if computed_ats_score >= 70:
            return "QUALIFIED"
        if computed_ats_score >= 25:
            return "AMBIGUOUS"
        return "DISQUALIFIED"

    else:
        # Practical mode (default)
        if computed_ats_score >= 70 and tech_stack_score >= 70:
            return "QUALIFIED"
            
        if 55 <= computed_ats_score < 70:
            return "AMBIGUOUS"
            
        if 40 <= computed_ats_score < 55:
            # Transferable rescue rule
            transferable_match_count = sum(
                1 for rm in requirement_matches
                if rm.matched 
                and rm.requirement_importance in ("REQUIRED", "RESPONSIBILITY")
                and rm.match_strength in ("PARTIAL", "STRONG", "EXACT")
            )
            if transferable_match_count >= 3:
                return "AMBIGUOUS"
                
        return "DISQUALIFIED"


def build_computed_evaluation(llm_resp: LLMEvaluationResponse, mode: str = "practical") -> ComputedEvaluation:
    """Transform a validated LLM response into a Python-computed evaluation.

    The computed_ats_score and final_bucket are calculated entirely in Python.
    The LLM's self-reported values are preserved as debug fields only.
    """
    score = compute_ats_score(
        tech_stack_score=llm_resp.tech_stack_score,
        seniority_score=llm_resp.seniority_score,
        domain_score=llm_resp.domain_score,
        clearance_score=llm_resp.clearance_score,
        domain_required=llm_resp.domain_required,
        clearance_required=llm_resp.clearance_required,
    )
    
    # Transform LLM requirement matches → Python-scored RequirementMatch objects
    scored_matches = [
        build_requirement_match(m) for m in llm_resp.requirement_matches
    ]
    
    # Evaluate true hard gates from requirement_matches (ignoring LLM boolean if possible)
    true_hard_gate_failed = False
    if mode in ("practical", "aggressive"):
        for rm in scored_matches:
            if rm.requirement_importance == "HARD_GATE" and not rm.matched:
                if rm.requirement_type in ("CLEARANCE", "AUTHORIZATION", "LOCATION", "EDUCATION", "CERTIFICATION"):
                    true_hard_gate_failed = True
                    break
        # Fallback if no requirement matches are provided but hard_disqualifier is true
        if not scored_matches and llm_resp.hard_disqualifier:
            true_hard_gate_failed = True
    else:
        # Strict mode trusts the LLM boolean blindly
        true_hard_gate_failed = llm_resp.hard_disqualifier
    
    bucket = decide_final_bucket(
        computed_ats_score=score,
        tech_stack_score=llm_resp.tech_stack_score,
        seniority_score=llm_resp.seniority_score,
        clearance_score=llm_resp.clearance_score,
        true_hard_gate_failed=true_hard_gate_failed,
        sponsorship_conflict=llm_resp.sponsorship_conflict,
        itar_conflict=llm_resp.itar_conflict,
        explicit_clearance_required=llm_resp.explicit_clearance_required,
        requirement_matches=scored_matches,
        mode=mode,
    )

    return ComputedEvaluation(
        computed_ats_score=score,
        final_bucket=bucket,
        tech_stack_score=llm_resp.tech_stack_score,
        seniority_score=llm_resp.seniority_score,
        domain_score=llm_resp.domain_score,
        clearance_score=llm_resp.clearance_score,
        overall_fit_score=llm_resp.overall_fit_score,
        domain_required=llm_resp.domain_required,
        clearance_required=llm_resp.clearance_required,
        explicit_clearance_required=llm_resp.explicit_clearance_required,
        hard_disqualifier=true_hard_gate_failed,
        hard_disqualifier_reason=llm_resp.hard_disqualifier_reason if true_hard_gate_failed else None,
        sponsorship_conflict=llm_resp.sponsorship_conflict,
        itar_conflict=llm_resp.itar_conflict,
        matched_required_skills=llm_resp.matched_required_skills,
        missing_required_skills=llm_resp.missing_required_skills,
        matched_preferred_skills=llm_resp.matched_preferred_skills,
        missing_preferred_skills=llm_resp.missing_preferred_skills,
        evidence_quotes=llm_resp.evidence_quotes,
        reasoning=llm_resp.reasoning,
        risk_notes=llm_resp.risk_notes,
        recommended_next_action=llm_resp.recommended_next_action,
        llm_claimed_ats_score=llm_resp.llm_claimed_ats_score,
        llm_claimed_bucket=llm_resp.llm_claimed_bucket,
        requirement_matches=scored_matches,
    )
