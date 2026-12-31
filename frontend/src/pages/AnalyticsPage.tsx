import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Area,
  AreaChart,
} from 'recharts';
import { ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useToast } from '../contexts/ToastContext';

interface AnalyticsData {
  privacy_notice: string;
  totals: {
    resources: number;
    open_tabs: number;
    saved_sessions: number;
    research_projects: number;
    collections: number;
    reading_minutes: number;
    duplicate_tabs: number;
    duplicate_resources: number;
    total_session_restores: number;
  };
  reading_breakdown: { unread: number; in_progress: number; completed: number };
  top_domains: { domain: string; count: number }[];
  collection_usage: { name: string; count: number }[];
  capture_trend: { date: string; count: number }[];
}

export function AnalyticsPage() {
  const { push } = useToast();
  const [data, setData] = useState<AnalyticsData | null>(null);

  useEffect(() => {
    apiRequest<AnalyticsData>('/analytics/summary')
      .then(setData)
      .catch((err) => push(err instanceof Error ? err.message : 'Failed to load analytics', 'err'));
  }, [push]);

  if (!data) {
    return <div className="p-10 text-center text-xs font-mono text-ink-muted">Computing real workspace metrics...</div>;
  }

  const readingRows = [
    { name: 'Unread', count: data.reading_breakdown.unread },
    { name: 'In Progress', count: data.reading_breakdown.in_progress },
    { name: 'Completed', count: data.reading_breakdown.completed },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 lg:px-8 py-6 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line-subtle pb-4">
        <div>
          <h2 className="font-serif text-3xl text-ink-primary">Workspace Analytics Report</h2>
          <p className="text-xs text-ink-secondary mt-1">Derived exclusively from persisted records in your active workspace.</p>
        </div>
        <div className="flex items-center gap-2 text-[11px] bg-signal-okTint border border-signal-ok/25 text-signal-ok rounded px-3 py-1.5 max-w-md">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>{data.privacy_notice}</span>
        </div>
      </div>

      {/* Editorial Ledger Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 border border-line-subtle bg-surface divide-y sm:divide-y-0 sm:divide-x divide-line-subtle">
        {[
          ['Vault Resources', data.totals.resources],
          ['Open Tabs', data.totals.open_tabs],
          ['Duplicates Found', data.totals.duplicate_tabs + data.totals.duplicate_resources],
          ['Session Restores', data.totals.total_session_restores],
          ['Reading Logged', `${data.totals.reading_minutes}m`],
        ].map(([label, val]) => (
          <div key={label as string} className="p-4">
            <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">{label}</div>
            <div className="font-serif text-3xl text-ink-primary mt-1 tabular-nums">{val}</div>
          </div>
        ))}
      </div>

      {/* Capture Trend Chart */}
      <section className="bg-surface border border-line-subtle rounded-lg p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-mono uppercase tracking-wider text-ink-muted">Resource Captures — Last 14 Days</h3>
          <span className="text-[11px] font-mono text-ink-muted">Source: knowledge_resources.created_at</span>
        </div>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.capture_trend}>
              <CartesianGrid stroke="rgba(24,28,32,0.10)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tickFormatter={(v) => String(v).slice(5)} tick={{ fontSize: 11, fill: '#666C70' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#666C70' }} />
              <Tooltip contentStyle={{ fontSize: 12, borderColor: 'rgba(24,28,32,0.14)', borderWidth: 1, background: '#FCFAF6', color: '#1A1D1F', borderRadius: 8 }} />
              <Area type="monotone" dataKey="count" stroke="#B84A27" fill="rgba(184,74,39,0.14)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Top Saved Domains */}
        <section className="bg-surface border border-line-subtle rounded-lg p-5 space-y-3">
          <h3 className="text-xs font-mono uppercase tracking-wider text-ink-muted">Frequently Saved Domains</h3>
          {data.top_domains.length === 0 ? (
            <p className="text-xs text-ink-muted py-8 text-center">No external domains captured yet.</p>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.top_domains} layout="vertical" margin={{ left: 16, right: 12 }}>
                  <CartesianGrid stroke="rgba(24,28,32,0.10)" strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#666C70' }} />
                  <YAxis dataKey="domain" type="category" width={155} tick={{ fontSize: 11, fill: '#1A1D1F' }} />
                  <Tooltip contentStyle={{ fontSize: 12, borderColor: 'rgba(24,28,32,0.14)', borderWidth: 1, background: '#FCFAF6', color: '#1A1D1F', borderRadius: 8 }} />
                  <Bar dataKey="count" fill="#2754A8" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Reading Completion Breakdown */}
        <section className="bg-surface border border-line-subtle rounded-lg p-5 space-y-3">
          <h3 className="text-xs font-mono uppercase tracking-wider text-ink-muted">Reading Completion Status</h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={readingRows}>
                <CartesianGrid stroke="rgba(24,28,32,0.10)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#1A1D1F' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#666C70' }} />
                <Tooltip contentStyle={{ fontSize: 12, borderColor: 'rgba(24,28,32,0.14)', borderWidth: 1, background: '#FCFAF6', color: '#1A1D1F', borderRadius: 8 }} />
                <Bar dataKey="count" fill="#1B6B53" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Collection Usage Table */}
      <section className="bg-surface border border-line-subtle rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-line-subtle bg-canvas">
          <h3 className="text-xs font-mono uppercase tracking-wider text-ink-muted">Collection Usage Breakdown</h3>
        </div>
        <div className="divide-y divide-line-subtle">
          {data.collection_usage.length === 0 ? (
            <p className="p-6 text-xs text-ink-muted text-center">No collections created yet.</p>
          ) : (
            data.collection_usage.map((c) => (
              <div key={c.name} className="px-5 py-2.5 flex items-center justify-between text-xs">
                <span className="font-medium text-ink-primary">{c.name}</span>
                <span className="font-mono tabular-nums text-ink-secondary">{c.count} item(s)</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
