import { useState } from 'react';
import { User, X, Save, CheckCircle2 } from 'lucide-react';
import api from '../api';
import { ACTIVITIES } from '../constants';

export default function SettingsModal({ user, onSaved, onClose }) {
  const [form, setForm] = useState({
    name: user.name || '',
    preferredActivity: user.preferredActivity || 'commute',
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      const { data } = await api.patch('/auth/me', {
        name: form.name,
        preferredActivity: form.preferredActivity,
      });
      onSaved(data.user);
      setMsg('Profile saved!');
    } catch (err) {
      setMsg(err.response?.data?.error || err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <User size={18} color="#ff2e8b" />
            <h3 className="pixel-font" style={{ margin: 0, fontSize: 16 }}>Profile Settings</h3>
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

          {msg && (
            <div style={{ fontSize: 12.5, color: '#047857', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={14} /> {msg}
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={14} /> {saving ? 'Saving…' : 'Save Profile'}
          </button>
        </form>
      </div>
    </div>
  );
}
