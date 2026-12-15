import { useCallback, useEffect, useState } from 'react';
import { Wind, Bell, LogOut, Map as MapIcon, PlusCircle } from 'lucide-react';
import api from './api';
import AuthView from './components/AuthView';
import MapWorkspace from './components/MapWorkspace';
import RoutePlanner from './components/RoutePlanner';
import RouteAnalytics from './components/RouteAnalytics';
import SettingsModal from './components/SettingsModal';
import { activityLabel, scoreMeta } from './constants';

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [routes, setRoutes] = useState([]);
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [showSettings, setShowSettings] = useState(false);

  // Route planner state shared with MapWorkspace
  const [origin, setOrigin] = useState(null);
  const [destination, setDestination] = useState(null);
  const [center, setCenter] = useState(null);
  const [pickTarget, setPickTarget] = useState(null); // 'origin' | 'destination' | 'center' | null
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
        <div style={{ color: 'var(--text-muted)' }}>Loading AeroRoute session…</div>
      </div>
    );
  }

  if (!user) {
    return <AuthView onAuthenticated={(u) => setUser(u)} />;
  }

  const activeRoute = routes.find((r) => r._id === selectedRouteId) || null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-badge">
            <Wind size={18} />
          </div>
          <div>
            <div>AeroRoute</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}>
              15-min Pollution Engine & Clean-Air Travel
            </div>
          </div>
        </div>

        <div className="topbar-actions">
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            Signed in as <strong style={{ color: 'var(--text)' }}>{user.name || user.email}</strong>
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
        {/* Sidebar: Route Planner + Saved Monitored Routes */}
        <aside className="sidebar">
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
            }}
          />

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 13.5 }}>Your Monitored Routes ({routes.length})</strong>
            </div>

            {routes.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '8px 0' }}>
                No saved routes yet. Use the planner above to find the cleanest commute, cycling path, or morning walk loop.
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
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{r.name}</div>
                      <span className="score-badge" style={{ background: m.bg, color: m.color }}>
                        {r.latest?.score ?? '—'}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                      {activityLabel(r.activity)}
                      {r.distanceKm ? ` • ${r.distanceKm} km` : ''}
                      {r.latest?.aqi != null ? ` • AQI ${Math.round(r.latest.aqi)}` : ''}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Main Workspace: Live Map + Detailed 15-min Analytics */}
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

          {activeRoute ? (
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
                Pick or Create a Route to View 15-Min Pollution Analytics
              </div>
              <div style={{ fontSize: 12.5, marginTop: 4 }}>
                <PlusCircle size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Search locations or click on the map in the left panel to compare corridors and loops.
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
