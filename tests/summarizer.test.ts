import { describe, expect, it } from 'vitest';
import {
  buildBriefingSections,
  extractiveSummarize,
  summarizePosts,
} from '../server/pipeline/summarizer.js';
import type { ScoredPost } from '../server/pipeline/taggerAndRanker.js';

describe('summarizer', () => {
  it('cleans HTML and produces concise Hebrew and English extractive summaries', () => {
    const he = extractiveSummarize(
      'בית"ר ירושלים בטדי',
      '<p>בית"ר ירושלים השלימה הכנות אחרונות לקראת המשחק המרכזי בטדי. המאמן תרגל מערך התקפי חדש מול אלפי אוהדים ביציעים.</p>',
      'he'
    );
    expect(he).not.toContain('<p>');
    expect(he).toContain('בית"ר ירושלים');

    const en = extractiveSummarize(
      'Real Madrid tactical preview',
      '<div>Real Madrid prepare for a decisive night at the Bernabeu. Bellingham and Vinicius Jr trained at full speed ahead of kickoff.</div>',
      'en'
    );
    expect(en).not.toContain('<div>');
    expect(en).toContain('Real Madrid');
  });

  it('falls back cleanly to extractive mode when Ollama is unreachable', async () => {
    const sample: ScoredPost[] = [
      {
        source: 'x',
        externalUrl: 'https://x.com/test/1',
        title: 'Local AI runs fast',
        author: '@dev',
        content: 'Local AI models run smoothly on modern laptops with zero cloud API keys.',
        publishedAt: new Date().toISOString(),
        language: 'en',
        topics: ['technology'],
        score: 50,
      },
    ];

    // Point to an unused local port so Ollama check fails fast
    const res = await summarizePosts(sample, 'http://127.0.0.1:19999', 'llama3.2');
    expect(res.mode).toBe('extractive');
    expect(res.summaries).toHaveLength(1);
    expect(res.summaries[0]).toContain('Local AI');
  });

  it('builds structured 4-Hour Briefing sections across topics', () => {
    const sections = buildBriefingSections([
      {
        id: '1',
        title: 'בית"ר ירושלים מנצחת',
        summary: 'ניצחון גדול בטדי',
        language: 'he',
        topics: ['beitar-jerusalem', 'soccer'],
        source: 'ynet',
        externalUrl: 'https://ynet.co.il/1',
      },
      {
        id: '2',
        title: 'דיון בכנסת על התקציב',
        summary: 'דיון סוער',
        language: 'he',
        topics: ['israeli-politics'],
        source: 'walla',
        externalUrl: 'https://walla.co.il/2',
      },
      {
        id: '3',
        title: 'New AI chip breakthrough',
        summary: 'Faster local inference',
        language: 'en',
        topics: ['technology'],
        source: 'linkedin',
        externalUrl: 'https://linkedin.com/3',
      },
    ]);

    expect(sections.map((s) => s.id)).toEqual([
      'teams',
      'politics',
      'tech-science-health',
    ]);
  });
});
