import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { api } from '../api';

interface PasscodeGateProps {
  onUnlocked: () => void;
}

export function PasscodeGate({ onUnlocked }: PasscodeGateProps) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.login(passcode);
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect passcode');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="gate-shell">
      <form className="gate-card" onSubmit={handleSubmit}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <Lock size={20} />
          <h1>Pulse60</h1>
        </div>
        <p>Enter your personal passcode to access your feed over Cloudflare Tunnel.</p>

        <div className="field-group">
          <label className="field-label" htmlFor="passcode-input">
            Passcode
          </label>
          <input
            id="passcode-input"
            type="password"
            className="field-input"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Enter passcode"
            autoFocus
            required
          />
        </div>

        {error && (
          <div className="status-banner error" style={{ marginBottom: 12 }}>
            {error}
          </div>
        )}

        <button
          id="passcode-submit-btn"
          type="submit"
          className="btn-primary"
          style={{ width: '100%' }}
          disabled={submitting}
        >
          {submitting ? 'Unlocking…' : 'Unlock Feed'}
        </button>
      </form>
    </main>
  );
}
