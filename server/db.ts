import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  AppSettings,
  BriefingDigest,
  DEFAULT_SETTINGS,
  FeedItem,
  IngestItemInput,
  SocialSourceId,
  SOURCE_META,
  SourceId,
  TopicId,
} from '../shared/types.js';

export interface DbContext {
  db: Database.Database;
  close(): void;
}

export function createDatabase(dbPath?: string): DbContext {
  const resolvedPath =
    dbPath ?? path.resolve(process.cwd(), 'data', 'feed.db');

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new Database(resolvedPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      external_url TEXT NOT NULL,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      summary TEXT NOT NULL,
      raw_snippet TEXT NOT NULL,
      language TEXT NOT NULL,
      topics_json TEXT NOT NULL,
      score REAL NOT NULL,
      published_at TEXT NOT NULL,
      fetched_at TEXT NOT NULL,
      is_sample INTEGER NOT NULL DEFAULT 0,
      batch_id TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_posts_batch_score
      ON posts (batch_id, score DESC);

    CREATE TABLE IF NOT EXISTS user_state (
      post_id TEXT PRIMARY KEY,
      is_bookmarked INTEGER NOT NULL DEFAULT 0,
      is_read INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ingested_posts (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      external_url TEXT NOT NULL,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      content TEXT NOT NULL,
      published_at TEXT NOT NULL,
      ingested_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ingested_source_time
      ON ingested_posts (source, ingested_at DESC);

    CREATE TABLE IF NOT EXISTS briefings (
      batch_id TEXT PRIMARY KEY,
      generated_at TEXT NOT NULL,
      next_refresh_at TEXT NOT NULL,
      summarizer_mode TEXT NOT NULL,
      post_count INTEGER NOT NULL,
      sections_json TEXT NOT NULL,
      source_counts_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );
  `);

  return {
    db,
    close() {
      db.close();
    },
  };
}

export function hashPostId(source: SourceId, externalUrl: string, title: string): string {
  const base = `${source}|${externalUrl.trim().toLowerCase() || title.trim().toLowerCase()}`;
  return crypto.createHash('sha1').update(base).digest('hex').slice(0, 16);
}

export class FeedRepository {
  constructor(private readonly db: Database.Database) {}

  getSettings(): AppSettings {
    const row = this.db
      .prepare('SELECT value_json FROM settings WHERE key = ?')
      .get('app_settings') as { value_json: string } | undefined;

    const envOllamaUrl = process.env.OLLAMA_BASE_URL || DEFAULT_SETTINGS.ollamaBaseUrl;
    const envOllamaModel = process.env.OLLAMA_MODEL || DEFAULT_SETTINGS.ollamaModel;

    if (!row) {
      return {
        ...DEFAULT_SETTINGS,
        ollamaBaseUrl: envOllamaUrl,
        ollamaModel: envOllamaModel,
      };
    }

    try {
      const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
      return {
        quotas: { ...DEFAULT_SETTINGS.quotas, ...(parsed.quotas ?? {}) },
        bridges: { ...DEFAULT_SETTINGS.bridges, ...(parsed.bridges ?? {}) },
        ollamaBaseUrl: parsed.ollamaBaseUrl || envOllamaUrl,
        ollamaModel: parsed.ollamaModel || envOllamaModel,
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        autoBrowserSync: Boolean(parsed.autoBrowserSync),
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  saveSettings(next: AppSettings): AppSettings {
    const sanitized: AppSettings = {
      quotas: {
        ynet: clampQuota(next.quotas?.ynet, DEFAULT_SETTINGS.quotas.ynet),
        walla: clampQuota(next.quotas?.walla, DEFAULT_SETTINGS.quotas.walla),
        x: clampQuota(next.quotas?.x, DEFAULT_SETTINGS.quotas.x),
        facebook: clampQuota(next.quotas?.facebook, DEFAULT_SETTINGS.quotas.facebook),
        linkedin: clampQuota(next.quotas?.linkedin, DEFAULT_SETTINGS.quotas.linkedin),
        sports_tech: clampQuota(next.quotas?.sports_tech, DEFAULT_SETTINGS.quotas.sports_tech),
      },
      bridges: {
        x: sanitizeUrlList(next.bridges?.x),
        facebook: sanitizeUrlList(next.bridges?.facebook),
        linkedin: sanitizeUrlList(next.bridges?.linkedin),
        extraRss: sanitizeUrlList(next.bridges?.extraRss),
      },
      ollamaBaseUrl: (next.ollamaBaseUrl || DEFAULT_SETTINGS.ollamaBaseUrl).trim().replace(/\/+$/, ''),
      ollamaModel: (next.ollamaModel || DEFAULT_SETTINGS.ollamaModel).trim(),
      theme: next.theme === 'dark' ? 'dark' : 'light',
      autoBrowserSync: Boolean(next.autoBrowserSync),
    };

    this.db
      .prepare(
        `INSERT INTO settings (key, value_json) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`
      )
      .run('app_settings', JSON.stringify(sanitized));

    return sanitized;
  }

  saveBatch(items: Omit<FeedItem, 'sourceLabel' | 'isBookmarked' | 'isRead'>[], briefing: BriefingDigest): void {
    const tx = this.db.transaction(() => {
      const insertPost = this.db.prepare(`
        INSERT OR REPLACE INTO posts (
          id, source, external_url, title, author, summary, raw_snippet,
          language, topics_json, score, published_at, fetched_at, is_sample, batch_id
        ) VALUES (
          @id, @source, @externalUrl, @title, @author, @summary, @rawSnippet,
          @language, @topicsJson, @score, @publishedAt, @fetchedAt, @isSample, @batchId
        )
      `);

      for (const item of items) {
        insertPost.run({
          id: item.id,
          source: item.source,
          externalUrl: item.externalUrl,
          title: item.title,
          author: item.author,
          summary: item.summary,
          rawSnippet: item.rawSnippet,
          language: item.language,
          topicsJson: JSON.stringify(item.topics),
          score: item.score,
          publishedAt: item.publishedAt,
          fetchedAt: item.fetchedAt,
          isSample: item.isSample ? 1 : 0,
          batchId: item.batchId,
        });
      }

      this.db
        .prepare(`
          INSERT OR REPLACE INTO briefings (
            batch_id, generated_at, next_refresh_at, summarizer_mode,
            post_count, sections_json, source_counts_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          briefing.batchId,
          briefing.generatedAt,
          briefing.nextRefreshAt,
          briefing.summarizerMode,
          briefing.postCount,
          JSON.stringify(briefing.sections),
          JSON.stringify(briefing.sourceCounts)
        );

      // Keep only the latest 3 batches of non-bookmarked posts to keep SQLite small
      this.db.exec(`
        DELETE FROM posts
        WHERE batch_id NOT IN (
          SELECT batch_id FROM briefings ORDER BY generated_at DESC LIMIT 3
        )
        AND id NOT IN (
          SELECT post_id FROM user_state WHERE is_bookmarked = 1
        );
      `);
    });

    tx();
  }

  getLatestBatchId(): string | null {
    const row = this.db
      .prepare('SELECT batch_id FROM briefings ORDER BY generated_at DESC LIMIT 1')
      .get() as { batch_id: string } | undefined;
    return row?.batch_id ?? null;
  }

  getFeed(filters: {
    source?: SourceId;
    topic?: TopicId;
    saved?: boolean;
    unread?: boolean;
    q?: string;
  }): FeedItem[] {
    const latestBatchId = this.getLatestBatchId();
    if (!latestBatchId && !filters.saved) return [];

    let sql = `
      SELECT
        p.id, p.source, p.external_url, p.title, p.author, p.summary, p.raw_snippet,
        p.language, p.topics_json, p.score, p.published_at, p.fetched_at, p.is_sample, p.batch_id,
        COALESCE(u.is_bookmarked, 0) AS is_bookmarked,
        COALESCE(u.is_read, 0) AS is_read
      FROM posts p
      LEFT JOIN user_state u ON u.post_id = p.id
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (filters.saved) {
      sql += ' AND COALESCE(u.is_bookmarked, 0) = 1';
    } else if (latestBatchId) {
      sql += ' AND p.batch_id = ?';
      params.push(latestBatchId);
    }

    if (filters.source) {
      sql += ' AND p.source = ?';
      params.push(filters.source);
    }

    if (filters.unread) {
      sql += ' AND COALESCE(u.is_read, 0) = 0';
    }

    sql += ' ORDER BY p.score DESC, p.published_at DESC';

    const rows = this.db.prepare(sql).all(...params) as Array<{
      id: string;
      source: SourceId;
      external_url: string;
      title: string;
      author: string;
      summary: string;
      raw_snippet: string;
      language: 'he' | 'en';
      topics_json: string;
      score: number;
      published_at: string;
      fetched_at: string;
      is_sample: number;
      batch_id: string;
      is_bookmarked: number;
      is_read: number;
    }>;

    const queryLower = filters.q?.trim().toLowerCase();

    return rows
      .map((r): FeedItem => {
        let topics: TopicId[] = ['general'];
        try {
          topics = JSON.parse(r.topics_json) as TopicId[];
        } catch {
          topics = ['general'];
        }
        return {
          id: r.id,
          source: r.source,
          sourceLabel: SOURCE_META[r.source]?.shortLabel ?? r.source,
          externalUrl: r.external_url,
          title: r.title,
          author: r.author,
          summary: r.summary,
          rawSnippet: r.raw_snippet,
          language: r.language,
          topics,
          score: r.score,
          publishedAt: r.published_at,
          fetchedAt: r.fetched_at,
          isSample: r.is_sample === 1,
          isBookmarked: r.is_bookmarked === 1,
          isRead: r.is_read === 1,
          batchId: r.batch_id,
        };
      })
      .filter((item) => {
        if (filters.topic && !item.topics.includes(filters.topic)) {
          return false;
        }
        if (queryLower) {
          const hay = `${item.title} ${item.summary} ${item.author}`.toLowerCase();
          if (!hay.includes(queryLower)) return false;
        }
        return true;
      });
  }

  getLatestBriefing(): BriefingDigest | null {
    const row = this.db
      .prepare('SELECT * FROM briefings ORDER BY generated_at DESC LIMIT 1')
      .get() as
      | {
          batch_id: string;
          generated_at: string;
          next_refresh_at: string;
          summarizer_mode: 'ollama' | 'extractive';
          post_count: number;
          sections_json: string;
          source_counts_json: string;
        }
      | undefined;

    if (!row) return null;

    return {
      batchId: row.batch_id,
      generatedAt: row.generated_at,
      nextRefreshAt: row.next_refresh_at,
      summarizerMode: row.summarizer_mode,
      postCount: row.post_count,
      sections: JSON.parse(row.sections_json),
      sourceCounts: JSON.parse(row.source_counts_json),
      ingestedCounts: this.getIngestedCounts(),
    };
  }

  updatePostState(
    postId: string,
    patch: { isBookmarked?: boolean; isRead?: boolean }
  ): { postId: string; isBookmarked: boolean; isRead: boolean } {
    const existing = this.db
      .prepare('SELECT is_bookmarked, is_read FROM user_state WHERE post_id = ?')
      .get(postId) as { is_bookmarked: number; is_read: number } | undefined;

    const isBookmarked =
      patch.isBookmarked !== undefined ? patch.isBookmarked : existing?.is_bookmarked === 1;
    const isRead =
      patch.isRead !== undefined ? patch.isRead : existing?.is_read === 1;

    this.db
      .prepare(
        `INSERT INTO user_state (post_id, is_bookmarked, is_read, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(post_id) DO UPDATE SET
           is_bookmarked = excluded.is_bookmarked,
           is_read = excluded.is_read,
           updated_at = excluded.updated_at`
      )
      .run(postId, isBookmarked ? 1 : 0, isRead ? 1 : 0, new Date().toISOString());

    return { postId, isBookmarked, isRead };
  }

  saveIngestedPosts(source: SocialSourceId, items: IngestItemInput[]): number {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO ingested_posts (
        id, source, external_url, title, author, content, published_at, ingested_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let count = 0;
    const tx = this.db.transaction(() => {
      for (const item of items) {
        const content = (item.content || '').trim();
        const title = (item.title || content.slice(0, 110)).trim();
        const url = (item.externalUrl || '').trim();
        if (!content && !title) continue;
        const id = hashPostId(source, url || title, title);
        stmt.run(
          id,
          source,
          url || `https://${source === 'x' ? 'x.com' : `${source}.com`}`,
          title,
          (item.author || SOURCE_META[source].label).trim(),
          content || title,
          item.publishedAt || now,
          now
        );
        count++;
      }

      // Prune ingested posts older than 72 hours
      const cutoff = new Date(Date.now() - 72 * 3600 * 1000).toISOString();
      this.db.prepare('DELETE FROM ingested_posts WHERE ingested_at < ?').run(cutoff);
    });

    tx();
    return count;
  }

  getRecentIngestedPosts(source: SocialSourceId, limit: number): Array<{
    externalUrl: string;
    title: string;
    author: string;
    content: string;
    publishedAt: string;
  }> {
    const cutoff = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    const rows = this.db
      .prepare(
        `SELECT external_url, title, author, content, published_at
         FROM ingested_posts
         WHERE source = ? AND ingested_at >= ?
         ORDER BY ingested_at DESC, published_at DESC
         LIMIT ?`
      )
      .all(source, cutoff, limit) as Array<{
      external_url: string;
      title: string;
      author: string;
      content: string;
      published_at: string;
    }>;

    return rows.map((r) => ({
      externalUrl: r.external_url,
      title: r.title,
      author: r.author,
      content: r.content,
      publishedAt: r.published_at,
    }));
  }

  getIngestedCounts(): Record<SocialSourceId, number> {
    const cutoff = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    const rows = this.db
      .prepare(
        `SELECT source, COUNT(*) as cnt
         FROM ingested_posts
         WHERE ingested_at >= ?
         GROUP BY source`
      )
      .all(cutoff) as Array<{ source: SocialSourceId; cnt: number }>;

    const counts: Record<SocialSourceId, number> = { x: 0, facebook: 0, linkedin: 0 };
    for (const r of rows) {
      if (r.source in counts) counts[r.source] = r.cnt;
    }
    return counts;
  }
}

function clampQuota(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(60, Math.round(num)));
}

function sanitizeUrlList(urls: unknown): string[] {
  if (!Array.isArray(urls)) return [];
  return urls
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter((u) => /^https?:\/\//i.test(u));
}
