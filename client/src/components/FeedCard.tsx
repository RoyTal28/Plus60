import { Bookmark, CheckCircle2, ExternalLink, Share2 } from 'lucide-react';
import { TOPIC_META, type FeedItem, type TopicId } from '../../../shared/types';

interface FeedCardProps {
  item: FeedItem;
  onToggleBookmark: (item: FeedItem) => void;
  onToggleRead: (item: FeedItem) => void;
  onShare: (item: FeedItem) => void;
}

const FAVORITE_TOPICS = new Set<TopicId>([
  'beitar-jerusalem',
  'real-madrid',
  'israeli-politics',
]);

function formatAge(iso: string): string {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return 'now';
  if (diffMin < 60) return `${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

export function FeedCard({
  item,
  onToggleBookmark,
  onToggleRead,
  onShare,
}: FeedCardProps) {
  const dir = item.language === 'he' ? 'rtl' : 'ltr';
  const visibleTopics = item.topics.filter((t) => t !== 'general');

  return (
    <article className={`feed-card ${item.isRead ? 'is-read' : ''}`}>
      <div className="card-meta-row">
        <div className="card-source-wrap">
          <span className="source-badge">{item.sourceLabel}</span>
          {item.isSample && <span className="demo-badge">Demo</span>}
          <span className="card-author" title={item.author}>
            {item.author}
          </span>
        </div>
        <time dateTime={item.publishedAt}>{formatAge(item.publishedAt)}</time>
      </div>

      <div className="card-body" dir={dir}>
        <h3 className="card-title">
          <a
            href={item.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              if (!item.isRead) onToggleRead(item);
            }}
          >
            {item.title}
          </a>
        </h3>
        {item.summary && item.summary !== item.title && (
          <p className="card-summary">{item.summary}</p>
        )}
      </div>

      {visibleTopics.length > 0 && (
        <div className="card-topics">
          {visibleTopics.map((topic) => (
            <span
              key={topic}
              className={`topic-tag ${FAVORITE_TOPICS.has(topic) ? 'favorite' : ''}`}
            >
              {TOPIC_META[topic]?.label ?? topic}
            </span>
          ))}
        </div>
      )}

      <div className="card-actions">
        <div className="card-action-group">
          <button
            type="button"
            className={`action-btn ${item.isBookmarked ? 'active' : ''}`}
            onClick={() => onToggleBookmark(item)}
            aria-label={item.isBookmarked ? 'Remove bookmark' : 'Save post'}
          >
            <Bookmark size={16} fill={item.isBookmarked ? 'currentColor' : 'none'} />
            <span>{item.isBookmarked ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            className={`action-btn ${item.isRead ? 'active' : ''}`}
            onClick={() => onToggleRead(item)}
            aria-label={item.isRead ? 'Mark unread' : 'Mark as read'}
          >
            <CheckCircle2 size={16} />
            <span>{item.isRead ? 'Read' : 'Done'}</span>
          </button>

          <button
            type="button"
            className="action-btn"
            onClick={() => onShare(item)}
            aria-label="Share post"
          >
            <Share2 size={16} />
            <span>Share</span>
          </button>
        </div>

        <a
          className="action-btn"
          href={item.externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open original link"
        >
          <span>Open</span>
          <ExternalLink size={14} />
        </a>
      </div>
    </article>
  );
}
