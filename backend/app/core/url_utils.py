"""Deterministic URL normalization, domain extraction, fingerprinting, and similarity helpers.

Strictly rule-based. No AI/ML.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from typing import List, Set, Tuple
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

# Well-known analytics / campaign tracking query parameters removed during canonical normalization.
TRACKING_PARAMS: Set[str] = {
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "utm_id",
    "fbclid",
    "gclid",
    "gclsrc",
    "dclid",
    "msclkid",
    "yclid",
    "igshid",
    "mc_cid",
    "mc_eid",
    "ref_src",
    "ref_url",
    "_hsenc",
    "_hsmi",
    "mkt_tok",
    "oly_anon_id",
    "oly_enc_id",
    "vero_id",
}

_TOKEN_RE = re.compile(r"[a-z0-9]+")


@dataclass(frozen=True)
class NormalizedUrlResult:
    original_url: str
    normalized_url: str
    domain: str
    path: str
    fingerprint: str
    stripped_params: List[str]
    removed_fragment: bool
    is_valid_http: bool


def normalize_url(raw_url: str) -> NormalizedUrlResult:
    original = (raw_url or "").strip()
    if not original:
        return NormalizedUrlResult(
            original_url="",
            normalized_url="",
            domain="",
            path="",
            fingerprint=hashlib.sha256(b"").hexdigest(),
            stripped_params=[],
            removed_fragment=False,
            is_valid_http=False,
        )

    # Support safe protocol-relative or missing scheme gracefully for user-typed domains
    candidate = original
    if "://" not in candidate and not candidate.startswith(("about:", "chrome:", "file:", "mailto:", "javascript:")):
        candidate = f"https://{candidate}"

    parts = urlsplit(candidate)
    scheme = parts.scheme.lower()
    is_http = scheme in {"http", "https"}

    if not is_http:
        fp = hashlib.sha256(original.encode("utf-8")).hexdigest()
        return NormalizedUrlResult(
            original_url=original,
            normalized_url=original,
            domain=scheme or "internal",
            path=parts.path,
            fingerprint=fp,
            stripped_params=[],
            removed_fragment=False,
            is_valid_http=False,
        )

    host = (parts.hostname or "").lower()
    if host.startswith("www.") and len(host) > 4:
        canonical_host = host[4:]
    else:
        canonical_host = host

    port = parts.port
    if (scheme == "http" and port == 80) or (scheme == "https" and port == 443):
        port = None
    netloc = f"{canonical_host}:{port}" if port else canonical_host

    path = parts.path or "/"
    # Collapse duplicate slashes in path
    path = re.sub(r"/{2,}", "/", path)
    if path != "/" and path.endswith("/"):
        path = path[:-1]

    stripped_params: List[str] = []
    kept_params: List[Tuple[str, str]] = []
    if parts.query:
        for k, v in parse_qsl(parts.query, keep_blank_values=True):
            kl = k.lower()
            if kl in TRACKING_PARAMS or kl.startswith("utm_"):
                stripped_params.append(k)
            else:
                kept_params.append((k, v))
        kept_params.sort(key=lambda pair: (pair[0].lower(), pair[1]))

    query = urlencode(kept_params, doseq=True)

    # Preserve hashbang SPA routes (`#!/...`), drop ordinary section anchors
    fragment = parts.fragment if parts.fragment.startswith("!") else ""
    removed_fragment = bool(parts.fragment) and not fragment

    normalized = urlunsplit((scheme, netloc, path, query, fragment))
    fingerprint = hashlib.sha256(normalized.encode("utf-8")).hexdigest()

    return NormalizedUrlResult(
        original_url=original,
        normalized_url=normalized,
        domain=canonical_host or "unknown",
        path=path,
        fingerprint=fingerprint,
        stripped_params=sorted(set(stripped_params)),
        removed_fragment=removed_fragment,
        is_valid_http=True,
    )


def extract_domain(raw_url: str) -> str:
    return normalize_url(raw_url).domain


def tokenize_text(text: str) -> Set[str]:
    if not text:
        return set()
    return {t for t in _TOKEN_RE.findall(text.lower()) if len(t) >= 2}


def jaccard_similarity(a: Set[str], b: Set[str]) -> float:
    if not a or not b:
        return 0.0
    inter = len(a & b)
    union = len(a | b)
    return inter / union if union else 0.0


def levenshtein_distance(a: str, b: str, max_distance: int = 2) -> int:
    """Bounded Levenshtein edit distance with early exit."""
    if a == b:
        return 0
    if abs(len(a) - len(b)) > max_distance:
        return max_distance + 1
    if len(a) > len(b):
        a, b = b, a
    prev = list(range(len(a) + 1))
    for i, cb in enumerate(b, start=1):
        curr = [i]
        row_min = i
        for j, ca in enumerate(a, start=1):
            cost = 0 if ca == cb else 1
            val = min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
            curr.append(val)
            if val < row_min:
                row_min = val
        if row_min > max_distance:
            return max_distance + 1
        prev = curr
    return prev[-1]


# Built-in deterministic domain category mapping used by Browser Intelligence default rules.
DOMAIN_CATEGORY_RULES: List[Tuple[str, List[str]]] = [
    ("Code & Git", ["github.com", "gitlab.com", "bitbucket.org", "dev.azure.com"]),
    ("Documentation", ["docs.python.org", "developer.mozilla.org", "react.dev", "fastapi.tiangolo.com", "postgresql.org", "typescriptlang.org", "vitejs.dev", "tailwindcss.com", "docs."]),
    ("Q&A & Forums", ["stackoverflow.com", "stackexchange.com", "serverfault.com", "superuser.com", "news.ycombinator.com", "reddit.com"]),
    ("Research & Papers", ["arxiv.org", "scholar.google.com", "acm.org", "ieee.org", "pubmed.ncbi.nlm.nih.gov", "nature.com", "wikipedia.org"]),
    ("Cloud & Ops", ["aws.amazon.com", "console.cloud.google.com", "portal.azure.com", "vercel.com", "cloudflare.com", "docker.com", "kubernetes.io"]),
    ("Design & Product", ["figma.com", "linear.app", "notion.so", "atlassian.net", "jira.com", "miro.com"]),
    ("Communication", ["slack.com", "mail.google.com", "outlook.office.com", "teams.microsoft.com", "discord.com"]),
]


def classify_domain_deterministic(domain: str, url: str = "") -> str:
    d = (domain or "").lower()
    u = (url or "").lower()
    for category, patterns in DOMAIN_CATEGORY_RULES:
        for pat in patterns:
            if pat.endswith("."):
                if d.startswith(pat):
                    return category
            elif d == pat or d.endswith(f".{pat}"):
                return category
    if "/docs" in u or "/documentation" in u or "/api-ref" in u:
        return "Documentation"
    return "General Web"
