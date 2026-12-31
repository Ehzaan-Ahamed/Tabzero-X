import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, GitBranch, Play, Plus, ShieldCheck, Trash2, Beaker } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatLocalTime } from '../lib/urlUtils';
import { useToast } from '../contexts/ToastContext';
import { Badge, Button, Dialog, EmptyState, Input, Select } from '../components/ui/Primitives';

interface RuleItem {
  id: string;
  name: string;
  description: string;
  trigger_event: string;
  match_logic: 'ALL' | 'ANY';
  conditions: { field: string; operator: string; value: string }[];
  actions: { type: string; value: string }[];
  is_active: boolean;
  execution_count: number;
  last_executed_at: string | null;
}

interface ExecutionItem {
  id: string;
  rule_name: string;
  trigger_event: string;
  status: string;
  duration_ms: number;
  trace: { passed: boolean; explanation: string }[];
  actions_applied: { type: string; value: string; status: string }[];
  error_message: string;
  executed_at: string;
}

export function AutomationsPage() {
  const { push } = useToast();
  const [rules, setRules] = useState<RuleItem[]>([]);
  const [executions, setExecutions] = useState<ExecutionItem[]>([]);
  const [createOpen, setCreateOpen] = useState(false);

  // Rule builder form
  const [name, setName] = useState('');
  const [logic, setLogic] = useState<'ALL' | 'ANY'>('ALL');
  const [condField, setCondField] = useState('domain');
  const [condOp, setCondOp] = useState('contains');
  const [condVal, setCondVal] = useState('');
  const [actType, setActType] = useState('add_tag');
  const [actVal, setActVal] = useState('');

  // Dry-run tester
  const [testRule, setTestRule] = useState<RuleItem | null>(null);
  const [testUrl, setTestUrl] = useState('https://github.com/fastapi/fastapi/docs');
  const [testTitle, setTestTitle] = useState('FastAPI Docs');
  const [testOutput, setTestOutput] = useState<{ matched: boolean; trace: { passed: boolean; explanation: string }[] } | null>(null);

  const load = useCallback(() => {
    Promise.all([
      apiRequest<RuleItem[]>('/automations/rules'),
      apiRequest<ExecutionItem[]>('/automations/executions'),
    ])
      .then(([r, e]) => {
        setRules(r);
        setExecutions(e);
      })
      .catch((err) => push(err instanceof Error ? err.message : 'Failed to load rules', 'err'));
  }, [push]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/automations/rules', {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim(),
        trigger_event: 'resource.created',
        match_logic: logic,
        conditions: [{ field: condField, operator: condOp, value: condVal.trim() }],
        actions: [{ type: actType, value: actVal.trim() }],
        is_active: true,
      }),
    });
    push('Deterministic rule created.', 'ok');
    setName('');
    setCondVal('');
    setActVal('');
    setCreateOpen(false);
    load();
  }

  async function toggleActive(rule: RuleItem) {
    await apiRequest(`/automations/rules/${rule.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: !rule.is_active }),
    });
    load();
  }

  async function runManual(rule: RuleItem) {
    const res = await apiRequest<{ evaluated: number; matched: number }>(`/automations/rules/${rule.id}/run-manual`, {
      method: 'POST',
    });
    push(`Evaluated ${res.evaluated} resources; ${res.matched} matched.`, 'ok');
    load();
  }

  async function runDryTest(e: React.FormEvent) {
    e.preventDefault();
    if (!testRule) return;
    const res = await apiRequest<{ matched: boolean; trace: { passed: boolean; explanation: string }[] }>(
      `/automations/rules/${testRule.id}/test`,
      {
        method: 'POST',
        body: JSON.stringify({ sample_url: testUrl, sample_title: testTitle }),
      }
    );
    setTestOutput(res);
    load();
  }

  async function deleteRule(id: string) {
    await apiRequest(`/automations/rules/${id}`, { method: 'DELETE' });
    push('Rule removed.', 'ok');
    load();
  }

  return (
    <div className="max-w-7xl mx-auto px-4 lg:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
        <div>
          <h2 className="font-serif text-2xl text-ink-primary">Deterministic Automation Studio</h2>
          <p className="text-xs text-ink-secondary mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-signal-ok" />
            Explicit WHEN → IF → THEN rules with loop prevention (max depth = 1). Zero AI classification.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> New Rule
        </Button>
      </div>

      {rules.length === 0 ? (
        <EmptyState
          icon={<GitBranch className="h-5 w-5" />}
          title="No automation rules configured"
          description="Create explicit domain, URL, or title rules to automatically tag, file into collections, or set reading status on capture."
          action={<Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>Create First Rule</Button>}
        />
      ) : (
        <div className="space-y-4">
          {rules.map((r) => (
            <div key={r.id} className="bg-surface border border-line-subtle rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <GitBranch className="h-4 w-4 text-cobalt" />
                  <h3 className="text-sm font-semibold text-ink-primary">{r.name}</h3>
                  <Badge tone={r.is_active ? 'ok' : 'muted'}>{r.is_active ? 'ACTIVE' : 'PAUSED'}</Badge>
                  <span className="text-[11px] font-mono text-ink-muted tabular-nums">{r.execution_count} runs</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button size="xs" variant="secondary" onClick={() => { setTestRule(r); setTestOutput(null); }}>
                    <Beaker className="h-3 w-3" /> Dry-Run Test
                  </Button>
                  <Button size="xs" variant="secondary" onClick={() => runManual(r)}>
                    <Play className="h-3 w-3" /> Run Now
                  </Button>
                  <Button size="xs" variant="outline" onClick={() => toggleActive(r)}>
                    {r.is_active ? 'Pause' : 'Activate'}
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => deleteRule(r.id)} aria-label="Delete rule">
                    <Trash2 className="h-3.5 w-3.5 text-signal-err" />
                  </Button>
                </div>
              </div>

              {/* Visual WHEN -> IF -> THEN Pipeline */}
              <div className="grid md:grid-cols-[1fr_auto_1.4fr_auto_1.2fr] items-center gap-2 text-xs font-mono">
                <div className="bg-canvas border border-line-subtle rounded p-3">
                  <div className="text-[10px] text-ink-muted uppercase mb-1">WHEN</div>
                  <div className="text-ink-primary">{r.trigger_event}</div>
                </div>
                <ArrowRight className="h-4 w-4 text-ink-muted hidden md:block mx-auto" />
                <div className="bg-canvas border border-line-subtle rounded p-3 space-y-1">
                  <div className="text-[10px] text-ink-muted uppercase">IF ({r.match_logic})</div>
                  {r.conditions.map((c, i) => (
                    <div key={i} className="text-ink-primary">
                      {c.field} <span className="text-cobalt">{c.operator}</span> &quot;{c.value}&quot;
                    </div>
                  ))}
                </div>
                <ArrowRight className="h-4 w-4 text-ink-muted hidden md:block mx-auto" />
                <div className="bg-cobalt-tint border border-cobalt/20 rounded p-3 space-y-1">
                  <div className="text-[10px] text-cobalt uppercase">THEN</div>
                  {r.actions.map((a, i) => (
                    <div key={i} className="text-cobalt">
                      {a.type}: &quot;{a.value}&quot;
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Execution Audit History */}
      <section className="bg-surface border border-line-subtle rounded-lg overflow-hidden">
        <div className="px-5 py-3 bg-canvas border-b border-line-subtle">
          <h3 className="text-xs font-mono uppercase tracking-wider text-ink-muted">Execution History ({executions.length})</h3>
        </div>
        <div className="divide-y divide-line-subtle max-h-80 overflow-y-auto">
          {executions.length === 0 ? (
            <p className="p-6 text-xs text-ink-muted text-center">No executions recorded yet.</p>
          ) : (
            executions.map((ex) => (
              <div key={ex.id} className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <div className="flex items-center gap-2.5">
                  <Badge tone={ex.status === 'matched' ? 'ok' : ex.status === 'failed' ? 'err' : ex.status === 'dry_run' ? 'cobalt' : 'muted'}>
                    {ex.status}
                  </Badge>
                  <span className="text-ink-primary font-sans font-medium">{ex.rule_name}</span>
                  <span className="text-ink-muted">{ex.trigger_event}</span>
                </div>
                <div className="text-[11px] text-ink-muted tabular-nums">
                  {ex.duration_ms.toFixed(1)}ms · {formatLocalTime(ex.executed_at)}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} title="Create Deterministic Rule">
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Rule Name</label>
            <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Organize GitHub Repositories" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Field</label>
              <Select value={condField} onChange={(e) => setCondField(e.target.value)} className="w-full">
                <option value="domain">domain</option>
                <option value="url">url</option>
                <option value="path">path</option>
                <option value="title">title</option>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Operator</label>
              <Select value={condOp} onChange={(e) => setCondOp(e.target.value)} className="w-full">
                <option value="equals">equals</option>
                <option value="contains">contains</option>
                <option value="starts_with">starts_with</option>
                <option value="domain_in">domain_in</option>
                <option value="matches_regex">matches_regex</option>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Value</label>
              <Input required value={condVal} onChange={(e) => setCondVal(e.target.value)} placeholder="github.com" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Action</label>
              <Select value={actType} onChange={(e) => setActType(e.target.value)} className="w-full">
                <option value="add_tag">Add tag</option>
                <option value="add_to_collection">Add to collection</option>
                <option value="set_reading_status">Set reading status</option>
                <option value="pin_resource">Pin resource</option>
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Action Value</label>
              <Input required value={actVal} onChange={(e) => setActVal(e.target.value)} placeholder="engineering" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Create Rule</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={testRule !== null} onClose={() => setTestRule(null)} title={`Dry-Run Tester: ${testRule?.name || ''}`}>
        <form onSubmit={runDryTest} className="space-y-3">
          <Input value={testUrl} onChange={(e) => setTestUrl(e.target.value)} placeholder="https://..." className="font-mono text-xs" />
          <Input value={testTitle} onChange={(e) => setTestTitle(e.target.value)} placeholder="Sample page title" />
          <Button type="submit" variant="primary" size="sm">Evaluate Rule Trace</Button>
          {testOutput && (
            <div className="border border-line-subtle bg-canvas rounded p-3 space-y-2 text-xs font-mono">
              <div className={testOutput.matched ? 'text-signal-ok font-semibold' : 'text-ink-muted font-semibold'}>
                Result: {testOutput.matched ? 'RULE MATCHED' : 'NO MATCH'}
              </div>
              {testOutput.trace.map((tr, idx) => (
                <div key={idx} className={tr.passed ? 'text-signal-ok' : 'text-ink-secondary'}>
                  {tr.explanation}
                </div>
              ))}
            </div>
          )}
        </form>
      </Dialog>
    </div>
  );
}
