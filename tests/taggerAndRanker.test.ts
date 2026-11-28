import { describe, expect, it } from 'vitest';
import {
  detectLanguage,
  selectTopPosts,
  tagTopics,
} from '../server/pipeline/taggerAndRanker.js';
import type { RawPost } from '../server/adapters/types.js';
import { DEFAULT_SETTINGS } from '../shared/types.js';

describe('taggerAndRanker', () => {
  it('detects Hebrew (RTL) vs English (LTR) accurately', () => {
    expect(detectLanguage('בית"ר ירושלים ניצחה בטדי 2:0')).toBe('he');
    expect(detectLanguage('Real Madrid win at the Bernabeu in Champions League')).toBe('en');
    expect(detectLanguage('AI בינה מלאכותית בהייטק הישראלי')).toBe('he');
  });

  it('tags Beitar Jerusalem, Real Madrid, Israeli politics, tech, science, and health', () => {
    expect(tagTopics('בית"ר ירושלים מתכוננת למשחק בטדי', '')).toContain('beitar-jerusalem');
    expect(tagTopics('בית"ר ירושלים מתכוננת למשחק בטדי', '')).toContain('soccer');
    expect(tagTopics('Real Madrid line up Bellingham and Mbappe', '')).toContain('real-madrid');
    expect(tagTopics('דיון בכנסת על תקציב המדינה והקואליציה', '')).toContain('israeli-politics');
    expect(tagTopics('New Ollama AI chip benchmark', '')).toContain('technology');
    expect(tagTopics('NASA JWST discovers exoplanet atmosphere', '')).toContain('science');
    expect(tagTopics('Clinical trial on sleep and cardiovascular health', '')).toContain('health');
  });

  it('deduplicates, boosts favorite teams, and caps cleanly at 60 posts', () => {
    const now = Date.now();
    const posts: RawPost[] = [];

    // Generate 25 Ynet + 25 Walla + 25 X posts (75 total > 60)
    for (let i = 0; i < 25; i++) {
      posts.push({
        source: 'ynet',
        externalUrl: `https://ynet.co.il/article/${i}`,
        title: i === 0 ? 'בית"ר ירושלים מנצחת דרמה בטדי' : `חדשות היום ${i}`,
        author: 'Ynet',
        content: `תוכן כתבה מספר ${i}`,
        publishedAt: new Date(now - i * 60000).toISOString(),
        sourceRank: i,
      });
      posts.push({
        source: 'walla',
        externalUrl: `https://walla.co.il/item/${i}`,
        title: `וואלה חדשות ${i}`,
        author: 'Walla',
        content: `פירוט חדשות וואלה ${i}`,
        publishedAt: new Date(now - i * 60000).toISOString(),
        sourceRank: i,
      });
      posts.push({
        source: 'x',
        externalUrl: `https://x.com/user/status/${i}`,
        title: i === 0 ? 'Real Madrid Bernabeu tactical analysis' : `Tech update ${i}`,
        author: '@user',
        content: `Post body ${i}`,
        publishedAt: new Date(now - i * 60000).toISOString(),
        sourceRank: i,
      });
    }

    // Add duplicate URL
    posts.push({
      source: 'ynet',
      externalUrl: 'https://ynet.co.il/article/0?utm_source=test',
      title: 'בית"ר ירושלים מנצחת דרמה בטדי',
      author: 'Ynet',
      content: 'Duplicate',
      publishedAt: new Date(now).toISOString(),
      sourceRank: 5,
    });

    const selected = selectTopPosts(posts, DEFAULT_SETTINGS.quotas, 60, now);
    expect(selected.length).toBe(60);

    // Top posts should include Beitar Jerusalem & Real Madrid due to favorite boost
    const top5Topics = selected.slice(0, 5).flatMap((p) => p.topics);
    expect(top5Topics).toContain('beitar-jerusalem');
    expect(top5Topics).toContain('real-madrid');

    // No duplicate URL for article/0
    const beitarMatches = selected.filter((p) => p.externalUrl.includes('article/0'));
    expect(beitarMatches.length).toBe(1);
  });
});
