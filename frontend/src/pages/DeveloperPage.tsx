import React, { useCallback, useEffect, useState } from 'react';
import { Code2, Copy, Key, Play, Plus, Trash2, Webhook } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useToast } from '../contexts/ToastContext';
import { Badge, Button, Dialog, Input } from '../components/ui/Primitives';

interface DevOverview {
  api_prefix: string;
  rate_limit_per_minute: number;
  auth_methods: string[];
  api_keys: { id: string; name: string; key_prefix: string; scopes: string[]; is_active: boolean; request_count: number; last_used_at: string | null }[];
  webhooks: { id: string; name: string; target_url: string; events: string[]; is_active: boolean }[];
}

export function DeveloperPage() {
  const { push } = useToast();
  const [data, setData] = useState<DevOverview | null>(null);
  const [keyOpen, setKeyOpen] = useState(false);
  const [keyName, setKeyName] = useState('');
  const [newPlainKey, setNewPlainKey] = useState('');

  const [whOpen, setWhOpen] = useState(false);
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');

  const [testerPath, setTesterPath] = useState('/resources');
  const [testerOutput, setTesterOutput] = useState('');

  const load = useCallback(() => {
    apiRequest<DevOverview>('/developer/overview')
      .then(setData)
      .catch((err) => push(err instanceof Error ? err.message : 'Failed to load developer portal', 'err'));
  }, [push]);

  useEffect(() => {
    load();
  }, [load]);

  async function createKey(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiRequest<{ plaintext_key: string }>('/developer/api-keys', {
      method: 'POST',
      body: JSON.stringify({ name: keyName.trim() }),
    });
    setNewPlainKey(res.plaintext_key);
    setKeyName('');
    push('API key created. Copy it now — it is hashed and never shown again.', 'ok');
    load();
  }

  async function revokeKey(id: string) {
    await apiRequest(`/developer/api-keys/${id}`, { method: 'DELETE' });
    push('API key revoked immediately.', 'ok');
    load();
  }

  async function createWebhook(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/developer/webhooks', {
      method: 'POST',
      body: JSON.stringify({ name: whName.trim(), target_url: whUrl.trim() }),
    });
    setWhName('');
    setWhUrl('');
    setWhOpen(false);
    push('Webhook registered.', 'ok');
    load();
  }

  async function runTester() {
    try {
      const res = await apiRequest(testerPath);
      setTesterOutput(JSON.stringify(res, null, 2).slice(0, 2200));
    } catch (err) {
      setTesterOutput(`ERROR: ${err instanceof Error ? err.message : 'Failed'}`);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 lg:px-8 py-6 grid lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Technical Documentation */}
      <div className="lg:col-span-6 space-y-6">
        <div className="border-b border-line-subtle pb-4">
          <h2 className="font-serif text-2xl text-ink-primary flex items-center gap-2">
            <Code2 className="h-5 w-5 text-cobalt" /> Developer API Portal
          </h2>
          <p className="text-xs text-ink-secondary mt-1">
            Base prefix: <code className="font-mono bg-recessed px-1 rounded">{data?.api_prefix || '/api/v1'}</code> · Rate limit: <code className="font-mono">{data?.rate_limit_per_minute ?? 240}/min</code>
          </p>
        </div>

        <section className="bg-surface border border-line-subtle rounded-lg p-5 space-y-3 text-xs">
          <h3 className="font-mono uppercase tracking-wider text-ink-muted">Authentication</h3>
          <pre className="bg-[#090C10] border border-line-subtle text-[#E2E8F0] rounded-xl p-3.5 overflow-x-auto font-mono text-[11px] leading-relaxed">
{`curl -H "X-API-Key: tzx_live_your_key" \\
  http://localhost:8000/api/v1/resources?q=postgresql`}
          </pre>
        </section>

        <section className="bg-surface border border-line-subtle rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-canvas border-b border-line-subtle text-[11px] font-mono uppercase text-ink-muted">Core Endpoints</div>
          <div className="divide-y divide-line-subtle text-xs font-mono">
            {[
              ['GET', '/resources', 'Full-text deterministic vault search + match_reasons'],
              ['POST', '/resources', 'Capture URL/note and trigger automation rules'],
              ['POST', '/browser/sync', 'Sync Chrome windows/tabs from MV3 extension'],
              ['GET', '/sessions', 'List saved browser snapshots'],
              ['POST', '/sessions/{id}/restore', 'Restore session with duplicate prevention'],
              ['GET', '/analytics/summary', 'Workspace event-derived analytics'],
            ].map(([m, p, d]) => (
              <div key={p + m} className="px-4 py-2.5 flex flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <Badge tone={m === 'GET' ? 'ok' : 'cobalt'}>{m}</Badge>
                  <span className="text-ink-primary">{p}</span>
                </div>
                <span className="font-sans text-[11px] text-ink-muted">{d}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Live Request Tester */}
        <section className="bg-surface border border-line-subtle rounded-lg p-4 space-y-3">
          <h3 className="text-xs font-mono uppercase text-ink-muted">Live API Console (Uses Active Auth)</h3>
          <div className="flex gap-2">
            <Input value={testerPath} onChange={(e) => setTesterPath(e.target.value)} className="font-mono text-xs h-8" />
            <Button size="sm" variant="primary" onClick={runTester}><Play className="h-3.5 w-3.5" /> Send</Button>
          </div>
          {testerOutput && (
            <pre className="bg-[#090C10] border border-line-subtle text-[#34D399] rounded-xl p-3 text-[11px] font-mono max-h-64 overflow-auto">
              {testerOutput}
            </pre>
          )}
        </section>
      </div>

      {/* Right Column: Real API Keys & Webhooks */}
      <div className="lg:col-span-6 space-y-6">
        <section className="bg-surface border border-line-subtle rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-line-subtle flex items-center justify-between">
            <h3 className="text-xs font-mono uppercase text-ink-muted flex items-center gap-1.5">
              <Key className="h-3.5 w-3.5" /> API Keys
            </h3>
            <Button size="xs" variant="primary" onClick={() => { setNewPlainKey(''); setKeyOpen(true); }}>
              <Plus className="h-3 w-3" /> Create Key
            </Button>
          </div>
          <div className="divide-y divide-line-subtle">
            {data?.api_keys.map((k) => (
              <div key={k.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium text-ink-primary flex items-center gap-2">
                    {k.name}
                    <Badge tone={k.is_active ? 'ok' : 'err'}>{k.is_active ? 'active' : 'revoked'}</Badge>
                  </div>
                  <div className="font-mono text-[11px] text-ink-muted">{k.key_prefix}… · {k.request_count} reqs</div>
                </div>
                {k.is_active && (
                  <Button size="xs" variant="ghost" onClick={() => revokeKey(k.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-signal-err" />
                  </Button>
                )}
              </div>
            ))}
            {data?.api_keys.length === 0 && <p className="p-6 text-xs text-ink-muted text-center">No API keys created yet.</p>}
          </div>
        </section>

        <section className="bg-surface border border-line-subtle rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-line-subtle flex items-center justify-between">
            <h3 className="text-xs font-mono uppercase text-ink-muted flex items-center gap-1.5">
              <Webhook className="h-3.5 w-3.5" /> Outbound Webhooks
            </h3>
            <Button size="xs" variant="secondary" onClick={() => setWhOpen(true)}>
              <Plus className="h-3 w-3" /> Add Endpoint
            </Button>
          </div>
          <div className="divide-y divide-line-subtle">
            {data?.webhooks.map((w) => (
              <div key={w.id} className="px-4 py-3 text-xs space-y-0.5">
                <div className="font-medium text-ink-primary">{w.name}</div>
                <div className="font-mono text-[11px] text-ink-muted truncate">{w.target_url}</div>
              </div>
            ))}
            {data?.webhooks.length === 0 && <p className="p-6 text-xs text-ink-muted text-center">No webhooks registered.</p>}
          </div>
        </section>
      </div>

      <Dialog open={keyOpen} onClose={() => setKeyOpen(false)} title="Create API Key">
        <form onSubmit={createKey} className="space-y-3">
          <Input required value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="Chrome Extension / CI Sync" />
          {newPlainKey && (
            <div className="bg-signal-warnTint border border-signal-warn/30 rounded p-3 text-xs space-y-1.5">
              <div className="font-semibold text-signal-warn">Shown once — store safely!</div>
              <div className="flex items-center gap-2 font-mono text-[11px] bg-surface border border-line-subtle rounded p-2 break-all">
                <span className="flex-1">{newPlainKey}</span>
                <button type="button" onClick={() => { navigator.clipboard?.writeText(newPlainKey); push('Copied!', 'ok'); }} className="text-cobalt">
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setKeyOpen(false)}>Close</Button>
            <Button type="submit" variant="primary">Generate Key</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={whOpen} onClose={() => setWhOpen(false)} title="Register Outbound Webhook">
        <form onSubmit={createWebhook} className="space-y-3">
          <Input required value={whName} onChange={(e) => setWhName(e.target.value)} placeholder="Slack Digest Relay" />
          <Input required type="url" value={whUrl} onChange={(e) => setWhUrl(e.target.value)} placeholder="https://example.com/webhooks/tabzero" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setWhOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Register</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
