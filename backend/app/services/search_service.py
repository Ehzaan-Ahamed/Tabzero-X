"""Deterministic, explainable keyword, phrase, tag, and bounded edit-distance search engine.

Zero AI, zero embeddings, zero ML. Every result reports explicit match_reasons.
"""
from __future__ import annotations

import re
from typing import Dict, List, Tuple

from app.core.url_utils import levenshtein_distance, tokenize_text
from app.db.models import KnowledgeResource

_PHRASE_RE = re.compile(r'"([^"]+)"')


def parse_query(query: str) -> Tuple[List[str], List[str]]:
    """Return (exact_phrases, tokens)."""
    raw = (query or "").strip()
    if not raw:
        return [], []
    phrases = [p.strip().lower() for p in _PHRASE_RE.findall(raw) if p.strip()]
    remainder = _PHRASE_RE.sub(" ", raw)
    tokens = sorted(tokenize_text(remainder))
    return phrases, tokens


def score_resource(
    resource: KnowledgeResource,
    tag_names: List[str],
    notes_text: str,
    phrases: List[str],
    tokens: List[str],
) -> Tuple[float, List[str]]:
    """Compute a deterministic relevance score and explicit list of match reasons."""
    if not phrases and not tokens:
        return 1.0, []

    title_l = (resource.title or "").lower()
    url_l = (resource.url or "").lower()
    domain_l = (resource.domain or "").lower()
    desc_l = (resource.description or "").lower()
    content_l = (resource.content_text or "").lower()
    notes_l = (notes_text or "").lower()
    tags_l = [t.lower() for t in tag_names]

    title_tokens = tokenize_text(title_l)
    content_tokens = tokenize_text(f"{desc_l} {content_l} {notes_l}")

    score = 0.0
    reasons: List[str] = []

    for phrase in phrases:
        matched_any = False
        if phrase in title_l:
            score += 10.0
            reasons.append(f'Exact phrase "{phrase}" in title')
            matched_any = True
        if phrase in content_l or phrase in desc_l:
            score += 6.0
            reasons.append(f'Exact phrase "{phrase}" in content')
            matched_any = True
        if phrase in notes_l:
            score += 5.0
            reasons.append(f'Exact phrase "{phrase}" in notes')
            matched_any = True
        if phrase in url_l:
            score += 4.0
            reasons.append(f'Exact phrase "{phrase}" in URL')
            matched_any = True
        if not matched_any:
            return 0.0, []

    for token in tokens:
        token_hit = False
        if token in domain_l:
            score += 6.0
            reasons.append(f"Domain contains '{token}'")
            token_hit = True
        if token in title_l:
            score += 5.0
            reasons.append(f"Title matches '{token}'")
            token_hit = True
        if any(token == t or token in t for t in tags_l):
            score += 4.5
            reasons.append(f"Tag matches '{token}'")
            token_hit = True
        if token in notes_l:
            score += 3.0
            reasons.append(f"Notes mention '{token}'")
            token_hit = True
        if token in desc_l or token in content_l:
            score += 2.5
            reasons.append(f"Content matches '{token}'")
            token_hit = True
        if token in url_l and not (token in domain_l):
            score += 2.0
            reasons.append(f"URL path matches '{token}'")
            token_hit = True

        # Bounded edit-distance typo tolerance for longer tokens
        if not token_hit and len(token) >= 4:
            max_d = 1 if len(token) < 7 else 2
            for cand in title_tokens:
                if abs(len(cand) - len(token)) <= max_d and levenshtein_distance(token, cand, max_d) <= max_d:
                    score += 1.5
                    reasons.append(f"Fuzzy title match '{cand}' ≈ '{token}'")
                    token_hit = True
                    break
            if not token_hit:
                for cand in content_tokens:
                    if abs(len(cand) - len(token)) <= max_d and levenshtein_distance(token, cand, max_d) <= max_d:
                        score += 1.0
                        reasons.append(f"Fuzzy content match '{cand}' ≈ '{token}'")
                        token_hit = True
                        break

    # Deduplicate reasons while preserving order
    seen: Dict[str, bool] = {}
    unique_reasons: List[str] = []
    for r in reasons:
        if r not in seen:
            seen[r] = True
            unique_reasons.append(r)

    return score, unique_reasons[:6]
