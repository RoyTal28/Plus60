import { useState } from 'react';
import { Check, Copy, Cpu, Save } from 'lucide-react';
import {
  SOURCE_META,
  type AppSettings,
  type SocialSourceId,
  type SourceId,
} from '../../../shared/types';
import { api } from '../api';

interface SettingsDrawerProps {
  settings: AppSettings;
  ingestedCounts: Record<SocialSourceId, number>;
  onSaved: (next: AppSettings, shouldRefresh?: boolean) => void;
  onNotify: (msg: string) => void;
}

const SOURCE_ORDER: SourceId[] = [
  'ynet',
  'walla',
  'x',
  'facebook',
  'linkedin',
  'sports_tech',
];

function buildBookmarkletCode(origin: string): string {
  const endpoint = `${origin.replace(/\/+$/, '')}/api/ingest`;
  const script = `(()=>{const h=location.hostname;const s=/x\\.com|twitter\\.com/.test(h)?'x':/facebook\\.com/.test(h)?'facebook':/linkedin\\.com/.test(h)?'linkedin':null;if(!s){alert('Open X, Facebook, or LinkedIn first.');return;}const items=[];const seen=new Set();if(s==='x'){document.querySelectorAll('article[data-testid="tweet"]').forEach(e=>{const t=(e.querySelector('[data-testid="tweetText"]')?.textContent||'').trim();if(t.length<12)return;const a=e.querySelector('a[href*="/status/"]')?.getAttribute('href')||'';const u=a?new URL(a,location.origin).href:location.href;if(seen.has(u))return;seen.add(u);items.push({externalUrl:u,title:t.slice(0,110),author:(e.querySelector('[data-testid="User-Name"]')?.textContent||'X').split('·')[0].trim(),content:t});});}else if(s==='linkedin'){document.querySelectorAll('div.feed-shared-update-v2,article[data-urn]').forEach(e=>{const t=(e.querySelector('.feed-shared-update-v2__description,.update-components-text')?.textContent||'').replace(/\\s+/g,' ').trim();if(t.length<20)return;const k=t.slice(0,50);if(seen.has(k))return;seen.add(k);items.push({externalUrl:location.href,title:t.slice(0,110),author:(e.querySelector('.update-components-actor__title')?.textContent||'LinkedIn').trim(),content:t});});}else{document.querySelectorAll('div[role="article"]').forEach(e=>{const t=(e.querySelector('div[data-ad-preview="message"],div[dir="auto"]')?.textContent||'').replace(/\\s+/g,' ').trim();if(t.length<20)return;const k=t.slice(0,50);if(seen.has(k))return;seen.add(k);items.push({externalUrl:location.href,title:t.slice(0,110),author:(e.querySelector('h2,h3,strong')?.textContent||'Facebook').trim(),content:t});});}if(!items.length){alert('No visible posts found yet — scroll slightly and click again.');return;}fetch('${endpoint}/'+s,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:items.slice(0,20),triggerRefresh:true})}).then(r=>r.json()).then(d=>alert('Synced '+(d.ingested||0)+' '+s.toUpperCase()+' posts!')).catch(err=>alert('Sync failed: '+err.message));})();`;
  return `javascript:${script}`;
}

