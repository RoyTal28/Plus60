import type { SocialSourceId } from '../../shared/types.js';
import type { AdapterContext, RawPost, SourceAdapter } from './types.js';
import { cleanText, fetchRssFeeds } from './rssAdapter.js';

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function getDemoSocialPosts(source: SocialSourceId): RawPost[] {
  if (source === 'x') {
    return [
      {
        source: 'x',
        externalUrl: 'https://x.com/BeitarFC/status/demo-1',
        title: 'בית"ר ירושלים: אימון מסכם בטדי לקראת המשחק המרכזי בליגת העל',
        author: '@BeitarFC (Demo)',
        content:
          'בית"ר ירושלים השלימה את האימון המסכם באצטדיון טדי לעיני מאות אוהדים. הצוות המקצועי מתרגל מערך התקפי לקראת המפגש הקרוב בליגת העל.',
        publishedAt: hoursAgo(0.6),
        isSample: true,
        sourceRank: 0,
      },
      {
        source: 'x',
        externalUrl: 'https://x.com/realmadrid/status/demo-2',
        title: 'Real Madrid final squad list announced ahead of Bernabeu clash',
        author: '@realmadrid (Demo)',
        content:
          'Real Madrid confirmed the matchday squad for the upcoming fixture at Santiago Bernabeu, with Bellingham, Vinicius Jr, and Mbappe all training at full intensity.',
        publishedAt: hoursAgo(1.1),
        isSample: true,
        sourceRank: 1,
      },
      {
        source: 'x',
        externalUrl: 'https://x.com/IsraelPolitics/status/demo-3',
        title: 'דיון סוער בוועדת הכספים בכנסת על תקציב המדינה והרפורמות במשק',
        author: '@KnessetWatch (Demo)',
        content:
          'חברי הקואליציה והאופוזיציה התעמתו היום בדיון בכנסת סביב סדרי העדיפויות בתקציב המדינה, ההשקעות בהייטק והתמיכה במערכת הבריאות.',
        publishedAt: hoursAgo(1.5),
        isSample: true,
        sourceRank: 2,
      },
      {
        source: 'x',
        externalUrl: 'https://x.com/TechPulse/status/demo-4',
        title: 'Local open-weight AI models now run at 90 tokens/sec on consumer laptops',
        author: '@LocalLLM (Demo)',
        content:
          'New 4-bit quantization kernels let Ollama run compact 8B–14B reasoning models smoothly on standard laptops with zero cloud API fees.',
        publishedAt: hoursAgo(2.0),
        isSample: true,
        sourceRank: 3,
      },
      {
        source: 'x',
        externalUrl: 'https://x.com/HealthScience/status/demo-5',
        title: 'Large 2026 cohort study links consistent sleep timing to lower cardiovascular risk',
        author: '@LongevityLab (Demo)',
        content:
          'Researchers tracking 85,000 adults found that regular sleep-wake windows mattered even more than total sleep duration for long-term metabolic and heart health.',
        publishedAt: hoursAgo(2.7),
        isSample: true,
        sourceRank: 4,
      },
      {
        source: 'x',
        externalUrl: 'https://x.com/ScienceNow/status/demo-6',
        title: 'JWST spots unexpected atmospheric chemistry on a temperate exoplanet',
        author: '@AstroBrief (Demo)',
        content:
          'New James Webb Space Telescope spectroscopy reveals carbon-bearing molecules in a nearby sub-Neptune atmosphere, prompting fresh planetary formation models.',
        publishedAt: hoursAgo(3.2),
        isSample: true,
        sourceRank: 5,
      },
    ];
  }

  if (source === 'facebook') {
    return [
      {
        source: 'facebook',
        externalUrl: 'https://www.facebook.com/groups/beitar-demo-1',
        title: 'אוהדי בית"ר ירושלים מתארגנים לעידוד ענק בטדי: כל הפרטים על ההסעות',
        author: 'קהילת אוהדי בית"ר ירושלים (Demo)',
        content:
          'קהילת האוהדים של בית"ר ירושלים פרסמה את מערך ההסעות מכל רחבי הארץ לקראת משחק הבית הקרוב בטדי. צפויה אווירה מחשמלת ביציע המזרחי.',
        publishedAt: hoursAgo(0.9),
        isSample: true,
        sourceRank: 0,
      },
      {
        source: 'facebook',
        externalUrl: 'https://www.facebook.com/groups/politics-il-demo-2',
        title: 'סיכום השבוע בפוליטיקה הישראלית: סקרי מנדטים חדשים ומהלכים בממשלה',
        author: 'פוליטיקה עכשיו ישראל (Demo)',
        content:
          'סקרי דעת קהל חדשים מראים תנודות בגושים הפוליטיים בישראל על רקע הדיונים הביטחוניים והכלכליים בכנסת.',
        publishedAt: hoursAgo(1.8),
        isSample: true,
        sourceRank: 1,
      },
      {
        source: 'facebook',
        externalUrl: 'https://www.facebook.com/groups/madridistas-demo-3',
        title: 'Real Madrid fans debate midfield rotation ahead of Champions League night',
        author: 'Madridistas Global (Demo)',
        content:
          'Fans are discussing the ideal starting XI for Real Madrid this week, weighing Valverde and Camavinga energy against extra control in possession.',
        publishedAt: hoursAgo(2.3),
        isSample: true,
        sourceRank: 2,
      },
      {
        source: 'facebook',
        externalUrl: 'https://www.facebook.com/groups/health-il-demo-4',
        title: 'טרנד הבריאות של השנה: אימוני כוח קצרים ושיפור איכות השינה',
        author: 'בריאות ותזונה מבוססת מדע (Demo)',
        content:
          'מומחי רפואה ותזונה מסכמים מחקרים חדשים על השפעת אימוני התנגדות של 20 דקות ותזמון חלבון על מדדי בריאות וריכוז.',
        publishedAt: hoursAgo(3.1),
        isSample: true,
        sourceRank: 3,
      },
    ];
  }

  return [
    {
      source: 'linkedin',
      externalUrl: 'https://www.linkedin.com/feed/update/demo-1',
      title: 'Why Israeli AI & Cybersecurity startups are doubling down on local-first agents',
      author: 'Tel Aviv Tech Insights (Demo)',
      content:
        'Enterprise CISOs and engineering leaders in Tel Aviv are adopting on-device and hybrid AI agents to keep sensitive data private while automating daily workflows.',
      publishedAt: hoursAgo(1.0),
      isSample: true,
      sourceRank: 0,
    },
    {
      source: 'linkedin',
      externalUrl: 'https://www.linkedin.com/feed/update/demo-2',
      title: 'Breakthrough in solid-state battery manufacturing cuts production costs by 35%',
      author: 'DeepTech & Science Weekly (Demo)',
      content:
        'A new dry-electrode fabrication process demonstrated in pilot plants promises faster EV charging and higher energy density without rare-earth bottlenecks.',
      publishedAt: hoursAgo(1.9),
      isSample: true,
      sourceRank: 1,
    },
    {
      source: 'linkedin',
      externalUrl: 'https://www.linkedin.com/feed/update/demo-3',
      title: 'Digital health & wearable biomarkers: what actually works in clinical trials',
      author: 'MedTech Israel Network (Demo)',
      content:
        'Cardiologists and health-tech founders review which continuous wearable metrics (HRV, resting heart rate, CGM) have real clinical backing in 2026.',
      publishedAt: hoursAgo(2.5),
      isSample: true,
      sourceRank: 2,
    },
    {
      source: 'linkedin',
      externalUrl: 'https://www.linkedin.com/feed/update/demo-4',
      title: 'Engineering leadership note: building resilient personal automation without SaaS bloat',
      author: 'Systems Architecture Digest (Demo)',
      content:
        'Small self-hosted web tools paired with SQLite, local LLMs, and Cloudflare Tunnels are replacing dozens of paid subscriptions for developers.',
      publishedAt: hoursAgo(3.4),
      isSample: true,
      sourceRank: 3,
    },
  ];
}

