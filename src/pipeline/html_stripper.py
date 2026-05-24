import re
import html


def looks_like_html(raw: str) -> bool:
    return bool(re.search(r'<[a-z][\s\S]*>', raw, re.IGNORECASE))


def strip_html(raw: str | None) -> str | None:
    if not raw:
        return None
    s = raw.strip()
    if not s:
        return None

    # Remove script and style blocks entirely
    s = re.sub(r'<script\b[^<]*(?:(?!<\/script>)<[^<])*<\/script>', '', s, flags=re.IGNORECASE | re.DOTALL)
    s = re.sub(r'<style\b[^<]*(?:(?!<\/style>)<[^<])*<\/style>', '', s, flags=re.IGNORECASE | re.DOTALL)

    # Block-level closing tags → newline (preserve paragraph structure)
    s = re.sub(r'<br\s*/?>', '\n', s, flags=re.IGNORECASE)
    s = re.sub(r'<\/(?:p|div|li|h[1-6]|tr|table|section|article)\s*>', '\n', s, flags=re.IGNORECASE)
    s = re.sub(r'<\/(?:ul|ol)\s*>', '\n', s, flags=re.IGNORECASE)

    # Strip all remaining tags
    s = re.sub(r'<[^>]+>', '', s)

    # Decode HTML entities (&amp; &lt; &nbsp; &#123; &#x1F; etc.)
    s = html.unescape(s)

    # Non-breaking space → regular space
    s = s.replace(' ', ' ')

    # Normalize whitespace
    s = re.sub(r'[ \t]+\n', '\n', s)       # trailing spaces before newlines
    s = re.sub(r'\n{3,}', '\n\n', s)       # 3+ newlines → 2
    s = re.sub(r'[ \t]{2,}', ' ', s)       # multiple spaces → single
    s = s.strip()

    return s if s else None
