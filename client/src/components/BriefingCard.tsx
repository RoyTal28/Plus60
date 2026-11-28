import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { BriefingDigest } from '../../../shared/types';

interface BriefingCardProps {
  briefing: BriefingDigest | null;
}

export function BriefingCard({ briefing }: BriefingCardProps) {
  const [expanded, setExpanded] = useState(true);

  if (!briefing || briefing.sections.length === 0) return null;

  return (
    <section className="briefing-card" aria-label="4-Hour Briefing">
      <button
        id="briefing-toggle-btn"
        type="button"
        className="briefing-header"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <div className="briefing-title-wrap">
          <span className="briefing-kicker">4-Hour Briefing</span>
          <h2 className="briefing-title">Top Highlights Across Your Interests</h2>
        </div>

        <div className="briefing-meta">
          <span className="mode-pill">
            {briefing.summarizerMode === 'ollama' ? 'Ollama AI' : 'Smart Digest'}
          </span>
          {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </div>
      </button>

      {expanded && (
        <div className="briefing-body">
          {briefing.sections.map((section) => (
            <div key={section.id} className="briefing-section">
              <h3 className="briefing-section-title">{section.title}</h3>
              <ul className="briefing-list">
                {section.bullets.map((bullet) => (
                  <li key={bullet.postId} className="briefing-item">
                    <a
                      href={bullet.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      dir={bullet.language === 'he' ? 'rtl' : 'ltr'}
                    >
                      {bullet.text}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
