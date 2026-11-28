import { Moon, RefreshCw, Sun } from 'lucide-react';
import type { BriefingDigest } from '../../../shared/types';

interface HeaderProps {
  briefing: BriefingDigest | null;
  refreshing: boolean;
  theme: 'light' | 'dark';
  onRefresh: () => void;
  onToggleTheme: () => void;
}

function formatRelative(iso?: string): string {
  if (!iso) return 'Not refreshed yet';
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return 'Updated just now';
  if (diffMin < 60) return `Updated ${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return `Updated ${hrs}h ${mins}m ago`;
}

function formatNext(iso?: string): string {
  if (!iso) return '';
  const diffMin = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60000));
  if (diffMin <= 1) return 'Next soon';
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return hrs > 0 ? `Next in ${hrs}h ${mins}m` : `Next in ${mins}m`;
}

export function Header({
  briefing,
  refreshing,
  theme,
  onRefresh,
  onToggleTheme,
}: HeaderProps) {
  const updatedText = formatRelative(briefing?.generatedAt);
  const nextText = formatNext(briefing?.nextRefreshAt);

  return (
    <header className="site-header">
      <div className="header-row">
        <div className="brand-group">
          <h1 className="brand-title">
            Pulse60
            <span className="brand-count">{briefing?.postCount ?? 0}</span>
          </h1>
          <p className="brand-subtitle">
            {updatedText}
            {nextText ? ` · ${nextText}` : ''}
          </p>
        </div>

        <div className="header-actions">
          <button
            id="theme-toggle-btn"
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <button
            id="refresh-feed-btn"
            type="button"
            className="icon-btn"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label="Refresh feed now"
          >
            <RefreshCw size={16} className={refreshing ? 'spin' : ''} />
            <span>{refreshing ? 'Updating…' : 'Refresh'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
