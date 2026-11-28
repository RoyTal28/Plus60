import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type AuthStatus,
  type BriefingDigest,
  type FeedItem,
  type SocialSourceId,
  type SourceId,
  type TopicId,
} from '../../shared/types';
import { api } from './api';
import { PasscodeGate } from './components/PasscodeGate';
import { Header } from './components/Header';
import { BriefingCard } from './components/BriefingCard';
import { FilterBar } from './components/FilterBar';
import { FeedCard } from './components/FeedCard';
import { BottomNav, type ActiveTab } from './components/BottomNav';
import { SettingsDrawer } from './components/SettingsDrawer';

export function App() {
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('feed');
  const [items, setItems] = useState<FeedItem[]>([]);
  const [savedItems, setSavedItems] = useState<FeedItem[]>([]);
  const [briefing, setBriefing] = useState<BriefingDigest | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [ingestedCounts, setIngestedCounts] = useState<Record<SocialSourceId, number>>({
    x: 0,
    facebook: 0,
    linkedin: 0,
  });

  const [selectedSource, setSelectedSource] = useState<SourceId | 'all'>('all');
  const [selectedTopic, setSelectedTopic] = useState<TopicId | 'all'>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  }, []);

  // Apply theme attribute to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [feedRes, savedRes, briefingRes, settingsRes] = await Promise.all([
        api.getFeed({}),
        api.getFeed({ saved: true }),
        api.getBriefing(),
        api.getSettings(),
      ]);
      setItems(feedRes.items);
      setSavedItems(savedRes.items);
      setBriefing(briefingRes.briefing);
      setRefreshing(briefingRes.refreshing);
      setSettings(settingsRes.settings);
      setIngestedCounts(settingsRes.ingestedCounts);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load feed');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  // Initial auth check
  useEffect(() => {
    api
      .getAuthStatus()
      .then((status) => {
        setAuth(status);
        if (!status.passcodeRequired || status.authenticated) {
          loadAll();
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        setAuth({ passcodeRequired: false, authenticated: true });
        loadAll();
      });
  }, [loadAll]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await api.triggerRefresh();
      await loadAll();
      showToast('Feed refreshed with latest top 60 posts');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Refresh failed');
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleTheme = async () => {
    const nextTheme: 'light' | 'dark' = settings.theme === 'dark' ? 'light' : 'dark';
    const next = { ...settings, theme: nextTheme };
    setSettings(next);
    try {
      await api.saveSettings(next);
    } catch {
      // Theme already applied locally
    }
  };

  const handleToggleBookmark = async (item: FeedItem) => {
    const nextVal = !item.isBookmarked;
    const applyPatch = (list: FeedItem[]) =>
      list.map((p) => (p.id === item.id ? { ...p, isBookmarked: nextVal } : p));

    setItems(applyPatch);
    if (nextVal) {
      setSavedItems((prev) => [
        { ...item, isBookmarked: true },
        ...prev.filter((p) => p.id !== item.id),
      ]);
    } else {
      setSavedItems((prev) => prev.filter((p) => p.id !== item.id));
    }

    try {
      await api.updatePostState(item.id, { isBookmarked: nextVal });
      showToast(nextVal ? 'Saved to bookmarks' : 'Removed from bookmarks');
    } catch {
      loadAll();
    }
  };

  const handleToggleRead = async (item: FeedItem) => {
    const nextVal = !item.isRead;
    const applyPatch = (list: FeedItem[]) =>
      list.map((p) => (p.id === item.id ? { ...p, isRead: nextVal } : p));
    setItems(applyPatch);
    setSavedItems(applyPatch);

    try {
      await api.updatePostState(item.id, { isRead: nextVal });
    } catch {
      loadAll();
    }
  };

  const handleShare = async (item: FeedItem) => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: item.title,
          text: item.summary,
          url: item.externalUrl,
        });
        return;
      } catch {
        // User canceled or unsupported
      }
    }
    try {
      await navigator.clipboard.writeText(`${item.title}\n${item.externalUrl}`);
      showToast('Link copied to clipboard');
    } catch {
      showToast('Unable to share link');
    }
  };

  const visibleItems = useMemo(() => {
    const base = activeTab === 'saved' ? savedItems : items;
    const q = searchQuery.trim().toLowerCase();
    return base.filter((item) => {
      if (selectedSource !== 'all' && item.source !== selectedSource) return false;
      if (selectedTopic !== 'all' && !item.topics.includes(selectedTopic)) return false;
      if (unreadOnly && item.isRead) return false;
      if (q) {
        const hay = `${item.title} ${item.summary} ${item.author}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeTab, items, savedItems, selectedSource, selectedTopic, unreadOnly, searchQuery]);

  if (!auth) {
    return (
      <div className="gate-shell">
        <p style={{ color: 'var(--text-muted)' }}>Loading Pulse60…</p>
      </div>
    );
  }

  if (auth.passcodeRequired && !auth.authenticated) {
    return (
      <PasscodeGate
        onUnlocked={() => {
          setAuth({ passcodeRequired: true, authenticated: true });
          loadAll();
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      <Header
        briefing={briefing}
        refreshing={refreshing}
        theme={settings.theme}
        onRefresh={handleRefresh}
        onToggleTheme={handleToggleTheme}
      />

      <main className="main-content">
        {activeTab === 'settings' ? (
          <SettingsDrawer
            settings={settings}
            ingestedCounts={ingestedCounts}
            onSaved={(next, shouldRefresh) => {
              setSettings(next);
              if (shouldRefresh) {
                setActiveTab('feed');
                handleRefresh();
              }
            }}
            onNotify={showToast}
          />
        ) : (
          <>
            {activeTab === 'feed' && <BriefingCard briefing={briefing} />}

            <FilterBar
              selectedSource={selectedSource}
              selectedTopic={selectedTopic}
              unreadOnly={unreadOnly}
              searchQuery={searchQuery}
              sourceCounts={briefing?.sourceCounts}
              onSourceChange={setSelectedSource}
              onTopicChange={setSelectedTopic}
              onUnreadToggle={() => setUnreadOnly((v) => !v)}
              onSearchChange={setSearchQuery}
            />

            {loading ? (
              <div className="empty-state">
                <h2>Loading your Top 60 feed…</h2>
                <p>Fetching Ynet, Walla, sports, tech, and social updates.</p>
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="empty-state">
                <h2>
                  {activeTab === 'saved'
                    ? 'No saved posts yet'
                    : 'No posts match your current filters'}
                </h2>
                <p>
                  {activeTab === 'saved'
                    ? 'Tap Save on any article or social post to bookmark it here.'
                    : 'Try clearing a filter or tapping Refresh to pull fresh posts.'}
                </p>
                {activeTab === 'feed' && (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      setSelectedSource('all');
                      setSelectedTopic('all');
                      setUnreadOnly(false);
                      setSearchQuery('');
                    }}
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            ) : (
              <section className="feed-list" aria-label="News and Social Feed">
                {visibleItems.map((item) => (
                  <FeedCard
                    key={item.id}
                    item={item}
                    onToggleBookmark={handleToggleBookmark}
                    onToggleRead={handleToggleRead}
                    onShare={handleShare}
                  />
                ))}
              </section>
            )}
          </>
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        savedCount={savedItems.length}
        onSelect={setActiveTab}
      />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
