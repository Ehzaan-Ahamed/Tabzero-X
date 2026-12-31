const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
  'fbclid', 'gclid', 'gclsrc', 'dclid', 'msclkid', 'yclid', 'igshid', 'mc_cid', 'mc_eid',
  'ref_src', 'ref_url', '_hsenc', '_hsmi', 'mkt_tok',
]);

export interface ClientUrlPreview {
  original: string;
  normalized: string;
  domain: string;
  strippedParams: string[];
  removedFragment: boolean;
  category: string;
}

export function previewNormalizeUrl(raw: string): ClientUrlPreview {
  const trimmed = raw.trim();
  try {
    const withScheme = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
    const u = new URL(withScheme);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const stripped: string[] = [];
    const kept: [string, string][] = [];
    u.searchParams.forEach((v, k) => {
      if (TRACKING_PARAMS.has(k.toLowerCase()) || k.toLowerCase().startsWith('utm_')) {
        stripped.push(k);
      } else {
        kept.push([k, v]);
      }
    });
    kept.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    const params = new URLSearchParams(kept).toString();
    let path = u.pathname.replace(/\/{2,}/g, '/');
    if (path !== '/' && path.endsWith('/')) path = path.slice(0, -1);
    const removedFragment = Boolean(u.hash) && !u.hash.startsWith('#!');
    const normalized = `${u.protocol}//${host}${path}${params ? '?' + params : ''}${u.hash.startsWith('#!') ? u.hash : ''}`;

    let category = 'General Web';
    if (['github.com', 'gitlab.com', 'bitbucket.org'].some((d) => host === d || host.endsWith('.' + d))) {
      category = 'Code & Git';
    } else if (host.startsWith('docs.') || ['react.dev', 'developer.mozilla.org', 'fastapi.tiangolo.com', 'postgresql.org'].some((d) => host.includes(d))) {
      category = 'Documentation';
    } else if (['stackoverflow.com', 'stackexchange.com', 'news.ycombinator.com'].some((d) => host.includes(d))) {
      category = 'Q&A & Forums';
    } else if (['arxiv.org', 'acm.org', 'ieee.org', 'wikipedia.org'].some((d) => host.includes(d))) {
      category = 'Research & Papers';
    } else if (['figma.com', 'linear.app', 'notion.so'].some((d) => host.includes(d))) {
      category = 'Design & Product';
    }
    return {
      original: trimmed,
      normalized,
      domain: host,
      strippedParams: Array.from(new Set(stripped)).sort(),
      removedFragment,
      category,
    };
  } catch {
    return {
      original: trimmed,
      normalized: trimmed,
      domain: 'invalid',
      strippedParams: [],
      removedFragment: false,
      category: 'General Web',
    };
  }
}

/** Parse backend ISO timestamp reliably as UTC even if offset suffix is absent. */
export function parseServerDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  if (!trimmed) return null;
  const hasTz = /[zZ]$|[+-]\d{2}:\d{2}$/.test(trimmed);
  const normalized = hasTz ? trimmed : `${trimmed}Z`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatLocalTime(iso: string | null | undefined): string {
  const d = parseServerDate(iso);
  if (!d) return '—';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatLocalDateTime(iso: string | null | undefined): string {
  const d = parseServerDate(iso);
  if (!d) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatRelativeTime(iso: string | null | undefined): string {
  const d = parseServerDate(iso);
  if (!d) return 'Never';
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}
