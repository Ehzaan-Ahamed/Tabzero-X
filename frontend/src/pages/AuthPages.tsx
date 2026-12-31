import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, Lock, Database, GitBranch } from 'lucide-react';
import { BrandMark } from '../components/layout/AppShell';
import { Button, Input } from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';

function AuthSplitShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-canvas">
      <div className="hidden lg:flex lg:col-span-5 bg-[#173B35] text-[#F7F4EE] border-r border-line-subtle p-10 flex-col justify-between">
        <Link to="/">
          <BrandMark />
        </Link>
        <div className="space-y-6">
          <h2 className="font-serif text-3xl text-[#FFF9EE] leading-snug">
            A bold, human-crafted desk for serious browser work.
          </h2>
          <div className="space-y-3 text-xs text-[#DCEEEF]">
            {[
              [ShieldCheck, '100% rule-based — no AI models, no prompts, no black boxes.'],
              [Lock, 'Salted PBKDF2-SHA256 authentication & strict tenant isolation.'],
              [Database, 'Persistent relational storage built for PostgreSQL 16.'],
              [GitBranch, 'Explainable search matches & traced automation executions.'],
            ].map(([IconComp, text]) => {
              const Icon = IconComp as React.ElementType;
              return (
                <div key={text as string} className="flex items-start gap-2.5">
                  <Icon className="h-4 w-4 text-cobalt shrink-0 mt-0.5" />
                  <span>{text as string}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="text-[11px] font-mono text-[#BCE0E4]">TABZERO X · Release 1.0</div>
      </div>

      <div className="lg:col-span-7 flex flex-col justify-center items-center px-6 py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden mb-4">
            <Link to="/"><BrandMark /></Link>
          </div>
          <div>
            <h1 className="font-serif text-3xl text-ink-primary">{title}</h1>
            <p className="text-sm text-ink-secondary mt-1">{subtitle}</p>
          </div>
          <div className="surface-card rounded-xl p-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const { push } = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      push('Signed in to TABZERO X', 'ok');
      navigate('/app');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitShell title="Sign in" subtitle="Resume your browser sessions, research dossiers, and knowledge vault.">
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="text-xs text-signal-err bg-signal-errTint border border-signal-err/25 rounded px-3 py-2">
            {error}
          </div>
        )}
        <div>
          <label htmlFor="login-email" className="block text-xs font-medium text-ink-secondary mb-1">Work email</label>
          <Input id="login-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
        </div>
        <div>
          <label htmlFor="login-password" className="block text-xs font-medium text-ink-secondary mb-1">Password</label>
          <Input id="login-password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
        </div>
        <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
          {submitting ? 'Signing in...' : 'Sign in'}
        </Button>
        <p className="text-xs text-center text-ink-muted pt-1">
          New to TABZERO X?{' '}
          <Link to="/register" className="text-cobalt font-medium hover:underline">
            Create an account
          </Link>
        </p>
      </form>
    </AuthSplitShell>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const { push } = useToast();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await register(email, password, fullName, jobTitle);
      push('Personal workspace initialized', 'ok');
      navigate('/app');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitShell title="Create workspace" subtitle="Initialize your isolated personal workspace in seconds.">
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="text-xs text-signal-err bg-signal-errTint border border-signal-err/25 rounded px-3 py-2">
            {error}
          </div>
        )}
        <div>
          <label htmlFor="reg-name" className="block text-xs font-medium text-ink-secondary mb-1">Full name</label>
          <Input id="reg-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Priya Nair" />
        </div>
        <div>
          <label htmlFor="reg-role" className="block text-xs font-medium text-ink-secondary mb-1">Role / Title (optional)</label>
          <Input id="reg-role" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="Staff Backend Engineer" />
        </div>
        <div>
          <label htmlFor="reg-email" className="block text-xs font-medium text-ink-secondary mb-1">Email address</label>
          <Input id="reg-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="priya@acme.dev" />
        </div>
        <div>
          <label htmlFor="reg-password" className="block text-xs font-medium text-ink-secondary mb-1">Password (min 8 chars)</label>
          <Input id="reg-password" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
        </div>
        <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
          {submitting ? 'Creating workspace...' : 'Create workspace'}
        </Button>
        <p className="text-xs text-center text-ink-muted pt-1">
          Already registered?{' '}
          <Link to="/login" className="text-cobalt font-medium hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthSplitShell>
  );
}
