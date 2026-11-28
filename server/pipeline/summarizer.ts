import type {
  BriefingSection,
  FeedItem,
  LanguageCode,
  SummarizerMode,
} from '../../shared/types.js';
import type { ScoredPost } from './taggerAndRanker.js';
import { cleanText } from '../adapters/rssAdapter.js';

export interface OllamaStatus {
  reachable: boolean;
  models: string[];
  error?: string;
}

export async function checkOllama(baseUrl: string): Promise<OllamaStatus> {
  const url = `${baseUrl.replace(/\/+$/, '')}/api/tags`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) {
      return { reachable: false, models: [], error: `HTTP ${res.status}` };
    }
    const json = (await res.json()) as { models?: Array<{ name: string }> };
    return {
      reachable: true,
      models: (json.models || []).map((m) => m.name),
    };
  } catch (err) {
    return {
      reachable: false,
      models: [],
      error: err instanceof Error ? err.message : 'Unreachable',
    };
  }
}

export function extractiveSummarize(
  title: string,
  content: string,
  _language: LanguageCode
): string {
  const cleanedTitle = cleanText(title);
  const cleanedBody = cleanText(content)
    .replace(/^[-–—•|:]+\s*/, '')
    .trim();

  if (!cleanedBody || cleanedBody.toLowerCase() === cleanedTitle.toLowerCase()) {
    return cleanedTitle;
  }

  // Split into sentences (supports Hebrew & English punctuation)
  const sentences = cleanedBody
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20);

  if (sentences.length === 0) {
    return truncateClean(cleanedBody, 220);
  }

  const titleTokens = new Set(
    cleanedTitle
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((t) => t.length > 2)
  );

  const scored = sentences.map((sentence, idx) => {
    const tokens = sentence
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((t) => t.length > 2);
    let overlap = 0;
    for (const t of tokens) {
      if (titleTokens.has(t)) overlap++;
    }
    // Slight lead-sentence bias (news articles put core facts first)
    const positionBonus = idx === 0 ? 1.5 : idx === 1 ? 0.8 : 0;
    const lengthPenalty = sentence.length > 240 ? -0.5 : 0;
    return { sentence, idx, score: overlap + positionBonus + lengthPenalty };
  });

  scored.sort((a, b) => b.score - a.score);
  const picked = scored
    .slice(0, 2)
    .sort((a, b) => a.idx - b.idx)
    .map((s) => s.sentence)
    .join(' ');

  return truncateClean(picked, 240);
}

async function ollamaSummarizeOne(
  post: ScoredPost,
  baseUrl: string,
  model: string
): Promise<string> {
  const langInstruction =
    post.language === 'he'
      ? 'Write a crisp 1-2 sentence summary in Hebrew only (no intro, no bullet points).'
      : 'Write a crisp 1-2 sentence summary in English only (no intro, no bullet points).';

  const prompt = `${langInstruction}\nTitle: ${post.title}\nContent: ${post.content.slice(0, 900)}`;

  const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      options: { temperature: 0.2, num_predict: 110 },
    }),
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
  const data = (await res.json()) as { response?: string };
  const text = cleanText(data.response || '');
  if (!text) throw new Error('Empty Ollama response');
  return truncateClean(text, 260);
}

export async function summarizePosts(
  posts: ScoredPost[],
  ollamaBaseUrl: string,
  ollamaModel: string
): Promise<{ summaries: string[]; mode: SummarizerMode }> {
  const status = await checkOllama(ollamaBaseUrl);
  if (!status.reachable) {
    return {
      summaries: posts.map((p) =>
        extractiveSummarize(p.title, p.content, p.language)
      ),
      mode: 'extractive',
    };
  }

  // Use the requested model if installed, otherwise fall back to first available model
  const activeModel =
    status.models.find((m) => m === ollamaModel || m.startsWith(`${ollamaModel}:`)) ||
    status.models[0] ||
    ollamaModel;

  const summaries: string[] = new Array(posts.length);
  let ollamaSucceeded = 0;

  // Process with concurrency of 3 so local laptop stays responsive
  const concurrency = 3;
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < posts.length) {
      const idx = cursor++;
      const post = posts[idx];
      try {
        summaries[idx] = await ollamaSummarizeOne(post, ollamaBaseUrl, activeModel);
        ollamaSucceeded++;
      } catch {
        summaries[idx] = extractiveSummarize(post.title, post.content, post.language);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  return {
    summaries,
    mode: ollamaSucceeded > 0 ? 'ollama' : 'extractive',
  };
}

export function buildBriefingSections(
  items: Array<
    Pick<FeedItem, 'id' | 'title' | 'summary' | 'language' | 'topics' | 'source' | 'externalUrl'>
  >
): BriefingSection[] {
  const sections: BriefingSection[] = [];

  const pick = (
    id: string,
    title: string,
    predicate: (item: (typeof items)[number]) => boolean,
    max = 3
  ) => {
    const matched = items.filter(predicate).slice(0, max);
    if (matched.length === 0) return;
    sections.push({
      id,
      title,
      bullets: matched.map((m) => ({
        text: truncateClean(m.title, 130),
        language: m.language,
        postId: m.id,
        source: m.source,
        externalUrl: m.externalUrl,
      })),
    });
  };

  pick(
    'teams',
    'Beitar Jerusalem & Real Madrid',
    (i) => i.topics.includes('beitar-jerusalem') || i.topics.includes('real-madrid') || i.topics.includes('soccer'),
    3
  );
  pick(
    'politics',
    'Israeli Politics & Headlines',
    (i) => i.topics.includes('israeli-politics'),
    3
  );
  pick(
    'tech-science-health',
    'Tech, Science & Health',
    (i) =>
      i.topics.includes('technology') ||
      i.topics.includes('science') ||
      i.topics.includes('health'),
    3
  );

  // Fallback if none of the thematic sections matched
  if (sections.length === 0 && items.length > 0) {
    pick('top', 'Top Highlights', () => true, 4);
  }

  return sections;
}

function truncateClean(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const cut = text.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}
