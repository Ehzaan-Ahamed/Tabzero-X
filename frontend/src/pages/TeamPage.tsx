import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Check, Copy, Mail, Plus, Shield, Users } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatLocalDateTime } from '../lib/urlUtils';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { Badge, Button, Dialog, EmptyState, Input, Select } from '../components/ui/Primitives';

interface OrgListItem {
  id: string;
  name: string;
  slug: string;
  my_role: string;
  workspace_id: string | null;
  member_count: number;
  team_count: number;
}

interface OrgDetail extends OrgListItem {
  description: string;
  members: { membership_id: string; user_id: string; email: string; full_name: string; role: string; joined_at: string }[];
  teams: { id: string; name: string; description: string }[];
  invitations: { id: string; email: string; role: string; status: string; expires_at: string }[];
  shared_collections: { id: string; name: string; share_permission: string }[];
  shared_projects: { id: string; name: string; status: string }[];
  activity: { id: string; action: string; target_type: string; created_at: string }[];
}

export function TeamPage() {
  const { refreshContext, switchWorkspace } = useAuth();
  const { push } = useToast();
  const [orgs, setOrgs] = useState<OrgListItem[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [detail, setDetail] = useState<OrgDetail | null>(null);
  const [tab, setTab] = useState<'members' | 'teams' | 'shared' | 'activity'>('members');

  const [createOrgOpen, setCreateOrgOpen] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [orgDesc, setOrgDesc] = useState('');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState('member');
  const [lastToken, setLastToken] = useState('');

  const [acceptOpen, setAcceptOpen] = useState(false);
  const [acceptToken, setAcceptToken] = useState('');

  const [teamName, setTeamName] = useState('');

  const loadOrgs = useCallback(() => {
    apiRequest<OrgListItem[]>('/teams/organizations')
      .then((list) => {
        setOrgs(list);
        if (list.length > 0 && (!activeOrgId || !list.some((o) => o.id === activeOrgId))) {
          setActiveOrgId(list[0].id);
        }
      })
      .catch((err) => push(err instanceof Error ? err.message : 'Failed to load organizations', 'err'));
  }, [activeOrgId, push]);

  const loadDetail = useCallback((id: string) => {
    apiRequest<OrgDetail>(`/teams/organizations/${id}`)
      .then(setDetail)
      .catch((err) => push(err instanceof Error ? err.message : 'Failed to load org details', 'err'));
  }, [push]);

  useEffect(() => {
    loadOrgs();
  }, [loadOrgs]);

  useEffect(() => {
    if (activeOrgId) loadDetail(activeOrgId);
  }, [activeOrgId, loadDetail]);

  async function handleCreateOrg(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiRequest<{ id: string }>('/teams/organizations', {
      method: 'POST',
      body: JSON.stringify({ name: orgName.trim(), description: orgDesc.trim() }),
    });
    push('Organization workspace created.', 'ok');
    setOrgName('');
    setOrgDesc('');
    setCreateOrgOpen(false);
    await refreshContext();
    setActiveOrgId(res.id);
    loadOrgs();
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    const res = await apiRequest<{ invite_token: string }>('/teams/invitations', {
      method: 'POST',
      body: JSON.stringify({ organization_id: detail.id, email: invEmail.trim(), role: invRole }),
    });
    setLastToken(res.invite_token);
    setInvEmail('');
    push('Invitation generated. Copy token to share securely.', 'ok');
    loadDetail(detail.id);
  }

  async function handleAcceptInvite(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/teams/invitations/accept', {
        method: 'POST',
        body: JSON.stringify({ token: acceptToken.trim() }),
      });
      push('Joined organization!', 'ok');
      setAcceptToken('');
      setAcceptOpen(false);
      await refreshContext();
      loadOrgs();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Invalid invitation token', 'err');
    }
  }

  async function handleRoleChange(userId: string, role: string) {
    if (!detail) return;
    await apiRequest(`/teams/organizations/${detail.id}/members/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    push('Role updated.', 'ok');
    loadDetail(detail.id);
  }

  async function handleAddTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !teamName.trim()) return;
    await apiRequest('/teams/subteams', {
      method: 'POST',
      body: JSON.stringify({ organization_id: detail.id, name: teamName.trim() }),
    });
    setTeamName('');
    push('Team created.', 'ok');
    loadDetail(detail.id);
  }

  const canManage = detail && ['owner', 'admin'].includes(detail.my_role);

  return (
    <div className="max-w-7xl mx-auto px-4 lg:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
        <div>
          <h2 className="font-serif text-2xl text-ink-primary">Team Knowledge Workspace</h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            Personal resources stay private. Organizational workspaces enforce backend RBAC on every request.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => setAcceptOpen(true)}>
            <Mail className="h-3.5 w-3.5" /> Join with Token
          </Button>
          <Button size="sm" variant="primary" onClick={() => setCreateOrgOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> New Organization
          </Button>
        </div>
      </div>

      {orgs.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-5 w-5" />}
          title="No organizations yet"
          description="Create an organization to collaborate with teammates on shared collections and research projects, or join one with an invitation token."
          action={<Button variant="primary" size="sm" onClick={() => setCreateOrgOpen(true)}>Create Organization</Button>}
        />
      ) : (
        <div className="space-y-5">
          {/* Org Selector Banner */}
          <div className="bg-surface border border-cobalt/30 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <Select value={activeOrgId || ''} onChange={(e) => setActiveOrgId(e.target.value)} className="font-medium">
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>{o.name} ({o.member_count} members)</option>
                ))}
              </Select>
              {detail && <Badge tone="cobalt">My role: {detail.my_role}</Badge>}
            </div>
            <div className="flex items-center gap-2">
              {detail?.workspace_id && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    switchWorkspace(detail.workspace_id!);
                    push(`Switched active workspace to ${detail.name}.`, 'ok');
                    window.location.reload();
                  }}
                >
                  Open Shared Workspace
                </Button>
              )}
              {canManage && (
                <Button size="sm" variant="primary" onClick={() => { setLastToken(''); setInviteOpen(true); }}>
                  <Mail className="h-3.5 w-3.5" /> Invite Member
                </Button>
              )}
            </div>
          </div>

          {detail && (
            <>
              <div className="flex gap-1 border-b border-line-subtle">
                {(['members', 'teams', 'shared', 'activity'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setTab(t)}
                    className={`px-4 py-2 text-xs font-medium capitalize border-b-2 transition-colors ${
                      tab === t ? 'border-cobalt text-cobalt' : 'border-transparent text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {tab === 'members' && (
                <div className="bg-surface border border-line-subtle rounded-lg overflow-hidden">
                  <div className="divide-y divide-line-subtle">
                    {detail.members.map((m) => (
                      <div key={m.membership_id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-medium text-ink-primary">{m.full_name}</div>
                          <div className="text-xs font-mono text-ink-muted">{m.email}</div>
                        </div>
                        {canManage ? (
                          <Select value={m.role} onChange={(e) => handleRoleChange(m.user_id, e.target.value)} className="h-8 text-xs">
                            <option value="viewer">Viewer (read-only)</option>
                            <option value="member">Member (read/write)</option>
                            <option value="admin">Admin (manage org)</option>
                            <option value="owner">Owner</option>
                          </Select>
                        ) : (
                          <Badge tone="muted">{m.role}</Badge>
                        )}
                      </div>
                    ))}
                  </div>
                  {detail.invitations.length > 0 && (
                    <div className="border-t border-line-subtle bg-canvas p-4 space-y-2">
                      <div className="text-[10px] font-mono uppercase text-ink-muted">Pending Invitations</div>
                      {detail.invitations.map((i) => (
                        <div key={i.id} className="flex items-center justify-between text-xs font-mono">
                          <span>{i.email}</span>
                          <Badge tone="warn">{i.role} · pending</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'teams' && (
                <div className="space-y-4">
                  {canManage && (
                    <form onSubmit={handleAddTeam} className="flex gap-2 max-w-md">
                      <Input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="New team name (e.g. Platform Security)" />
                      <Button type="submit" size="sm" variant="primary">Create</Button>
                    </form>
                  )}
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {detail.teams.map((t) => (
                      <div key={t.id} className="bg-surface border border-line-subtle rounded-md p-4">
                        <div className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
                          <Users className="h-4 w-4 text-cobalt" />
                          {t.name}
                        </div>
                        {t.description && <p className="text-xs text-ink-secondary mt-1">{t.description}</p>}
                      </div>
                    ))}
                    {detail.teams.length === 0 && <p className="text-xs text-ink-muted">No sub-teams yet.</p>}
                  </div>
                </div>
              )}

              {tab === 'shared' && (
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="bg-surface border border-line-subtle rounded-lg p-4 space-y-2">
                    <h3 className="text-xs font-mono uppercase text-ink-muted">Shared Collections</h3>
                    {detail.shared_collections.map((c) => (
                      <div key={c.id} className="flex justify-between text-xs py-1.5 border-b border-line-subtle last:border-0">
                        <span className="font-medium text-ink-primary">{c.name}</span>
                        <Badge tone="cobalt">{c.share_permission}</Badge>
                      </div>
                    ))}
                    {detail.shared_collections.length === 0 && <p className="text-xs text-ink-muted">No shared collections yet.</p>}
                  </div>
                  <div className="bg-surface border border-line-subtle rounded-lg p-4 space-y-2">
                    <h3 className="text-xs font-mono uppercase text-ink-muted">Shared Research Projects</h3>
                    {detail.shared_projects.map((p) => (
                      <div key={p.id} className="flex justify-between text-xs py-1.5 border-b border-line-subtle last:border-0">
                        <span className="font-medium text-ink-primary">{p.name}</span>
                        <Badge tone="muted">{p.status}</Badge>
                      </div>
                    ))}
                    {detail.shared_projects.length === 0 && <p className="text-xs text-ink-muted">No shared research projects yet.</p>}
                  </div>
                </div>
              )}

              {tab === 'activity' && (
                <div className="bg-surface border border-line-subtle rounded-lg divide-y divide-line-subtle">
                  {detail.activity.map((a) => (
                    <div key={a.id} className="px-4 py-2.5 flex items-center justify-between text-xs font-mono">
                      <span className="text-ink-primary flex items-center gap-2"><Shield className="h-3.5 w-3.5 text-cobalt" />{a.action}</span>
                      <span className="text-ink-muted tabular-nums">{formatLocalDateTime(a.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      <Dialog open={createOrgOpen} onClose={() => setCreateOrgOpen(false)} title="Create Organization">
        <form onSubmit={handleCreateOrg} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Organization Name</label>
            <Input required value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Acme Engineering" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Description</label>
            <Input value={orgDesc} onChange={(e) => setOrgDesc(e.target.value)} placeholder="Shared team knowledge & research org" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOrgOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Create</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite Organization Member">
        <form onSubmit={handleInvite} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Email</label>
            <Input type="email" required value={invEmail} onChange={(e) => setInvEmail(e.target.value)} placeholder="teammate@company.com" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Role</label>
            <Select value={invRole} onChange={(e) => setInvRole(e.target.value)} className="w-full">
              <option value="viewer">Viewer (read-only)</option>
              <option value="member">Member (read/write)</option>
              <option value="admin">Admin</option>
            </Select>
          </div>
          {lastToken && (
            <div className="bg-signal-okTint border border-signal-ok/30 rounded p-3 text-xs space-y-1.5">
              <div className="font-semibold text-signal-ok flex items-center gap-1"><Check className="h-3.5 w-3.5" /> Invitation Token (share securely):</div>
              <div className="flex items-center gap-2 font-mono text-[11px] bg-surface border border-line-subtle rounded px-2 py-1.5 break-all">
                <span className="flex-1">{lastToken}</span>
                <button type="button" onClick={() => { navigator.clipboard?.writeText(lastToken); push('Copied!', 'ok'); }} className="text-cobalt">
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setInviteOpen(false)}>Close</Button>
            <Button type="submit" variant="primary">Generate Invite</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={acceptOpen} onClose={() => setAcceptOpen(false)} title="Accept Organization Invitation" width="max-w-sm">
        <form onSubmit={handleAcceptInvite} className="space-y-3">
          <Input required value={acceptToken} onChange={(e) => setAcceptToken(e.target.value)} placeholder="Paste invitation token..." className="font-mono text-xs" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAcceptOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Join Organization</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
