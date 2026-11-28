import type {
  AppSettings,
  AuthStatus,
  BriefingDigest,
  FeedItem,
  SocialSourceId,
  SourceId,
  TopicId,
} from '../../shared/types';

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getAuthStatus: () => apiFetch<AuthStatus>('/api/auth/status'),

  login: (passcode: string) =>
    apiFetch<{ ok: boolean; authenticated: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  logout: () =>
    apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getFeed: (params: {
    source?: SourceId | 'all';
    topic?: TopicId | 'all';
    saved?: boolean;
    unread?: boolean;
    q?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params.source && params.source !== 'all') sp.set('source', params.source);
    if (params.topic && params.topic !== 'all') sp.set('topic', params.topic);
    if (params.saved) sp.set('saved', '1');
    if (params.unread) sp.set('unread', '1');
    if (params.q?.trim()) sp.set('q', params.q.trim());
    const qs = sp.toString();
    return apiFetch<{ items: FeedItem[]; total: number }>(
      `/api/feed${qs ? `?${qs}` : ''}`
    );
  },

  getBriefing: () =>
    apiFetch<{ briefing: BriefingDigest | null; refreshing: boolean }>(
      '/api/briefing'
    ),

  triggerRefresh: () =>
    apiFetch<{ ok: boolean; briefing: BriefingDigest }>('/api/refresh', {
      method: 'POST',
    }),

  updatePostState: (
    postId: string,
    patch: { isBookmarked?: boolean; isRead?: boolean }
  ) =>
    apiFetch<{
      ok: boolean;
      state: { postId: string; isBookmarked: boolean; isRead: boolean };
    }>(`/api/posts/${encodeURIComponent(postId)}/state`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  getSettings: () =>
    apiFetch<{
      settings: AppSettings;
      ingestedCounts: Record<SocialSourceId, number>;
    }>('/api/settings'),

  saveSettings: (settings: AppSettings) =>
    apiFetch<{ ok: boolean; settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  testOllama: (ollamaBaseUrl: string) =>
    apiFetch<{ reachable: boolean; models: string[]; error?: string }>(
      '/api/ollama/test',
      {
        method: 'POST',
        body: JSON.stringify({ ollamaBaseUrl }),
      }
    ),
};
