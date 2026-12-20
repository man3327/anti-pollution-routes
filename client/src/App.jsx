import { useCallback, useEffect, useState } from 'react';
import { Bell, LogOut, Map as MapIcon, PlusCircle } from 'lucide-react';
import api from './api';
import AuthView from './components/AuthView';
import MapWorkspace from './components/MapWorkspace';
import RoutePlanner from './components/RoutePlanner';
import RouteAnalytics from './components/RouteAnalytics';
import SettingsModal from './components/SettingsModal';
import { PixelLogo } from './components/PixelScene';
import { activityLabel, scoreMeta } from './constants';

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [routes, setRoutes] = useState([]);
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [sidebarTab, setSidebarTab] = useState('routes'); // 'plan' | 'routes'
  const [showSettings, setShowSettings] = useState(false);

  // Route planner state shared with MapWorkspace
  const [origin, setOrigin] = useState(null);
  const [destination, setDestination] = useState(null);
  const [center, setCenter] = useState(null);
  const [pickTarget, setPickTarget] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [selectedCandidateId, setSelectedCandidateId] = useState(null);

  useEffect(() => {
    const token = localStorage.getItem('aeroroute_token');
    if (!token) {
      setCheckingSession(false);
      return;
    }
    api
      .get('/auth/me')
      .then(({ data }) => setUser(data.user))
      .catch(() => localStorage.removeItem('aeroroute_token'))
      .finally(() => setCheckingSession(false));
  }, []);

  const loadRoutes = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await api.get('/routes');
      setRoutes(data);
      if (data.length === 0) setSidebarTab('plan');
      setSelectedRouteId((prev) => {
        if (prev && data.some((r) => r._id === prev)) return prev;
        return data[0]?._id || null;
      });
    } catch (e) {
      console.error('Failed to load routes:', e);
    }
  }, [user]);

  useEffect(() => {
    loadRoutes();
  }, [loadRoutes]);

  // Subscribe to Server-Sent Events so open dashboards auto-update after every 15-min cycle
  useEffect(() => {
    if (!user) return;
    const token = localStorage.getItem('aeroroute_token');
    if (!token || typeof EventSource === 'undefined') return;

    const base = api.defaults.baseURL || '/api';
    const url = `${base.replace(/\/$/, '')}/events?token=${encodeURIComponent(token)}`;
    const es = new EventSource(url);
    es.addEventListener('cycle:completed', () => {
      loadRoutes();
    });
    return () => es.close();
  }, [user, loadRoutes]);

  const handleMapPicked = useCallback(
    (pt) => {
      if (pickTarget === 'origin') setOrigin(pt);
      if (pickTarget === 'destination') setDestination(pt);
      if (pickTarget === 'center') setCenter(pt);
      setPickTarget(null);
    },
    [pickTarget]
  );

  const logout = () => {
    localStorage.removeItem('aeroroute_token');
    setUser(null);
    setRoutes([]);
    setSelectedRouteId(null);
    setCandidates([]);
  };

  if (checkingSession) {
    return (
      <div className="auth-wrap">
        <div style={{ color: 'var(--text-muted)' }}>Loading AeroRoute…</div>
      </div>
    );
  }

  if (!user) {
    return <AuthView onAuthenticated={(u) => setUser(u)} />;
  }

  const activeRoute = routes.find((r) => r._id === selectedRouteId) || null;
  const selectedCandidate = candidates.find((c) => c.id === selectedCandidateId) || null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-badge">
            <PixelLogo size={20} />
          </div>
          <div>
            <div className="pixel-font" style={{ fontSize: 16 }}>AeroRoute</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>
              Clean-Air Travel & Forecasting
            </div>
          </div>
        </div>

        <div className="topbar-actions">
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            <strong style={{ color: 'var(--text)' }}>{user.name || user.email}</strong>
          </span>
          <button type="button" className="btn btn-sm" onClick={() => setShowSettings(true)}>
            <Bell size={13} /> Alerts & Profile
          </button>
          <button type="button" className="btn btn-sm" onClick={logout}>
            <LogOut size={13} /> Sign Out
          </button>
        </div>
      </header>

      <div className="main-grid">
        {/* Clean Tabbed Sidebar */}
        <aside className="sidebar">
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${sidebarTab === 'routes' ? 'active' : ''}`}
              onClick={() => {
                setSidebarTab('routes');
                setCandidates([]);
              }}
            >
              My Routes ({routes.length})
            </button>
            <button
              type="button"
              className={`segmented-btn ${sidebarTab === 'plan' ? 'active' : ''}`}
              onClick={() => setSidebarTab('plan')}
            >
              + Plan Route
            </button>
          </div>

          {sidebarTab === 'plan' ? (
            <div className="card">
              <RoutePlanner
                defaultActivity={user.preferredActivity}
                origin={origin}
                destination={destination}
                center={center}
                onOriginChange={setOrigin}
                onDestinationChange={setDestination}
                onCenterChange={setCenter}
                pickTarget={pickTarget}
                onStartPick={setPickTarget}
                candidates={candidates}
                selectedCandidateId={selectedCandidateId}
                onCandidatesLoaded={(list) => {
                  setCandidates(list);
                  setSelectedCandidateId(list[0]?.id || null);
                }}
                onSelectCandidate={(c) => setSelectedCandidateId(c?.id || null)}
                onRouteSaved={(newRoute) => {
                  loadRoutes();
                  setSelectedRouteId(newRoute._id);
                  setSidebarTab('routes');
                }}
              />
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {routes.length === 0 ? (
                <div className="card" style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', padding: 20 }}>
                  <p style={{ margin: '0 0 12px' }}>No saved routes yet.</p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setSidebarTab('plan')}>
                    <PlusCircle size={13} /> Plan Your First Route
                  </button>
                </div>
              ) : (
                routes.map((r) => {
                  const m = scoreMeta(r.latest?.score);
                  const isSel = r._id === selectedRouteId && candidates.length === 0;
                  return (
                    <div
                      key={r._id}
                      className={`route-item ${isSel ? 'active' : ''}`}
                      onClick={() => {
                        setCandidates([]);
                        setSelectedCandidateId(null);
                        setSelectedRouteId(r._id);
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <div style={{ fontWeight: 600, fontSize: 13.5 }}>{r.name}</div>
                        <span className="score-badge" style={{ background: m.bg, color: m.color }}>
                          {m.short}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                        {activityLabel(r.activity)}
                        {r.distanceKm ? ` • ${r.distanceKm} km` : ''}
                        {r.latest?.score != null ? ` • Score ${r.latest.score}` : ''}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </aside>

        {/* Main Workspace */}
        <main className="workspace">
          <MapWorkspace
            activeRoute={activeRoute}
            candidates={candidates}
            selectedCandidateId={selectedCandidateId}
            onSelectCandidate={(c) => setSelectedCandidateId(c.id)}
            pickTarget={pickTarget}
            onMapPicked={handleMapPicked}
            plannerOrigin={origin}
            plannerDest={destination}
            plannerCenter={center}
          />

          {/* Show clean focused preview when comparing route candidates instead of complex charts */}
          {candidates.length > 0 && selectedCandidate ? (
            <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 16 }}>Preview: {selectedCandidate.label}</strong>
                  <span
                    className="score-badge"
                    style={{
                      background: scoreMeta(selectedCandidate.score).bg,
                      color: scoreMeta(selectedCandidate.score).color,
                    }}
                  >
                    {scoreMeta(selectedCandidate.score).label} ({selectedCandidate.score}/100)
                  </span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                  {selectedCandidate.distanceKm} km • ~{selectedCandidate.durationMin} min • {selectedCandidate.advice}
                </div>
              </div>
              <div style={{ fontSize: 12.5, color: '#be185d', fontWeight: 700 }}>
                Click <strong>Save & Open</strong> on your favorite option in the left panel to track its 15-min forecast.
              </div>
            </div>
          ) : activeRoute ? (
            <RouteAnalytics
              route={activeRoute}
              onRouteUpdated={loadRoutes}
              onDeleted={() => {
                setSelectedRouteId(null);
                loadRoutes();
              }}
            />
          ) : (
            <div className="card" style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
              <MapIcon size={28} style={{ marginBottom: 8, opacity: 0.7 }} />
              <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)' }}>
                Find a Clean Route to Get Started
              </div>
              <div style={{ fontSize: 13, marginTop: 4 }}>
                Pick your start and finish in <strong>+ Plan Route</strong> to compare direct and long scenic clean paths.
              </div>
            </div>
          )}
        </main>
      </div>

      {showSettings && (
        <SettingsModal
          user={user}
          onSaved={(updated) => setUser(updated)}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
