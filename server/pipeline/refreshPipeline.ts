import crypto from 'node:crypto';
import type { BriefingDigest, SourceId } from '../../shared/types.js';
import { FeedRepository, hashPostId } from '../db.js';
import {
  createRssAdapter,
  SPORTS_TECH_FEEDS,
  WALLA_FEEDS,
  YNET_FEEDS,
} from '../adapters/rssAdapter.js';
import { createSocialAdapter } from '../adapters/socialAdapters.js';
import type { RawPost, SourceAdapter } from '../adapters/types.js';
import { selectTopPosts } from './taggerAndRanker.js';
import { buildBriefingSections, summarizePosts } from './summarizer.js';

export const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;

export function createDefaultAdapters(): SourceAdapter[] {
  return [
    createRssAdapter('ynet', 'Ynet', YNET_FEEDS),
    createRssAdapter('walla', 'Walla', WALLA_FEEDS),
    createRssAdapter('sports_tech', 'Sports & Tech', SPORTS_TECH_FEEDS, true),
    createSocialAdapter('x', 'X (Twitter)'),
    createSocialAdapter('facebook', 'Facebook'),
    createSocialAdapter('linkedin', 'LinkedIn'),
  ];
}

export class RefreshPipeline {
  private inFlight: Promise<BriefingDigest> | null = null;
  private readonly adapters: SourceAdapter[];

  constructor(
    private readonly repo: FeedRepository,
    adapters?: SourceAdapter[]
  ) {
    this.adapters = adapters ?? createDefaultAdapters();
  }

  isRunning(): boolean {
    return this.inFlight !== null;
  }

  async run(nextRefreshAt?: string): Promise<BriefingDigest> {
    if (this.inFlight) return this.inFlight;

    this.inFlight = this.execute(nextRefreshAt).finally(() => {
      this.inFlight = null;
    });

    return this.inFlight;
  }

  private async execute(nextRefreshAt?: string): Promise<BriefingDigest> {
    const settings = this.repo.getSettings();
    const fetchedAt = new Date().toISOString();
    const batchId = `batch_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    const rawBuckets = await Promise.allSettled(
      this.adapters.map(async (adapter) => {
        const quota = settings.quotas[adapter.id] ?? 10;
        // Over-fetch slightly so deduplication & ranking have rich candidates
        const fetchLimit = Math.max(quota + 6, 12);
        return adapter.fetch(fetchLimit, { settings, repo: this.repo });
      })
    );

    const allRaw: RawPost[] = [];
    for (const bucket of rawBuckets) {
      if (bucket.status === 'fulfilled') {
        allRaw.push(...bucket.value);
      }
    }

    const totalQuota = Object.values(settings.quotas).reduce((a, b) => a + b, 0);
    const targetTotal = totalQuota > 0 ? Math.min(totalQuota, 60) : 60;
    const topPosts = selectTopPosts(allRaw, settings.quotas, targetTotal);

    const { summaries, mode } = await summarizePosts(
      topPosts,
      settings.ollamaBaseUrl,
      settings.ollamaModel
    );

    const prepared = topPosts.map((post, idx) => ({
      id: hashPostId(post.source, post.externalUrl, post.title),
      source: post.source,
      externalUrl: post.externalUrl,
      title: post.title,
      author: post.author,
      summary: summaries[idx] || post.title,
      rawSnippet: post.content.slice(0, 500),
      language: post.language,
      topics: post.topics,
      score: post.score,
      publishedAt: post.publishedAt,
      fetchedAt,
      isSample: Boolean(post.isSample),
      batchId,
    }));

    const sourceCounts: Record<SourceId, number> = {
      ynet: 0,
      walla: 0,
      x: 0,
      facebook: 0,
      linkedin: 0,
      sports_tech: 0,
    };
    for (const p of prepared) {
      sourceCounts[p.source] = (sourceCounts[p.source] ?? 0) + 1;
    }

    const briefing: BriefingDigest = {
      batchId,
      generatedAt: fetchedAt,
      nextRefreshAt:
        nextRefreshAt ?? new Date(Date.now() + FOUR_HOURS_MS).toISOString(),
      summarizerMode: mode,
      postCount: prepared.length,
      sections: buildBriefingSections(prepared),
      sourceCounts,
      ingestedCounts: this.repo.getIngestedCounts(),
    };

    this.repo.saveBatch(prepared, briefing);
    return briefing;
  }
}
