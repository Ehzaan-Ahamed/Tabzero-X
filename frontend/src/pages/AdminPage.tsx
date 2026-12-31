import React, { useEffect, useState } from 'react';
import { Download, Lock, Shield, User } from 'lucide-react';
import { apiRequest, downloadWithAuth } from '../lib/api';
import { formatLocalDateTime } from '../lib/urlUtils';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { Badge, Button, Input } from '../components/ui/Primitives';

interface AuditRow {
  id: string;
  action: string;
  actor_email: string;
  target_type: string;
  created_at: string;
}

export function AdminPage() {
  const { user, activeWorkspace, refreshContext } = useAuth();
  const { push } = useToast();
  const [auditLogs, setAuditLogs] = useState<AuditRow[]>([]);
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [jobTitle, setJobTitle] = useState(user?.job_title || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    apiRequest<AuditRow[]>('/admin/audit-logs?limit=50')
      .then(setAuditLogs)
      .catch(() => setAuditLogs([]));
  }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify({ full_name: fullName, job_title: jobTitle }),
    });
    await refreshContext();
    push('Profile updated.', 'ok');
  }

  async function changePass(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      push('Password updated.', 'ok');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Password update failed', 'err');
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 lg:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
        <div>
          <h2 className="font-serif text-2xl text-ink-primary">Administration &amp; Audit</h2>
          <p className="text-xs text-ink-secondary mt-0.5">Manage account security, data exports, and workspace audit trail.</p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => downloadWithAuth('/admin/export-workspace', `tabzero-export-${activeWorkspace?.id?.slice(0, 8)}.json`)}
        >
          <Download className="h-3.5 w-3.5" /> Export Full Workspace JSON
        </Button>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <section className="bg-surface border border-line-subtle rounded-lg p-5 space-y-4">
          <h3 className="text-xs font-mono uppercase text-ink-muted flex items-center gap-1.5">
            <User className="h-3.5 w-3.5" /> Account Profile
          </h3>
          <form onSubmit={saveProfile} className="space-y-3">
            <div>
              <label className="block text-xs text-ink-secondary mb-1">Full Name</label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs text-ink-secondary mb-1">Title</label>
              <Input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />
            </div>
            <Button type="submit" size="sm" variant="primary">Save Profile</Button>
          </form>
        </section>

        <section className="bg-surface border border-line-subtle rounded-lg p-5 space-y-4">
          <h3 className="text-xs font-mono uppercase text-ink-muted flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" /> Security &amp; Password
          </h3>
          <form onSubmit={changePass} className="space-y-3">
            <div>
              <label className="block text-xs text-ink-secondary mb-1">Current Password</label>
              <Input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs text-ink-secondary mb-1">New Password (min 8 chars)</label>
              <Input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </div>
            <Button type="submit" size="sm" variant="secondary">Update Password</Button>
          </form>
        </section>
      </div>

      <section className="bg-surface border border-line-subtle rounded-lg overflow-hidden">
        <div className="px-5 py-3 bg-canvas border-b border-line-subtle flex items-center justify-between">
          <h3 className="text-xs font-mono uppercase text-ink-muted flex items-center gap-1.5">
            <Shield className="h-3.5 w-3.5" /> Audit Event Log ({auditLogs.length})
          </h3>
          <Badge tone="muted">Append-only</Badge>
        </div>
        <div className="divide-y divide-line-subtle max-h-96 overflow-y-auto">
          {auditLogs.length === 0 ? (
            <p className="p-6 text-xs text-ink-muted text-center">No audit events accessible for this scope.</p>
          ) : (
            auditLogs.map((row) => (
              <div key={row.id} className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <span className="text-ink-primary">{row.action}</span>
                <div className="flex items-center gap-3 text-[11px] text-ink-muted">
                  <span>{row.actor_email}</span>
                  <span className="tabular-nums">{formatLocalDateTime(row.created_at)}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
