import 'dotenv/config';
import express, { type Express } from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AppSettings,
  IngestPayload,
  SocialSourceId,
  SourceId,
  TopicId,
} from '../shared/types.js';
import { createDatabase, FeedRepository } from './db.js';
import {
  clearAuthCookie,
  getAppPasscode,
  isRequestAuthenticated,
  requireIngestAuthMiddleware,
  requirePasscodeMiddleware,
  setAuthCookie,
} from './auth.js';
import { RefreshPipeline } from './pipeline/refreshPipeline.js';
import { checkOllama } from './pipeline/summarizer.js';
import { computeNextFourHourTimestamp, startScheduler } from './scheduler.js';
import type { SourceAdapter } from './adapters/types.js';

const VALID_SOCIAL_SOURCES = new Set<SocialSourceId>(['x', 'facebook', 'linkedin']);

export interface AppInstance {
  app: Express;
  repo: FeedRepository;
  pipeline: RefreshPipeline;
  close: () => void;
}

export function createApp(options?: {
  dbPath?: string;
  adapters?: SourceAdapter[];
}): AppInstance {
  const dbCtx = createDatabase(options?.dbPath);
  const repo = new FeedRepository(dbCtx.db);
  const pipeline = new RefreshPipeline(repo, options?.adapters);

  const app = express();
  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  // Health endpoint (always public)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      refreshing: pipeline.isRunning(),
      hasFeed: repo.getLatestBatchId() !== null,
    });
  });

  // Auth / Passcode Gate endpoints
  app.get('/api/auth/status', (req, res) => {
    const passcodeRequired = Boolean(getAppPasscode());
    res.json({
      passcodeRequired,
      authenticated: isRequestAuthenticated(req),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const expected = getAppPasscode();
    if (!expected) {
      res.json({ ok: true, authenticated: true });
      return;
    }
    const provided = String(req.body?.passcode || '').trim();
    if (provided !== expected) {
      res.status(401).json({ error: 'Incorrect passcode' });
      return;
    }
    setAuthCookie(res, expected);
    res.json({ ok: true, authenticated: true });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearAuthCookie(res);
    res.json({ ok: true });
  });

  // Social Browser Sync ingestion endpoint (Chrome Extension / Bookmarklet / Playwright CDP)
  app.post('/api/ingest/:source', requireIngestAuthMiddleware, async (req, res) => {
    const source = req.params.source as SocialSourceId;
    if (!VALID_SOCIAL_SOURCES.has(source)) {
      res.status(400).json({ error: 'Invalid social source. Use x, facebook, or linkedin.' });
      return;
    }

    const payload = req.body as IngestPayload;
    if (!payload || !Array.isArray(payload.items) || payload.items.length === 0) {
      res.status(400).json({ error: 'Expected { items: [...] } with at least one post.' });
      return;
    }

    const savedCount = repo.saveIngestedPosts(source, payload.items);

    let briefing = null;
    if (payload.triggerRefresh !== false) {
      try {
        briefing = await pipeline.run(computeNextFourHourTimestamp());
      } catch (err) {
        console.error('[ingest] Refresh after ingest failed:', err);
      }
    }

    res.json({
      ok: true,
      source,
      ingested: savedCount,
      ingestedCounts: repo.getIngestedCounts(),
      refreshed: Boolean(briefing),
    });
  });

  // Protected API routes (when APP_PASSCODE is configured)
  app.use('/api', requirePasscodeMiddleware);

  app.get('/api/feed', (req, res) => {
    const source = req.query.source ? (String(req.query.source) as SourceId) : undefined;
    const topic = req.query.topic ? (String(req.query.topic) as TopicId) : undefined;
    const saved = req.query.saved === 'true' || req.query.saved === '1';
    const unread = req.query.unread === 'true' || req.query.unread === '1';
    const q = req.query.q ? String(req.query.q) : undefined;

    const items = repo.getFeed({ source, topic, saved, unread, q });
    res.json({ items, total: items.length });
  });

  app.get('/api/briefing', (_req, res) => {
    const briefing = repo.getLatestBriefing();
    res.json({
      briefing,
      refreshing: pipeline.isRunning(),
    });
  });

  app.post('/api/refresh', async (_req, res) => {
    try {
      const briefing = await pipeline.run(computeNextFourHourTimestamp());
      res.json({ ok: true, briefing });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Refresh failed',
      });
    }
  });

  app.patch('/api/posts/:id/state', (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Missing post id' });
      return;
    }
    const { isBookmarked, isRead } = req.body ?? {};
    const updated = repo.updatePostState(id, {
      isBookmarked: typeof isBookmarked === 'boolean' ? isBookmarked : undefined,
      isRead: typeof isRead === 'boolean' ? isRead : undefined,
    });
    res.json({ ok: true, state: updated });
  });

  app.get('/api/settings', (_req, res) => {
    res.json({
      settings: repo.getSettings(),
      ingestedCounts: repo.getIngestedCounts(),
    });
  });

  app.put('/api/settings', (req, res) => {
    const next = req.body as AppSettings;
    const saved = repo.saveSettings(next);
    res.json({ ok: true, settings: saved });
  });

  app.post('/api/ollama/test', async (req, res) => {
    const baseUrl =
      String(req.body?.ollamaBaseUrl || '').trim() ||
      repo.getSettings().ollamaBaseUrl;
    const status = await checkOllama(baseUrl);
    res.json(status);
  });

  // Serve built React client in production
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDistCandidates = [
    path.resolve(process.cwd(), 'dist', 'client'),
    path.resolve(__dirname, '..', '..', 'client'),
  ];
  const clientDist = clientDistCandidates.find((p) =>
    fs.existsSync(path.join(p, 'index.html'))
  );

  if (clientDist) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return {
    app,
    repo,
    pipeline,
    close() {
      dbCtx.close();
    },
  };
}

// Start server when run directly
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const port = Number(process.env.PORT || 3000);
  const instance = createApp();
  const scheduler = startScheduler(instance.pipeline, instance.repo);

  const server = instance.app.listen(port, '0.0.0.0', () => {
    console.log(`[server] Personal Feed running at http://localhost:${port}`);
    if (getAppPasscode()) {
      console.log('[server] Passcode gate enabled (APP_PASSCODE is set)');
    }
  });

  const shutdown = () => {
    scheduler.stop();
    server.close(() => {
      instance.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
