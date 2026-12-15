import { useState } from 'react';
import { Wind, Sparkles, ArrowRight } from 'lucide-react';
import api from '../api';
import { ACTIVITIES } from '../constants';

export default function AuthView({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [preferredActivity, setPreferredActivity] = useState('cycling');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const tzOffsetMin = -new Date().getTimezoneOffset();

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const payload =
        mode === 'login'
          ? { email, password }
          : { name, email, password, preferredActivity, tzOffsetMin };
      const { data } = await api.post(endpoint, payload);
      localStorage.setItem('aeroroute_token', data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setLoading(false);
    }
  };

  const enterDemo = async () => {
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/demo', { tzOffsetMin });
      localStorage.setItem('aeroroute_token', data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div className="brand-badge">
            <Wind size={18} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 20 }}>AeroRoute</h1>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Clean-air routing for commuters, cyclists, walkers & runners
            </div>
          </div>
        </div>

        <div className="pill-group" style={{ marginBottom: 16 }}>
          <button
            type="button"
            className={`pill ${mode === 'login' ? 'active' : ''}`}
            onClick={() => { setMode('login'); setError(''); }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`pill ${mode === 'register' ? 'active' : ''}`}
            onClick={() => { setMode('register'); setError(''); }}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {mode === 'register' && (
            <input
              className="input"
              placeholder="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
          <input
            className="input"
            type="email"
            required
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <input
            className="input"
            type="password"
            required
            minLength={6}
            placeholder="Password (min 6 characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {mode === 'register' && (
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>
                Primary Activity Mode
              </div>
              <div className="pill-group">
                {ACTIVITIES.map((a) => (
                  <button
                    key={a.key}
                    type="button"
                    className={`pill ${preferredActivity === a.key ? 'active' : ''}`}
                    onClick={() => setPreferredActivity(a.key)}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div style={{ color: '#fca5a5', fontSize: 12.5, background: 'rgba(239,68,68,0.12)', padding: '8px 10px', borderRadius: 8 }}>
              {error}
            </div>
          )}

          <button className="btn btn-primary" type="submit" disabled={loading} style={{ marginTop: 4 }}>
            {loading ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Account'}
            <ArrowRight size={15} />
          </button>
        </form>

        <div style={{ margin: '14px 0', textAlign: 'center', fontSize: 12, color: 'var(--text-dim)' }}>
          or try instantly
        </div>

        <button
          type="button"
          className="btn"
          style={{ width: '100%' }}
          disabled={loading}
          onClick={enterDemo}
        >
          <Sparkles size={15} color="#10b981" />
          Launch Demo Explorer (with Sample Route)
        </button>
      </div>
    </div>
  );
}