async function fetchXOfficialApi(limit: number): Promise<RawPost[]> {
  const bearer = (process.env.X_BEARER_TOKEN || '').trim();
  if (!bearer) return [];

  const query = encodeURIComponent(
    '("Beitar Jerusalem" OR "ביתר ירושלים" OR "Real Madrid" OR "Israeli politics" OR "AI" OR "science" OR "health") -is:retweet'
  );
  const url = `https://api.x.com/2/tweets/search/recent?query=${query}&max_results=${Math.min(Math.max(limit, 10), 25)}&tweet.fields=created_at,author_id`;

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${bearer}` },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{ id: string; text: string; created_at?: string }>;
    };
    return (json.data || []).map((t, idx): RawPost => ({
      source: 'x',
      externalUrl: `https://x.com/i/web/status/${t.id}`,
      title: cleanText(t.text).slice(0, 110),
      author: 'X API',
      content: cleanText(t.text),
      publishedAt: t.created_at || new Date().toISOString(),
      isSample: false,
      sourceRank: idx,
    }));
  } catch {
    return [];
  }
}

async function fetchBridgeUrls(
  source: SocialSourceId,
  urls: string[],
  limit: number
): Promise<RawPost[]> {
  if (urls.length === 0) return [];

  const rssUrls: Array<{ url: string; authorFallback: string }> = [];
  const jsonPosts: RawPost[] = [];

  for (const url of urls) {
    if (url.endsWith('.json')) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
        if (res.ok) {
          const data = (await res.json()) as
            | Array<{ url?: string; title?: string; author?: string; content?: string; publishedAt?: string }>
            | { items?: Array<{ url?: string; title?: string; author?: string; content?: string; publishedAt?: string }> };
          const list = Array.isArray(data) ? data : data.items || [];
          list.slice(0, limit).forEach((item, idx) => {
            const content = cleanText(item.content || item.title || '');
            if (!content) return;
            jsonPosts.push({
              source,
              externalUrl: item.url || url,
              title: cleanText(item.title || content.slice(0, 110)),
              author: cleanText(item.author || source.toUpperCase()),
              content,
              publishedAt: item.publishedAt || new Date().toISOString(),
              isSample: false,
              sourceRank: idx,
            });
          });
        }
      } catch {
        // Ignore individual failing bridge
      }
    } else {
      rssUrls.push({ url, authorFallback: `${source.toUpperCase()} Bridge` });
    }
  }

  const rssPosts = await fetchRssFeeds(source, rssUrls, limit);
  return [...jsonPosts, ...rssPosts];
}

