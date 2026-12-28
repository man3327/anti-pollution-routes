import { useEffect, useState } from 'react';
import { Bell, X, Save, CheckCircle2 } from 'lucide-react';
import api from '../api';
import { ACTIVITIES } from '../constants';

export default function SettingsModal({ user, onSaved, onClose }) {
  const [form, setForm] = useState({
    name: user.name || '',
    notify: user.notify ?? true,
    preferredActivity: user.preferredActivity || 'commute',
    alertThreshold: user.alertThreshold ?? 60,
    startHour: user.preferredWindow?.startHour ?? 5,
    endHour: user.preferredWindow?.endHour ?? 21,
  });
  const [logs, setLogs] = useState([]);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [emailProvider, setEmailProvider] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.get('/notifications').then(({ data }) => {
      setLogs(data.logs || []);
      setEmailConfigured(Boolean(data.emailConfigured));
      setEmailProvider(data.emailProvider || null);
    }).catch(() => {});
  }, []);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      const { data } = await api.patch('/auth/me', {
        name: form.name,
        notify: form.notify,
        preferredActivity: form.preferredActivity,
        alertThreshold: Number(form.alertThreshold),
        preferredWindow: {
          startHour: Number(form.startHour),
          endHour: Number(form.endHour),
        },
      });
      onSaved(data.user);
      setMsg('Preferences saved!');
    } catch (err) {
      setMsg(err.response?.data?.error || err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bell size={18} color="#ff2e8b" />
            <h3 className="pixel-font" style={{ margin: 0, fontSize: 16 }}>Alerts & Profile</h3>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Display Name</label>
            <input
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>

          <div>
            <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
              Default Activity Mode
            </label>
            <div className="pill-group">
              {ACTIVITIES.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  className={`pill ${form.preferredActivity === a.key ? 'active' : ''}`}
                  onClick={() => setForm({ ...form, preferredActivity: a.key })}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.notify}
              onChange={(e) => setForm({ ...form, notify: e.target.checked })}
            />
            <span>Email me automatically when pollution is lowest (checked every 15 min)</span>
          </label>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)' }}>
              <span>Only alert when score is at or below</span>
              <strong>{form.alertThreshold}/100</strong>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              step={5}
              value={form.alertThreshold}
              onChange={(e) => setForm({ ...form, alertThreshold: Number(e.target.value) })}
              style={{ width: '100%', accentColor: '#ff2e8b' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Alert Window Start (Hour)</label>
              <input
                type="number"
                min={0}
                max={23}
                className="input"
                value={form.startHour}
                onChange={(e) => setForm({ ...form, startHour: e.target.value })}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Alert Window End (Hour)</label>
              <input
                type="number"
                min={0}
                max={23}
                className="input"
                value={form.endHour}
                onChange={(e) => setForm({ ...form, endHour: e.target.value })}
              />
            </div>
          </div>

          {msg && (
            <div style={{ fontSize: 12.5, color: '#047857', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={14} /> {msg}
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={14} /> {saving ? 'Saving…' : 'Save Preferences'}
          </button>
        </form>

        <div style={{ marginTop: 18, borderTop: '2px solid var(--border-muted)', paddingTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong style={{ fontSize: 13 }}>Recent Notification Log</strong>
            <span style={{ fontSize: 11, fontWeight: 700, color: emailConfigured ? '#047857' : '#b45309' }}>
              {emailConfigured ? `Email API Active (${emailProvider})` : 'In-App Log Mode (Add RESEND_API_KEY for Emails)'}
            </span>
          </div>
          {logs.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              No alerts triggered yet. Click "Email Alert" on any route to preview.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
              {logs.map((l) => (
                <div
                  key={l._id}
                  style={{
                    fontSize: 12,
                    padding: '8px 10px',
                    borderRadius: 9,
                    background: '#fff5fa',
                    border: '1.5px solid #18181b',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{l.routeName}</strong>
                    <span style={{ color: '#be185d', fontWeight: 700 }}>Best {l.bestTime} (Score {l.score})</span>
                  </div>
                  <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>
                    {l.status} • {l.message}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
