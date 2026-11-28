import { Search, X } from 'lucide-react';
import {
  SOURCE_META,
  TOPIC_META,
  type SourceId,
  type TopicId,
} from '../../../shared/types';

interface FilterBarProps {
  selectedSource: SourceId | 'all';
  selectedTopic: TopicId | 'all';
  unreadOnly: boolean;
  searchQuery: string;
  sourceCounts?: Record<SourceId, number>;
  onSourceChange: (s: SourceId | 'all') => void;
  onTopicChange: (t: TopicId | 'all') => void;
  onUnreadToggle: () => void;
  onSearchChange: (q: string) => void;
}

const SOURCES: Array<SourceId | 'all'> = [
  'all',
  'ynet',
  'walla',
  'x',
  'facebook',
  'linkedin',
  'sports_tech',
];

const TOPICS: Array<TopicId | 'all'> = [
  'all',
  'beitar-jerusalem',
  'real-madrid',
  'israeli-politics',
  'soccer',
  'technology',
  'science',
  'health',
];

export function FilterBar({
  selectedSource,
  selectedTopic,
  unreadOnly,
  searchQuery,
  sourceCounts,
  onSourceChange,
  onTopicChange,
  onUnreadToggle,
  onSearchChange,
}: FilterBarProps) {
  return (
    <section className="filter-panel" aria-label="Feed Filters">
      <div className="search-row">
        <div className="search-wrap">
          <Search size={16} className="search-icon" />
          <input
            id="feed-search-input"
            type="search"
            className="search-input"
            placeholder="Search Hebrew or English headlines…"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Search feed"
          />
          {searchQuery && (
            <button
              type="button"
              className="search-clear"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <button
          id="unread-only-btn"
          type="button"
          className={`unread-toggle ${unreadOnly ? 'active' : ''}`}
          onClick={onUnreadToggle}
        >
          Unread
        </button>
      </div>

      <div className="chip-strip" role="tablist" aria-label="Filter by source">
        {SOURCES.map((src) => {
          const active = selectedSource === src;
          const label = src === 'all' ? 'All Sources' : SOURCE_META[src].shortLabel;
          const count = src !== 'all' ? sourceCounts?.[src] : undefined;
          return (
            <button
              key={src}
              type="button"
              role="tab"
              aria-selected={active}
              className={`chip ${active ? 'active' : ''}`}
              onClick={() => onSourceChange(src)}
            >
              <span>{label}</span>
              {typeof count === 'number' && count > 0 && (
                <span className="chip-count">{count}</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="chip-strip" role="tablist" aria-label="Filter by topic">
        {TOPICS.map((topic) => {
          const active = selectedTopic === topic;
          const label = topic === 'all' ? 'All Topics' : TOPIC_META[topic].label;
          return (
            <button
              key={topic}
              type="button"
              role="tab"
              aria-selected={active}
              className={`chip ${active ? 'active' : ''}`}
              onClick={() => onTopicChange(topic)}
            >
              {label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
