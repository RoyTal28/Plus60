import { Bookmark, Newspaper, Settings } from 'lucide-react';

export type ActiveTab = 'feed' | 'saved' | 'settings';

interface BottomNavProps {
  activeTab: ActiveTab;
  savedCount: number;
  onSelect: (tab: ActiveTab) => void;
}

export function BottomNav({ activeTab, savedCount, onSelect }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      <div className="bottom-nav-inner">
        <button
          id="nav-feed-btn"
          type="button"
          className={`nav-tab ${activeTab === 'feed' ? 'active' : ''}`}
          onClick={() => onSelect('feed')}
        >
          <Newspaper size={20} />
          <span>Feed</span>
        </button>

        <button
          id="nav-saved-btn"
          type="button"
          className={`nav-tab ${activeTab === 'saved' ? 'active' : ''}`}
          onClick={() => onSelect('saved')}
        >
          <Bookmark size={20} />
          <span>Saved{savedCount > 0 ? ` (${savedCount})` : ''}</span>
        </button>

        <button
          id="nav-settings-btn"
          type="button"
          className={`nav-tab ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => onSelect('settings')}
        >
          <Settings size={20} />
          <span>Settings</span>
        </button>
      </div>
    </nav>
  );
}
