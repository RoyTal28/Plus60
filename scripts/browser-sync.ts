import 'dotenv/config';

/**
 * Optional Local Laptop Browser Sync (Playwright CDP)
 *
 * Connects to your ALREADY-OPEN, logged-in Google Chrome via Chrome Remote Debugging
 * (launch Chrome with --remote-debugging-port=9222 or enable chrome://inspect/#remote-debugging),
 * reads the top visible posts from X, Facebook, and LinkedIn, and pushes them to your
 * local Personal Feed server at POST /api/ingest/:source.
 *
 * Note: Never attempts to bypass login screens or CAPTCHAs — if a site asks you to sign in,
 * it skips cleanly and logs a notice so you can log in normally in Chrome.
 */

const SERVER_URL = (process.env.PERSONAL_FEED_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
const CDP_URL = (process.env.CHROME_CDP_URL || 'http://localhost:9222').replace(/\/+$/, '');
const INGEST_SECRET = (process.env.INGEST_SECRET || '').trim();

interface ExtractedPost {
  externalUrl: string;
  title: string;
  author: string;
  content: string;
  publishedAt: string;
}

const TARGETS: Array<{
  source: 'x' | 'facebook' | 'linkedin';
  url: string;
  loginCheck: RegExp;
}> = [
  { source: 'x', url: 'https://x.com/home', loginCheck: /\/i\/flow\/login|\/login/i },
  { source: 'facebook', url: 'https://www.facebook.com/', loginCheck: /\/login|checkpoint/i },
  { source: 'linkedin', url: 'https://www.linkedin.com/feed/', loginCheck: /\/login|\/checkpoint|authwall/i },
];

interface PlaywrightLike {
  chromium: {
    connectOverCDP(url: string): Promise<{
      contexts(): Array<{
        newPage(): Promise<{
          goto(url: string, opts?: Record<string, unknown>): Promise<unknown>;
          waitForTimeout(ms: number): Promise<void>;
          url(): string;
          evaluate<T, A = void>(fn: (arg: A) => T, arg?: A): Promise<T>;
          close(): Promise<void>;
        }>;
      }>;
      close(): Promise<void>;
    }>;
  };
}

async function run(): Promise<void> {
  let playwright: PlaywrightLike;
  try {
    // Optional dependency so the core web app stays lightweight
    const modName = 'playwright-core';
    playwright = (await import(modName)) as unknown as PlaywrightLike;
  } catch {
    console.error(
      '[browser-sync] playwright-core is not installed.\n' +
        'Install it once on your laptop with: npm install -D playwright-core\n' +
        'Or use the zero-dependency Chrome Extension in ./extension instead.'
    );
    process.exit(1);
  }

  console.log(`[browser-sync] Connecting to your open Chrome at ${CDP_URL}...`);
  const browser = await playwright.chromium.connectOverCDP(CDP_URL);
  const context = browser.contexts()[0];
  if (!context) {
    console.error('[browser-sync] No open browser context found in Chrome.');
    process.exit(1);
  }

  for (const target of TARGETS) {
    const page = await context.newPage();
    try {
      console.log(`[browser-sync] Opening ${target.url}...`);
      await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await page.waitForTimeout(3500);

      if (target.loginCheck.test(page.url())) {
        console.warn(
          `[browser-sync] ${target.source.toUpperCase()} requires sign-in or verification (${page.url()}). Skipping — please sign in manually in Chrome.`
        );
        continue;
      }

      // Scroll slightly to load top posts
      await page.evaluate(() => window.scrollBy(0, 900));
      await page.waitForTimeout(2000);

      const items: ExtractedPost[] = await page.evaluate((src: string) => {
        const out: ExtractedPost[] = [];
        const seen = new Set<string>();

        if (src === 'x') {
          document.querySelectorAll('article[data-testid="tweet"]').forEach((el) => {
            const content = (el.querySelector('[data-testid="tweetText"]')?.textContent || '').trim();
            if (content.length < 12) return;
            const href = el.querySelector('a[href*="/status/"]')?.getAttribute('href') || '';
            const externalUrl = href ? new URL(href, location.origin).href : location.href;
            if (seen.has(externalUrl)) return;
            seen.add(externalUrl);
            const author = (el.querySelector('[data-testid="User-Name"]')?.textContent || 'X')
              .split('·')[0]
              .trim();
            out.push({
              externalUrl,
              title: content.slice(0, 110),
              author,
              content,
              publishedAt: el.querySelector('time')?.getAttribute('datetime') || new Date().toISOString(),
            });
          });
        } else if (src === 'linkedin') {
          document
            .querySelectorAll('div.feed-shared-update-v2, article[data-urn], div[data-urn*="activity"]')
            .forEach((el) => {
              const content = (
                el.querySelector('.feed-shared-update-v2__description, .update-components-text')
                  ?.textContent || ''
              )
                .replace(/\s+/g, ' ')
                .trim();
              if (content.length < 20) return;
              const urn = el.getAttribute('data-urn') || '';
              const externalUrl = urn
                ? `https://www.linkedin.com/feed/update/${encodeURIComponent(urn)}`
                : location.href;
              if (seen.has(externalUrl)) return;
              seen.add(externalUrl);
              const author = (
                el.querySelector('.update-components-actor__title, .feed-shared-actor__name')
                  ?.textContent || 'LinkedIn'
              )
                .replace(/\s+/g, ' ')
                .trim();
              out.push({
                externalUrl,
                title: content.slice(0, 110),
                author,
                content,
                publishedAt: new Date().toISOString(),
              });
            });
        } else if (src === 'facebook') {
          document.querySelectorAll('div[role="article"]').forEach((el) => {
            const content = (
              el.querySelector('div[data-ad-preview="message"], div[dir="auto"]')?.textContent || ''
            )
              .replace(/\s+/g, ' ')
              .trim();
            if (content.length < 20) return;
            const key = content.slice(0, 60);
            if (seen.has(key)) return;
            seen.add(key);
            const linkEl = el.querySelector<HTMLAnchorElement>(
              'a[href*="/posts/"], a[href*="/permalink/"], a[href*="story_fbid"]'
            );
            const author = (el.querySelector('h2, h3, strong')?.textContent || 'Facebook')
              .replace(/\s+/g, ' ')
              .trim();
            out.push({
              externalUrl: linkEl?.href || location.href,
              title: content.slice(0, 110),
              author,
              content,
              publishedAt: new Date().toISOString(),
            });
          });
        }

        return out.slice(0, 20);
      }, target.source);

      if (items.length === 0) {
        console.warn(`[browser-sync] No posts extracted for ${target.source}.`);
        continue;
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (INGEST_SECRET) headers['X-Ingest-Secret'] = INGEST_SECRET;

      const res = await fetch(`${SERVER_URL}/api/ingest/${target.source}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ items, triggerRefresh: false }),
      });

      if (res.ok) {
        console.log(`[browser-sync] Synced ${items.length} posts from ${target.source.toUpperCase()}.`);
      } else {
        console.error(`[browser-sync] Failed to ingest ${target.source}: HTTP ${res.status}`);
      }
    } catch (err) {
      console.error(`[browser-sync] Error on ${target.source}:`, err);
    } finally {
      await page.close();
    }
  }

  // Trigger a single consolidated refresh after syncing all 3 sources
  console.log('[browser-sync] Triggering feed refresh...');
  await fetch(`${SERVER_URL}/api/refresh`, { method: 'POST' }).catch(() => {});
  await browser.close();
  console.log('[browser-sync] Done.');
}

run().catch((err) => {
  console.error('[browser-sync] Fatal error:', err);
  process.exit(1);
});
