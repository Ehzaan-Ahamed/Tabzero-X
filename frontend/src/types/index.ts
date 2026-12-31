export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  job_title: string;
  preferences_json: Record<string, unknown>;
  created_at: string;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  kind: 'personal' | 'organization';
  description: string;
  organization_id: string | null;
  is_default: boolean;
  role: 'owner' | 'admin' | 'member' | 'viewer' | null;
}

export interface OrganizationBrief {
  id: string;
  name: string;
  slug: string;
  role: string;
}

export interface BrowserTabItem {
  id: string;
  window_id: string;
  chrome_tab_id: number | null;
  title: string;
  url: string;
  normalized_url: string;
  url_fingerprint: string;
  domain: string;
  favicon_url: string;
  group_name: string;
  group_color: string;
  is_pinned: boolean;
  tab_index: number;
  status: string;
  stripped_params: string[];
  is_duplicate: boolean;
  duplicate_count: number;
  created_at: string;
}

export interface KnowledgeResourceItem {
  id: string;
  resource_type: 'webpage' | 'bookmark' | 'document' | 'note';
  title: string;
  url: string;
  normalized_url: string;
  domain: string;
  description: string;
  content_text: string;
  reading_status: 'unread' | 'in_progress' | 'completed';
  reading_progress_pct: number;
  reading_time_minutes: number;
  source_status: string;
  is_pinned: boolean;
  is_archived: boolean;
  is_shared: boolean;
  version_number: number;
  tags: string[];
  collections: { id: string; name: string }[];
  is_duplicate: boolean;
  search_score?: number | null;
  match_reasons?: string[];
  created_at: string;
  updated_at: string;
}

export interface CollectionItemSummary {
  id: string;
  name: string;
  description: string;
  parent_id: string | null;
  color: string;
  sort_order: number;
  is_pinned: boolean;
  is_shared: boolean;
  share_permission: string;
  item_count: number;
  created_at: string;
}

export interface SessionSnapshot {
  id: string;
  name: string;
  description: string;
  category: string;
  tags: string[];
  window_count: number;
  tab_count: number;
  is_archived: boolean;
  restore_count: number;
  last_restored_at: string | null;
  windows_manifest: {
    label: string;
    tabs: {
      title: string;
      url: string;
      normalized_url?: string;
      domain?: string;
      is_pinned?: boolean;
      group_name?: string;
    }[];
  }[];
  created_at: string;
  updated_at: string;
}
