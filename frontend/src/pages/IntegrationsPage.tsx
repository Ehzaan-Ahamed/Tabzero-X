import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Plug, RefreshCw, Unplug } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useToast } from '../contexts/ToastContext';
import { Badge, Button, Dialog, Input } from '../components/ui/Primitives';

interface IntegrationItem {
  provider: string;
  name: string;
  category: string;
  auth_type: string;
  description: string;
  required_fields: string[];
  supports_live_test: boolean;
  docs_url: string;
  status: 'not_configured' | 'configured' | 'connected' | 'error';
  has_credentials: boolean;
  last_tested_at: string | null;
  last_error: string;
}

export function IntegrationsPage() {
  const { push } = useToast();
  const [items, setItems] = useState<IntegrationItem[]>([]);
  const [active, setActive] = useState<IntegrationItem | null>(null);
  const [creds, setCreds] = useState<Record<string, string>>({});
  const [testing, setTesting] = useState<string | null>(null);

  const load = useCallback(() => {
    apiRequest<IntegrationItem[]>('/integrations')
      .then(setItems)
      .catch((err) => push(err instanceof Error ? err.message : 'Failed to load integrations', 'err'));
  }, [push]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!active) return;
    await apiRequest(`/integrations/${active.provider}/configure`, {
      method: 'POST',
      body: JSON.stringify({ credentials: creds, config: {} }),
    });
    push(`Saved encrypted credentials for ${active.name}. Run Test Connection to verify.`, 'ok');
    setActive(null);
    setCreds({});
    load();
  }

  async function testConn(provider: string) {
    setTesting(provider);
    try {
      const res = await apiRequest<{ ok: boolean; status: string; message: string }>(`/integrations/${provider}/test`, {
        method: 'POST',
      });
      push(res.message, res.ok ? 'ok' : res.status === 'configured' ? 'info' : 'warn');
      load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Test failed', 'err');
    } finally {
      setTesting(null);
    }
  }

  async function disconnect(provider: string) {
    await apiRequest(`/integrations/${provider}`, { method: 'DELETE' });
    push('Integration disconnected and credentials cleared.', 'ok');
    load();
  }

  const toneMap = {
    connected: 'ok' as const,
    configured: 'warn' as const,
    error: 'err' as const,
    not_configured: 'muted' as const,
  };

  return (
    <div className="max-w-6xl mx-auto px-4 lg:px-8 py-6 space-y-6">
      <div className="border-b border-line-subtle pb-4">
        <h2 className="font-serif text-2xl text-ink-primary">Integration Center</h2>
        <p className="text-xs text-ink-secondary mt-1">
          Every connector operates independently with Fernet-encrypted credentials. Status reads <strong>connected</strong> only after a live provider verification succeeds.
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {items.map((it) => (
          <div key={it.provider} className="bg-surface border border-line-subtle rounded-lg p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-ink-primary flex items-center gap-2">
                    <Plug className="h-4 w-4 text-cobalt" />
                    {it.name}
                  </h3>
                  <div className="text-[11px] font-mono text-ink-muted mt-0.5">
                    {it.category} · {it.auth_type}
                  </div>
                </div>
                <Badge tone={toneMap[it.status]}>{it.status.replace('_', ' ')}</Badge>
              </div>
              <p className="text-xs text-ink-secondary leading-relaxed">{it.description}</p>
              {it.last_error && (
                <div className="text-[11px] font-mono text-signal-warn bg-signal-warnTint/50 border border-signal-warn/25 rounded px-2.5 py-1.5">
                  {it.last_error}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-line-subtle">
              <a href={it.docs_url} target="_blank" rel="noreferrer" className="text-[11px] font-mono text-ink-muted hover:text-cobalt inline-flex items-center gap-1">
                API Docs <ExternalLink className="h-3 w-3" />
              </a>
              <div className="flex items-center gap-1.5">
                {it.has_credentials && (
                  <Button size="xs" variant="ghost" onClick={() => disconnect(it.provider)} aria-label={`Disconnect ${it.name}`}>
                    <Unplug className="h-3 w-3" />
                  </Button>
                )}
                <Button size="xs" variant="secondary" onClick={() => testConn(it.provider)} disabled={testing === it.provider}>
                  <RefreshCw className={`h-3 w-3 ${testing === it.provider ? 'animate-spin' : ''}`} /> Test
                </Button>
                <Button size="xs" variant="primary" onClick={() => { setActive(it); setCreds({}); }}>
                  Configure
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Dialog
        open={active !== null}
        onClose={() => setActive(null)}
        title={`Configure ${active?.name || ''}`}
        description="Credentials are encrypted with Fernet before storage and never returned to the browser."
      >
        <form onSubmit={saveConfig} className="space-y-3">
          {active?.required_fields.map((field) => (
            <div key={field}>
              <label className="block text-xs font-mono text-ink-secondary mb-1">{field}</label>
              <Input
                type={field.includes('token') || field.includes('secret') ? 'password' : 'text'}
                required
                value={creds[field] || ''}
                onChange={(e) => setCreds((p) => ({ ...p, [field]: e.target.value }))}
                placeholder={`Enter ${field}`}
              />
            </div>
          ))}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setActive(null)}>Cancel</Button>
            <Button type="submit" variant="primary">Save Encrypted Credentials</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