export function SettingsDrawer({
  settings,
  ingestedCounts,
  onSaved,
  onNotify,
}: SettingsDrawerProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [ollamaTest, setOllamaTest] = useState<{
    checked: boolean;
    reachable: boolean;
    models: string[];
    error?: string;
  } | null>(null);
  const [testingOllama, setTestingOllama] = useState(false);
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);

  const totalQuota = SOURCE_ORDER.reduce((sum, id) => sum + (draft.quotas[id] || 0), 0);

  const handleQuotaChange = (id: SourceId, val: string) => {
    const num = Math.max(0, Math.min(60, Number.parseInt(val || '0', 10) || 0));
    setDraft((prev) => ({
      ...prev,
      quotas: { ...prev.quotas, [id]: num },
    }));
  };

  const handleBridgeChange = (key: keyof AppSettings['bridges'], raw: string) => {
    const urls = raw
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    setDraft((prev) => ({
      ...prev,
      bridges: { ...prev.bridges, [key]: urls },
    }));
  };

  const handleSave = async (refreshAfter: boolean) => {
    setSaving(true);
    try {
      const res = await api.saveSettings(draft);
      onSaved(res.settings, refreshAfter);
      onNotify(refreshAfter ? 'Settings saved — refreshing feed…' : 'Settings saved');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleTestOllama = async () => {
    setTestingOllama(true);
    try {
      const res = await api.testOllama(draft.ollamaBaseUrl);
      setOllamaTest({ checked: true, ...res });
    } catch (err) {
      setOllamaTest({
        checked: true,
        reachable: false,
        models: [],
        error: err instanceof Error ? err.message : 'Test failed',
      });
    } finally {
      setTestingOllama(false);
    }
  };

  const handleCopyBookmarklet = async () => {
    const code = buildBookmarkletCode(window.location.origin);
    try {
      await navigator.clipboard.writeText(code);
      setCopiedBookmarklet(true);
      onNotify('Bookmarklet copied — paste as a browser bookmark URL');
      setTimeout(() => setCopiedBookmarklet(false), 2500);
    } catch {
      onNotify('Could not copy automatically');
    }
  };

  return (
    <section className="settings-view" aria-label="Settings">
      {/* Per-source Quotas */}
      <div className="settings-card">
        <h2>Top 60 Source Quotas</h2>
        <p className="settings-desc">
          Choose how many top posts to pull from each source every 4 hours. Current total:{' '}
          <strong>{totalQuota}</strong> posts (target: 60).
        </p>

        <div className="quota-grid">
          {SOURCE_ORDER.map((id) => (
            <div key={id} className="field-group" style={{ marginBottom: 0 }}>
              <label className="field-label" htmlFor={`quota-${id}`}>
                {SOURCE_META[id].label}
              </label>
              <input
                id={`quota-${id}`}
                type="number"
                min={0}
                max={60}
                className="field-input"
                value={draft.quotas[id]}
                onChange={(e) => handleQuotaChange(id, e.target.value)}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Local Ollama */}
      <div className="settings-card">
        <h2>Local Ollama Summarizer</h2>
        <p className="settings-desc">
          Zero paid API keys. When Ollama is running on your laptop, Pulse60 uses it to write
          Hebrew/English summaries. Otherwise it automatically falls back to Smart Extractive Digest.
        </p>

        <div className="field-group">
          <label className="field-label" htmlFor="ollama-url-input">
            Ollama Base URL
          </label>
          <input
            id="ollama-url-input"
            type="url"
            className="field-input"
            value={draft.ollamaBaseUrl}
            onChange={(e) => setDraft({ ...draft, ollamaBaseUrl: e.target.value })}
            placeholder="http://localhost:11434"
          />
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="ollama-model-input">
            Model Name
          </label>
          <input
            id="ollama-model-input"
            type="text"
            className="field-input"
            value={draft.ollamaModel}
            onChange={(e) => setDraft({ ...draft, ollamaModel: e.target.value })}
            placeholder="llama3.2"
          />
        </div>

        <div className="btn-row" style={{ marginBottom: ollamaTest ? 10 : 0 }}>
          <button
            id="test-ollama-btn"
            type="button"
            className="btn-secondary"
            onClick={handleTestOllama}
            disabled={testingOllama}
          >
            <Cpu size={16} />
            <span>{testingOllama ? 'Testing…' : 'Test Ollama Connection'}</span>
          </button>
        </div>

        {ollamaTest && (
          <div className={`status-banner ${ollamaTest.reachable ? '' : 'error'}`}>
            {ollamaTest.reachable
              ? `Connected! Available models: ${ollamaTest.models.join(', ') || 'none pulled yet'}`
              : `Ollama unreachable (${ollamaTest.error || 'offline'}). Smart Extractive fallback is active.`}
          </div>
        )}
      </div>

      {/* Browser Sync & Social Bridges */}
      <div className="settings-card">
        <h2>Social Media Browser Sync & Bridges</h2>
        <p className="settings-desc">
          Sync your real algorithmic feeds from your logged-in Chrome browser on your laptop using
          the unpacked extension in <code>./extension</code>, the 1-click bookmarklet below, or{' '}
          <code>npm run sync:browser</code> (Playwright CDP).
        </p>

        <div className="sync-pill-row">
          {(['x', 'facebook', 'linkedin'] as SocialSourceId[]).map((src) => {
            const count = ingestedCounts[src] || 0;
            return (
              <span key={src} className={`sync-pill ${count > 0 ? 'live' : ''}`}>
                {SOURCE_META[src].shortLabel}:{' '}
                {count > 0 ? `${count} synced` : 'Demo fallback'}
              </span>
            );
          })}
        </div>

        <div className="btn-row" style={{ marginBottom: 14 }}>
          <button
            id="copy-bookmarklet-btn"
            type="button"
            className="btn-secondary"
            onClick={handleCopyBookmarklet}
          >
            {copiedBookmarklet ? <Check size={16} /> : <Copy size={16} />}
            <span>{copiedBookmarklet ? 'Copied Bookmarklet' : 'Copy 1-Click Sync Bookmarklet'}</span>
          </button>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="bridge-x">
            Optional X RSS/JSON Bridge URLs (one per line)
          </label>
          <textarea
            id="bridge-x"
            className="field-textarea"
            value={draft.bridges.x.join('\n')}
            onChange={(e) => handleBridgeChange('x', e.target.value)}
            placeholder="https://rss.app/feeds/..."
          />
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="bridge-fb">
            Optional Facebook RSS/JSON Bridge URLs
          </label>
          <textarea
            id="bridge-fb"
            className="field-textarea"
            value={draft.bridges.facebook.join('\n')}
            onChange={(e) => handleBridgeChange('facebook', e.target.value)}
            placeholder="https://rss.app/feeds/..."
          />
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="bridge-li">
            Optional LinkedIn RSS/JSON Bridge URLs
          </label>
          <textarea
            id="bridge-li"
            className="field-textarea"
            value={draft.bridges.linkedin.join('\n')}
            onChange={(e) => handleBridgeChange('linkedin', e.target.value)}
            placeholder="https://rss.app/feeds/..."
          />
        </div>

        <div className="field-group" style={{ marginBottom: 0 }}>
          <label className="field-label" htmlFor="bridge-rss">
            Extra News / Sports / Tech RSS Feeds
          </label>
          <textarea
            id="bridge-rss"
            className="field-textarea"
            value={draft.bridges.extraRss.join('\n')}
            onChange={(e) => handleBridgeChange('extraRss', e.target.value)}
            placeholder="https://example.com/rss.xml"
          />
        </div>
      </div>

      {/* Save Actions */}
      <div className="btn-row">
        <button
          id="save-settings-btn"
          type="button"
          className="btn-primary"
          onClick={() => handleSave(false)}
          disabled={saving}
        >
          <Save size={16} />
          <span>{saving ? 'Saving…' : 'Save Settings'}</span>
        </button>

        <button
          id="save-and-refresh-btn"
          type="button"
          className="btn-secondary"
          onClick={() => handleSave(true)}
          disabled={saving}
        >
          Save & Refresh Now
        </button>
      </div>
    </section>
  );
}
