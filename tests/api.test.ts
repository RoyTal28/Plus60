import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp, type AppInstance } from '../server/index.js';
import type { SourceAdapter } from '../server/adapters/types.js';
import { createSocialAdapter } from '../server/adapters/socialAdapters.js';

function makeMockAdapters(): SourceAdapter[] {
  return [
    {
      id: 'ynet',
      label: 'Ynet',
      async fetch() {
        return [
          {
            source: 'ynet',
            externalUrl: 'https://ynet.co.il/news/1',
            title: 'הכנסת אישרה הצעת חוק חדשה בקריאה ראשונה',
            author: 'Ynet',
            content: 'הממשלה והקואליציה העבירו הערב את הצעת החוק בכנסת ברוב קולות.',
            publishedAt: new Date().toISOString(),
          },
        ];
      },
    },
    {
      id: 'walla',
      label: 'Walla',
      async fetch() {
        return [
          {
            source: 'walla',
            externalUrl: 'https://walla.co.il/sport/1',
            title: 'בית"ר ירושלים: אצטדיון טדי יהיה מלא בשבת',
            author: 'וואלה ספורט',
            content: 'אלפי אוהדי בית"ר ירושלים הבטיחו את מקומם במשחק הליגה הקרוב.',
            publishedAt: new Date().toISOString(),
          },
        ];
      },
    },
    createSocialAdapter('x', 'X (Twitter)'),
    createSocialAdapter('facebook', 'Facebook'),
    createSocialAdapter('linkedin', 'LinkedIn'),
  ];
}

describe('REST API integration', () => {
  let instance: AppInstance | null = null;

  afterEach(() => {
    delete process.env.APP_PASSCODE;
    if (instance) {
      instance.close();
      instance = null;
    }
  });

  it('refreshes feed, ingests browser-synced X posts, saves bookmarks, and updates settings', async () => {
    instance = createApp({ dbPath: ':memory:', adapters: makeMockAdapters() });

    // 1. Trigger refresh
    const refreshRes = await request(instance.app).post('/api/refresh').expect(200);
    expect(refreshRes.body.ok).toBe(true);
    expect(refreshRes.body.briefing.postCount).toBeGreaterThan(0);

    // 2. Fetch feed
    const feedRes = await request(instance.app).get('/api/feed').expect(200);
    expect(feedRes.body.items.length).toBeGreaterThan(0);
    const firstId = feedRes.body.items[0].id;

    // 3. Bookmark & mark as read
    await request(instance.app)
      .patch(`/api/posts/${firstId}/state`)
      .send({ isBookmarked: true, isRead: true })
      .expect(200);

    const savedRes = await request(instance.app).get('/api/feed?saved=1').expect(200);
    expect(savedRes.body.items).toHaveLength(1);
    expect(savedRes.body.items[0].id).toBe(firstId);
    expect(savedRes.body.items[0].isRead).toBe(true);

    // 4. Ingest a real X post from Browser Sync
    const ingestRes = await request(instance.app)
      .post('/api/ingest/x')
      .send({
        items: [
          {
            externalUrl: 'https://x.com/realmadrid/status/live-999',
            author: '@realmadrid',
            content: 'Real Madrid announce starting XI at Santiago Bernabeu tonight!',
          },
        ],
        triggerRefresh: true,
      })
      .expect(200);
    expect(ingestRes.body.ingested).toBe(1);
    expect(ingestRes.body.refreshed).toBe(true);

    // Verify synced live X post replaced Demo X posts
    const xFeed = await request(instance.app).get('/api/feed?source=x').expect(200);
    expect(xFeed.body.items).toHaveLength(1);
    expect(xFeed.body.items[0].isSample).toBe(false);
    expect(xFeed.body.items[0].topics).toContain('real-madrid');

    // 5. Update settings
    const settingsRes = await request(instance.app).get('/api/settings').expect(200);
    const updated = {
      ...settingsRes.body.settings,
      theme: 'dark',
    };
    const putRes = await request(instance.app)
      .put('/api/settings')
      .send(updated)
      .expect(200);
    expect(putRes.body.settings.theme).toBe('dark');
  });

  it('enforces APP_PASSCODE gate when enabled for Cloudflare Tunnel security', async () => {
    process.env.APP_PASSCODE = '2026';
    instance = createApp({ dbPath: ':memory:', adapters: makeMockAdapters() });

    // Unauthenticated request should be rejected
    await request(instance.app).get('/api/feed').expect(401);

    // Wrong passcode fails
    await request(instance.app)
      .post('/api/auth/login')
      .send({ passcode: '0000' })
      .expect(401);

    // Correct passcode sets session cookie and unlocks API
    const loginRes = await request(instance.app)
      .post('/api/auth/login')
      .send({ passcode: '2026' })
      .expect(200);
    const cookie = loginRes.headers['set-cookie'];
    expect(cookie).toBeDefined();

    await request(instance.app)
      .get('/api/feed')
      .set('Cookie', cookie)
      .expect(200);
  });
});