export function createSocialAdapter(
  id: SocialSourceId,
  label: string
): SourceAdapter {
  return {
    id,
    label,
    async fetch(limit: number, ctx: AdapterContext): Promise<RawPost[]> {
      if (limit <= 0) return [];

      // 1. Real posts synced from the user's logged-in Chrome browser (Extension / Bookmarklet / Playwright CDP)
      const ingested = ctx.repo.getRecentIngestedPosts(id, limit);
      if (ingested.length > 0) {
        return ingested.map((item, idx): RawPost => ({
          source: id,
          externalUrl: item.externalUrl,
          title: item.title,
          author: item.author,
          content: item.content,
          publishedAt: item.publishedAt,
          isSample: false,
          sourceRank: idx,
        }));
      }

      // 2. Official X API (if configured) + user-configured RSS.app / RSSHub / JSON bridges
      const livePosts: RawPost[] = [];
      if (id === 'x') {
        livePosts.push(...(await fetchXOfficialApi(limit)));
      }
      const bridgeUrls = ctx.settings.bridges[id] || [];
      if (bridgeUrls.length > 0) {
        livePosts.push(...(await fetchBridgeUrls(id, bridgeUrls, limit)));
      }
      if (livePosts.length > 0) {
        return livePosts;
      }

      // 3. Clearly labeled Demo fallback until Browser Sync or Bridge is connected
      return getDemoSocialPosts(id).slice(0, limit);
    },
  };
}
