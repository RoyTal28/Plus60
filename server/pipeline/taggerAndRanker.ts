import {
  LanguageCode,
  SourceId,
  SourceQuotaMap,
  TOPIC_META,
  TopicId,
} from '../../shared/types.js';
import type { RawPost } from '../adapters/types.js';

export interface ScoredPost extends RawPost {
  language: LanguageCode;
  topics: TopicId[];
  score: number;
}

const TOPIC_PATTERNS: Record<Exclude<TopicId, 'general'>, RegExp[]> = {
  'beitar-jerusalem': [
    /בית["״']?ר\s*ירושלים/i,
    /בית["״']?ר/i,
    /אצטדיון\s*טדי/i,
    /היציע\s*המזרחי/i,
    /\bbeitar\s+jerusalem\b/i,
    /\bbeitar\s*fc\b/i,
    /\bteddy\s+stadium\b/i,
  ],
  'real-madrid': [
    /ריאל\s*מדריד/i,
    /ברנבאו/i,
    /הבלאנקוס/i,
    /\breal\s+madrid\b/i,
    /\bbernab[eé]u\b/i,
    /\bmadridistas?\b/i,
    /\blos\s+blancos\b/i,
  ],
  'israeli-politics': [
    /כנסת/i,
    /ממשלה/i,
    /קואליציה/i,
    /אופוזיציה/i,
    /נתניהו/i,
    /לפיד/i,
    /גנץ/i,
    /בנט/i,
    /סמוטריץ/i,
    /בן\s*גביר/i,
    /בג["״']?ץ/i,
    /פוליטיקה/i,
    /בחירות/i,
    /תקציב\s*המדינה/i,
    /\bknesset\b/i,
    /\bisraeli?\s+politics\b/i,
    /\bnetanyahu\b/i,
    /\bisrael\s+(government|coalition|cabinet|election)\b/i,
  ],
  soccer: [
    /כדורגל/i,
    /ליגת\s*העל/i,
    /ליגת\s*האלופות/i,
    /גביע\s*המדינה/i,
    /מכבי\s*(תל\s*אביב|חיפה)/i,
    /הפועל\s*(תל\s*אביב|באר\s*שבע|ירושלים)/i,
    /\bsoccer\b/i,
    /\bfootball\b/i,
    /\bchampions\s+league\b/i,
    /\bla\s*liga\b/i,
    /\bpremier\s+league\b/i,
    /\bfifa\b/i,
    /\buefa\b/i,
    /\bmatchday\b/i,
    /\bstriker\b/i,
    /\bmidfield(er)?\b/i,
  ],
  technology: [
    /בינה\s*מלאכותית/i,
    /הייטק/i,
    /סייבר/i,
    /סטארט[\s-]?אפ/i,
    /טכנולוגי/i,
    /שבבים/i,
    /אפליקצי/i,
    /\b(ai|llm|openai|anthropic|gemini|ollama|nvidia|apple|google|microsoft|meta)\b/i,
    /\b(tech|technology|startup|cybersecurity|software|hardware|chip|semiconductor|robotics|quantum\s+computing)\b/i,
  ],
  science: [
    /מדע/i,
    /מחקר\s*(חדש|מדעי)/i,
    /חלל/i,
    /נאס["״']?א/i,
    /פיזיקה/i,
    /ביולוגיה/i,
    /אסטרונומ/i,
    /\b(science|scientific|nasa|jwst|exoplanet|physics|biology|neuroscience|chemistry|quantum|genome|climate\s+study)\b/i,
  ],
  health: [
    /בריאות/i,
    /רפואה/i,
    /תזונה/i,
    /שינה/i,
    /כושר/i,
    /חיסון/i,
    /רופאים/i,
    /בית\s*חולים/i,
    /\b(health|medical|medicine|longevity|nutrition|sleep|cardiovascular|clinical\s+trial|fitness|wearable|biomarker|mental\s+health)\b/i,
  ],
};

export function detectLanguage(text: string): LanguageCode {
  let hebrewCount = 0;
  let latinCount = 0;

  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code >= 0x0590 && code <= 0x05ff) {
      hebrewCount++;
    } else if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) {
      latinCount++;
    }
  }

  return hebrewCount >= Math.max(3, latinCount * 0.35) ? 'he' : 'en';
}

export function tagTopics(title: string, content: string): TopicId[] {
  const combined = `${title} ${content}`;
  const matched: TopicId[] = [];

  for (const [topic, patterns] of Object.entries(TOPIC_PATTERNS) as Array<
    [Exclude<TopicId, 'general'>, RegExp[]]
  >) {
    if (patterns.some((rx) => rx.test(combined))) {
      matched.push(topic);
    }
  }

  // Team matches also imply soccer
  if (
    (matched.includes('beitar-jerusalem') || matched.includes('real-madrid')) &&
    !matched.includes('soccer')
  ) {
    matched.push('soccer');
  }

  return matched.length > 0 ? matched : ['general'];
}

export function scorePost(post: RawPost, topics: TopicId[], nowMs = Date.now()): number {
  const pubMs = new Date(post.publishedAt).getTime();
  const ageHours = Number.isFinite(pubMs)
    ? Math.max(0, (nowMs - pubMs) / (3600 * 1000))
    : 12;

  // Freshness score: up to 40 pts, decays smoothly over 48 hours
  const recencyScore = 40 * Math.exp(-ageHours / 18);

  // Topic affinity boost: favorite teams & core topics bubble up
  let topicBoost = 0;
  for (const t of topics) {
    topicBoost = Math.max(topicBoost, TOPIC_META[t]?.priority ?? 0);
  }
  // Small bonus when a post hits multiple relevant topics
  if (topics.length > 1 && !topics.includes('general')) {
    topicBoost += Math.min(8, (topics.length - 1) * 3);
  }

  // Preserve top-of-feed ordering from the source algorithm / frontpage
  const rankBonus = Math.max(0, 12 - (post.sourceRank ?? 6));

  // Slightly prefer real live posts over demo placeholders when competing for overflow slots
  const liveBonus = post.isSample ? 0 : 5;

  return Math.round((recencyScore + topicBoost + rankBonus + liveBonus) * 100) / 100;
}

function normalizeDedupKey(post: RawPost): string {
  const url = post.externalUrl
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');
  if (url && !url.endsWith('.xml')) return `u:${url}`;
  const titleKey = post.title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .slice(0, 60);
  return `t:${titleKey}`;
}

export function selectTopPosts(
  rawPosts: RawPost[],
  quotas: SourceQuotaMap,
  targetTotal = 60,
  nowMs = Date.now()
): ScoredPost[] {
  // 1. Score, detect language, tag topics, and deduplicate
  const deduped = new Map<string, ScoredPost>();
  for (const post of rawPosts) {
    if (!post.title?.trim() && !post.content?.trim()) continue;
    const language = detectLanguage(`${post.title} ${post.content}`);
    const topics = tagTopics(post.title, post.content);
    const score = scorePost(post, topics, nowMs);
    const key = normalizeDedupKey(post);
    const existing = deduped.get(key);
    if (!existing || score > existing.score) {
      deduped.set(key, { ...post, language, topics, score });
    }
  }

  // 2. Group by source and sort each bucket by score desc
  const bySource = new Map<SourceId, ScoredPost[]>();
  for (const item of deduped.values()) {
    const list = bySource.get(item.source) ?? [];
    list.push(item);
    bySource.set(item.source, list);
  }
  for (const list of bySource.values()) {
    list.sort((a, b) => b.score - a.score);
  }

  // 3. Pick up to each source's configured quota
  const selected: ScoredPost[] = [];
  const overflow: ScoredPost[] = [];
  const sources: SourceId[] = ['ynet', 'walla', 'x', 'facebook', 'linkedin', 'sports_tech'];

  for (const source of sources) {
    const bucket = bySource.get(source) ?? [];
    const quota = Math.max(0, quotas[source] ?? 0);
    selected.push(...bucket.slice(0, quota));
    overflow.push(...bucket.slice(quota));
  }

  // 4. Fill remaining slots up to targetTotal (default 60) from highest-scoring overflow
  if (selected.length < targetTotal && overflow.length > 0) {
    overflow.sort((a, b) => b.score - a.score);
    selected.push(...overflow.slice(0, targetTotal - selected.length));
  }

  // 5. Final sort by score descending and cap at targetTotal
  selected.sort((a, b) => b.score - a.score);
  return selected.slice(0, targetTotal);
}
