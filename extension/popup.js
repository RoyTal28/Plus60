const serverUrlInput = document.getElementById('serverUrl');
const secretInput = document.getElementById('secret');
const syncBtn = document.getElementById('syncBtn');
const statusEl = document.getElementById('status');

chrome.storage.local.get(['serverUrl', 'ingestSecret'], (res) => {
  if (res.serverUrl) serverUrlInput.value = res.serverUrl;
  if (res.ingestSecret) secretInput.value = res.ingestSecret;
});

function setStatus(text, type) {
  statusEl.textContent = text;
  statusEl.className = type || '';
}

function detectSource(url) {
  if (!url) return null;
  if (/^https?:\/\/(www\.)?(x|twitter)\.com/i.test(url)) return 'x';
  if (/^https?:\/\/(www\.|m\.)?facebook\.com/i.test(url)) return 'facebook';
  if (/^https?:\/\/(www\.)?linkedin\.com/i.test(url)) return 'linkedin';
  return null;
}

// Executed inside the active X, Facebook, or LinkedIn tab
function extractPostsFromPage(source) {
  const items = [];
  const seen = new Set();

  if (source === 'x') {
    const articles = document.querySelectorAll('article[data-testid="tweet"]');
    for (const el of articles) {
      const textEl = el.querySelector('[data-testid="tweetText"]');
      const content = (textEl?.textContent || '').trim();
      if (!content || content.length < 12) continue;

      const timeLink = el.querySelector('a[href*="/status/"]');
      const href = timeLink?.getAttribute('href') || '';
      const externalUrl = href ? new URL(href, location.origin).href : location.href;
      if (seen.has(externalUrl)) continue;
      seen.add(externalUrl);

      const authorEl = el.querySelector('[data-testid="User-Name"]');
      const author = (authorEl?.textContent || 'X User').split('·')[0].trim();
      const timeEl = el.querySelector('time');

      items.push({
        externalUrl,
        title: content.slice(0, 110),
        author,
        content,
        publishedAt: timeEl?.getAttribute('datetime') || new Date().toISOString(),
      });
      if (items.length >= 20) break;
    }
  } else if (source === 'linkedin') {
    const cards = document.querySelectorAll(
      'div.feed-shared-update-v2, article[data-urn], div[data-urn*="activity"]'
    );
    for (const el of cards) {
      const textEl = el.querySelector(
        '.feed-shared-update-v2__description, .update-components-text, span[dir="ltr"], span[dir="rtl"]'
      );
      const content = (textEl?.textContent || '').replace(/\s+/g, ' ').trim();
      if (!content || content.length < 20) continue;

      const urn = el.getAttribute('data-urn') || '';
      const externalUrl = urn
        ? `https://www.linkedin.com/feed/update/${encodeURIComponent(urn)}`
        : location.href;
      const key = externalUrl + content.slice(0, 40);
      if (seen.has(key)) continue;
      seen.add(key);

      const authorEl = el.querySelector(
        '.update-components-actor__title, .feed-shared-actor__name'
      );
      const author = (authorEl?.textContent || 'LinkedIn').replace(/\s+/g, ' ').trim();

      items.push({
        externalUrl,
        title: content.slice(0, 110),
        author,
        content,
        publishedAt: new Date().toISOString(),
      });
      if (items.length >= 20) break;
    }
  } else if (source === 'facebook') {
    const articles = document.querySelectorAll('div[role="article"]');
    for (const el of articles) {
      const msgEl = el.querySelector('div[data-ad-preview="message"], div[dir="auto"]');
      const content = (msgEl?.textContent || '').replace(/\s+/g, ' ').trim();
      if (!content || content.length < 20) continue;

      const linkEl = el.querySelector('a[href*="/posts/"], a[href*="/permalink/"], a[href*="story_fbid"]');
      const externalUrl = linkEl?.href || location.href;
      const key = content.slice(0, 60);
      if (seen.has(key)) continue;
      seen.add(key);

      const authorEl = el.querySelector('h2, h3, strong');
      const author = (authorEl?.textContent || 'Facebook').replace(/\s+/g, ' ').trim();

      items.push({
        externalUrl,
        title: content.slice(0, 110),
        author,
        content,
        publishedAt: new Date().toISOString(),
      });
      if (items.length >= 20) break;
    }
  }

  return items;
}

syncBtn.addEventListener('click', async () => {
  const serverUrl = serverUrlInput.value.trim().replace(/\/+$/, '');
  const ingestSecret = secretInput.value.trim();

  chrome.storage.local.set({ serverUrl, ingestSecret });

  syncBtn.disabled = true;
  setStatus('Reading posts from tab…');

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const source = detectSource(tab?.url);
    if (!source || !tab?.id) {
      setStatus('Please switch to an open X, Facebook, or LinkedIn tab.', 'err');
      return;
    }

    const [{ result: items }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractPostsFromPage,
      args: [source],
    });

    if (!items || items.length === 0) {
      setStatus(`No visible posts found on ${source}. Scroll slightly and try again.`, 'err');
      return;
    }

    setStatus(`Sending ${items.length} ${source.toUpperCase()} posts…`);
    const headers = { 'Content-Type': 'application/json' };
    if (ingestSecret) headers['X-Ingest-Secret'] = ingestSecret;

    const res = await fetch(`${serverUrl}/api/ingest/${source}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ items, triggerRefresh: true }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`HTTP ${res.status}: ${errText}`);
    }

    const data = await res.json();
    setStatus(`Synced ${data.ingested} ${source.toUpperCase()} posts & updated feed!`, 'ok');
  } catch (err) {
    setStatus(`Sync failed: ${err.message}`, 'err');
  } finally {
    syncBtn.disabled = false;
  }
});
