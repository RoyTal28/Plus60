import Parser from 'rss-parser';
import type { SourceId } from '../../shared/types.js';
import type { AdapterContext, RawPost, SourceAdapter } from './types.js';

const parser = new Parser({
  timeout: 8000,
  headers: {
    'User-Agent':
      'Mozilla/5.0 (compatible; PersonalFeedReader/1.0; +http://localhost:3000)',
    Accept: 'application/rss+xml, application/xml, text/xml, */*',
  },
});

export interface RssFeedConfig {
  url: string;
  authorFallback: string;
}

export const YNET_FEEDS: RssFeedConfig[] = [
  { url: 'https://www.ynet.co.il/Integration/StoryRss2.xml', authorFallback: 'Ynet חדשות' },
  { url: 'https://www.ynet.co.il/Integration/StoryRss3.xml', authorFallback: 'Ynet ספורט' },
  { url: 'https://www.ynet.co.il/Integration/StoryRss544.xml', authorFallback: 'Ynet דיגיטל' },
  { url: 'https://www.ynet.co.il/Integration/StoryRss1208.xml', authorFallback: 'Ynet בריאות' },
];

export const WALLA_FEEDS: RssFeedConfig[] = [
  { url: 'https://rss.walla.co.il/feed/22', authorFallback: 'וואלה חדשות' },
  { url: 'https://rss.walla.co.il/feed/3', authorFallback: 'וואלה ספורט' },
  { url: 'https://rss.walla.co.il/feed/6', authorFallback: 'וואלה טכנולוגיה' },
  { url: 'https://rss.walla.co.il/feed/5', authorFallback: 'וואלה בריאות' },
];

export const SPORTS_TECH_FEEDS: RssFeedConfig[] = [
  { url: 'https://www.one.co.il/cat/coop/xml/rss/newsfeed.aspx', authorFallback: 'ONE ספורט' },
  { url: 'https://www.sport5.co.il/RssFeeds/RssFeed.aspx?FolderID=64', authorFallback: 'ספורט 5' },
  { url: 'https://feeds.bbci.co.uk/sport/football/rss.xml', authorFallback: 'BBC Football' },
  { url: 'https://techcrunch.com/feed/', authorFallback: 'TechCrunch' },
  { url: 'https://www.sciencedaily.com/rss/top/science.xml', authorFallback: 'ScienceDaily' },
  { url: 'https://www.sciencedaily.com/rss/top/health.xml', authorFallback: 'ScienceDaily Health' },
];

export async function fetchRssFeeds(
  source: SourceId,
  feeds: RssFeedConfig[],
  limit: number
): Promise<RawPost[]> {
  if (feeds.length === 0 || limit <= 0) return [];

  const results = await Promise.allSettled(
    feeds.map(async (feed) => {
      const parsed = await parser.parseURL(feed.url);
      const items = parsed.items || [];
      return items.slice(0, Math.max(limit, 12)).map((item, idx): RawPost => {
        const title = cleanText(item.title || 'Untitled');
        const content = cleanText(
          item.contentSnippet || item.content || item.summary || title
        );
        const publishedAt = toIsoDate(item.isoDate || item.pubDate);
        return {
          source,
          externalUrl: (item.link || feed.url).trim(),
          title,
          author: cleanText(item.creator || parsed.title || feed.authorFallback),
          content,
          publishedAt,
          isSample: false,
          sourceRank: idx,
        };
      });
    })
  );

  const collected: RawPost[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled') {
      collected.push(...res.value);
    }
  }
  return collected;
}

export function createRssAdapter(
  id: SourceId,
  label: string,
  defaultFeeds: RssFeedConfig[],
  includeExtraRss = false
): SourceAdapter {
  return {
    id,
    label,
    async fetch(limit: number, ctx: AdapterContext): Promise<RawPost[]> {
      const feeds = [...defaultFeeds];
      if (includeExtraRss && ctx.settings.bridges.extraRss.length > 0) {
        for (const url of ctx.settings.bridges.extraRss) {
          feeds.push({ url, authorFallback: 'Custom RSS' });
        }
      }
      return fetchRssFeeds(id, feeds, limit);
    },
  };
}

export function cleanText(input: string): string {
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function toIsoDate(raw?: string): string {
  if (!raw) return new Date().toISOString();
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}
