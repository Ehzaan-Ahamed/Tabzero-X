import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiRequest,
  getStoredToken,
  getStoredWorkspaceId,
  setStoredToken,
  setStoredWorkspaceId,
} from '../lib/api';
import { OrganizationBrief, UserProfile, WorkspaceSummary } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  workspaces: WorkspaceSummary[];
  organizations: OrganizationBrief[];
  activeWorkspace: WorkspaceSummary | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, fullName: string, jobTitle?: string) => Promise<void>;
  logout: () => void;
  refreshContext: () => Promise<void>;
  switchWorkspace: (workspaceId: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthPayload {
  access_token?: string;
  user: UserProfile;
  workspaces: WorkspaceSummary[];
  organizations: OrganizationBrief[];
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [organizations, setOrganizations] = useState<OrganizationBrief[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(getStoredWorkspaceId());
  const [loading, setLoading] = useState(true);

  const applyContext = useCallback((data: AuthPayload) => {
    setUser(data.user);
    setWorkspaces(data.workspaces || []);
    setOrganizations(data.organizations || []);
    const stored = getStoredWorkspaceId();
    const exists = data.workspaces.find((w) => w.id === stored);
    const chosen = exists ? exists.id : data.workspaces.find((w) => w.is_default)?.id || data.workspaces[0]?.id || null;
    setActiveWorkspaceId(chosen);
    setStoredWorkspaceId(chosen);
  }, []);

  const refreshContext = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setWorkspaces([]);
      setOrganizations([]);
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest<AuthPayload>('/auth/me');
      applyContext(data);
    } catch {
      setStoredToken(null);
      setStoredWorkspaceId(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [applyContext]);

  useEffect(() => {
    refreshContext();
  }, [refreshContext]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await apiRequest<AuthPayload>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (data.access_token) setStoredToken(data.access_token);
      applyContext(data);
    },
    [applyContext]
  );

  const register = useCallback(
    async (email: string, password: string, fullName: string, jobTitle = '') => {
      const data = await apiRequest<AuthPayload>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password, full_name: fullName, job_title: jobTitle }),
      });
      if (data.access_token) setStoredToken(data.access_token);
      applyContext(data);
    },
    [applyContext]
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setStoredWorkspaceId(null);
    setUser(null);
    setWorkspaces([]);
    setOrganizations([]);
    setActiveWorkspaceId(null);
  }, []);

  const switchWorkspace = useCallback((workspaceId: string) => {
    setStoredWorkspaceId(workspaceId);
    setActiveWorkspaceId(workspaceId);
  }, []);

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0] || null;

  return (
    <AuthContext.Provider
      value={{
        user,
        workspaces,
        organizations,
        activeWorkspace,
        loading,
        login,
        register,
        logout,
        refreshContext,
        switchWorkspace,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
