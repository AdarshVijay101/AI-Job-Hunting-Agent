import re

# Ordered by specificity — first match wins
_PATTERNS = [
    # "Remote" standalone (whole word, case-insensitive)
    r'\b((?:fully\s+)?remote)\b',
    # "Hybrid – City, ST" or "Hybrid - City"
    r'\bhybrid[\s\-–]+([A-Za-z\s]+,\s*[A-Z]{2})\b',
    # City, ST  (e.g. "Austin, TX" / "New York, NY")
    r'\b([A-Z][A-Za-z\s]{1,30},\s*[A-Z]{2})\b',
    # City, State spelled out (e.g. "Austin, Texas")
    r'\b([A-Z][A-Za-z\s]{1,30},\s*[A-Z][a-z]{3,})\b',
]

_COMPILED = [re.compile(p, re.IGNORECASE) for p in _PATTERNS]


def resolve_location(apify_location: str | None, jd: str | None) -> str | None:
    """
    Returns apify_location if non-empty.
    Falls back to regex scan of jd if apify_location is null/empty.
    Returns None if nothing found.
    """
    if apify_location and apify_location.strip():
        return apify_location.strip()

    if not jd:
        return None

    for pattern in _COMPILED:
        match = pattern.search(jd)
        if match:
            return match.group(1).strip()

    return None
