import { useState } from 'react';
import { ArrowRight, CalendarClock, Compass, MapPin, Sparkles, X } from 'lucide-react';
import api from '../api';
import { ACTIVITIES } from '../constants';
import { PixelHeroScene, PixelLogo } from './PixelScene';

export default function AuthView({ onAuthenticated }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [preferredActivity, setPreferredActivity] = useState('cycling');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const getTzOffset = () => -new Date().getTimezoneOffset();

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const payload =
        mode === 'login'
          ? { email, password }
          : { name, email, password, preferredActivity, tzOffsetMin: getTzOffset() };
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
      const { data } = await api.post('/auth/demo', { tzOffsetMin: getTzOffset() });
      localStorage.setItem('aeroroute_token', data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleQuickStart = (e) => {
    e.preventDefault();
    setModalOpen(true);
  };

  return (
    <div className="landing-shell">
      {/* Top Navbar */}
      <nav className="landing-nav">
        <div className="brand">
          <div className="brand-badge">
            <PixelLogo size={20} />
          </div>
          <span className="pixel-font" style={{ fontSize: 19 }}>AeroRoute</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => { setMode('login'); setModalOpen(true); }}
          >
            Sign In
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => { setMode('register'); setModalOpen(true); }}
          >
            Get started <ArrowRight size={14} />
          </button>
        </div>
      </nav>

      {/* Hero */}
      <section className="landing-hero">
        <h1 className="landing-title">
          Clean air.
          <br />
          Smart routes.
        </h1>
        <p className="landing-sub">
          AeroRoute finds low-pollution paths for cyclists, morning walkers, runners, and daily commuters — scored every 15 minutes.
        </p>

        <PixelHeroScene />

        {/* Pixo-style Search/Login Pill Bar */}
        <form className="landing-pill-form" onSubmit={handleQuickStart}>
          <Sparkles size={17} color="#ff2e8b" />
          <input
            className="landing-pill-input"
            type="email"
            placeholder="Enter your email to get started or click Demo →"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button type="submit" className="btn btn-sm btn-primary" style={{ borderRadius: 99, padding: '8px 14px' }}>
            <ArrowRight size={15} />
          </button>
        </form>

        <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" disabled={loading} onClick={enterDemo}>
            <Sparkles size={13} color="#ff2e8b" />
            {loading ? 'Launching…' : 'Try Demo Explorer Instantly'}
          </button>
        </div>
        {error && !modalOpen && (
          <div style={{ color: '#dc2626', fontSize: 12.5, marginTop: 8, fontWeight: 600 }}>{error}</div>
        )}
      </section>

      {/* Hot-Pink Pixel Footer Feature Band */}
      <section className="pink-band">
        <div className="pink-band-inner">
          <div className="pixel-font" style={{ fontSize: 11, color: '#ffffff', letterSpacing: '0.08em' }}>
            BUILT FOR CLEANER TRAVEL
          </div>
          <div className="pink-cards">
            <div className="pink-feature-card">
              <div className="brand-badge" style={{ width: 38, height: 38, flexShrink: 0 }}>
                <Compass size={18} />
              </div>
              <div>
                <strong style={{ fontSize: 14 }}>Long & Clean Paths</strong>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                  Compare direct roads vs quieter greenway detours & park loops.
                </div>
              </div>
            </div>

            <div className="pink-feature-card">
              <div className="brand-badge" style={{ width: 38, height: 38, flexShrink: 0 }}>
                <CalendarClock size={18} />
              </div>
              <div>
                <strong style={{ fontSize: 14 }}>15-Min Auto Alerts</strong>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                  7-day history + multi-day forecast emails when air is cleanest.
                </div>
              </div>
            </div>

            <div className="pink-feature-card">
              <div className="brand-badge" style={{ width: 38, height: 38, flexShrink: 0 }}>
                <MapPin size={18} />
              </div>
              <div>
                <strong style={{ fontSize: 14 }}>Live GPS Tracking</strong>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                  Updates the map and local AQI live as you walk, run, or cycle.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Sign In / Create Account Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-panel" style={{ maxWidth: 430 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div className="brand-badge" style={{ width: 32, height: 32 }}>
                  <PixelLogo size={18} />
                </div>
                <span className="pixel-font" style={{ fontSize: 16 }}>
                  {mode === 'login' ? 'Sign In' : 'Create Account'}
                </span>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)}>
                <X size={14} />
              </button>
            </div>

            <div className="pill-group" style={{ marginBottom: 14 }}>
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
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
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
                <div style={{ color: '#dc2626', fontSize: 12.5, background: '#fee2e2', border: '1.5px solid #dc2626', padding: '8px 10px', borderRadius: 8, fontWeight: 600 }}>
                  {error}
                </div>
              )}

              <button className="btn btn-primary" type="submit" disabled={loading} style={{ marginTop: 4 }}>
                {loading ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Account'}
                <ArrowRight size={15} />
              </button>
            </form>

            <div style={{ marginTop: 12 }}>
              <button type="button" className="btn" style={{ width: '100%' }} disabled={loading} onClick={enterDemo}>
                <Sparkles size={14} color="#ff2e8b" />
                Launch Demo Explorer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
