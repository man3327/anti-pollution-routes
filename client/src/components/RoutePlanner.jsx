import { useState } from 'react';
import { Bike, Footprints, Car, Compass, Sparkles, Plus, CheckCircle2, Route as RouteIcon } from 'lucide-react';
import api from '../api';
import PlaceInput from './PlaceInput';
import { ACTIVITIES, scoreMeta } from '../constants';

const activityIcon = (key) => {
  if (key === 'cycling') return <Bike size={13} />;
  if (key === 'walking' || key === 'running') return <Footprints size={13} />;
  return <Car size={13} />;
};

export default function RoutePlanner({
  defaultActivity = 'commute',
  origin,
  destination,
  center,
  onOriginChange,
  onDestinationChange,
  onCenterChange,
  pickTarget,
  onStartPick,
  candidates,
  selectedCandidateId,
  onCandidatesLoaded,
  onSelectCandidate,
  onRouteSaved,
}) {
  const [tab, setTab] = useState('ab'); // 'ab' | 'loop' | 'manual'
  const [activity, setActivity] = useState(defaultActivity);
  const [preferLongClean, setPreferLongClean] = useState(true);
  const [distanceKm, setDistanceKm] = useState(4);
  const [routeName, setRouteName] = useState('');
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [msg, setMsg] = useState('');
  const [manual, setManual] = useState({ name: '', oLat: '', oLng: '', dLat: '', dLng: '' });

  const findRoutes = async () => {
    if (!origin || !destination) {
      setMsg('Pick or search both Start and Finish locations first.');
      return;
    }
    setMsg('');
    setLoading(true);
    try {
      const { data } = await api.post('/discover/routes', {
        origin,
        destination,
        activity,
        preferLongClean,
      });
      onCandidatesLoaded(data.routes || []);
      if (data.routes?.[0]) onSelectCandidate(data.routes[0]);
    } catch (e) {
      setMsg(e.response?.data?.error || e.message);
    } finally {
      setLoading(false);
    }
  };

  const findLoops = async () => {
    if (!center) {
      setMsg('Pick a starting location (GPS, search, or click map) for your loop.');
      return;
    }
    setMsg('');
    setLoading(true);
    try {
      const loopActivity = activity === 'commute' ? 'walking' : activity;
      const { data } = await api.post('/discover/loops', {
        center,
        activity: loopActivity,
        distanceKm,
      });
      onCandidatesLoaded(data.loops || []);
      if (data.loops?.[0]) onSelectCandidate(data.loops[0]);
    } catch (e) {
      setMsg(e.response?.data?.error || e.message);
    } finally {
      setLoading(false);
    }
  };

  const saveCandidate = async (c) => {
    setSavingId(c.id);
    setMsg('');
    try {
      const fallbackName = c.isLoop
        ? `${activity === 'cycling' ? 'Cycle' : activity === 'running' ? 'Run' : 'Morning Walk'} ${c.label}`
        : `${origin?.label?.split(',')[0] || 'Start'} → ${destination?.label?.split(',')[0] || 'Finish'}`;
      const name = routeName.trim() || fallbackName;
      const { data } = await api.post('/routes', {
        name,
        activity: tab === 'loop' && activity === 'commute' ? 'walking' : activity,
        origin: c.origin,
        destination: c.destination,
        geometry: c.geometry,
        distanceKm: c.distanceKm,
        durationMin: c.durationMin,
        isLoop: Boolean(c.isLoop),
      });
      onCandidatesLoaded([]);
      setRouteName('');
      onRouteSaved(data.route);
    } catch (e) {
      setMsg(e.response?.data?.error || e.message);
    } finally {
      setSavingId(null);
    }
  };

  const saveManual = async () => {
    const vals = [manual.oLat, manual.oLng, manual.dLat, manual.dLng].map(Number);
    if (!manual.name.trim() || vals.some((n) => Number.isNaN(n))) {
      setMsg('Enter a route name and valid numeric coordinates.');
      return;
    }
    setLoading(true);
    setMsg('');
    try {
      const { data } = await api.post('/routes', {
        name: manual.name.trim(),
        activity,
        origin: { lat: vals[0], lng: vals[1] },
        destination: { lat: vals[2], lng: vals[3] },
      });
      setManual({ name: '', oLat: '', oLng: '', dLat: '', dLng: '' });
      onRouteSaved(data.route);
    } catch (e) {
      setMsg(e.response?.data?.error || e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="pill-group">
        <button
          type="button"
          className={`pill ${tab === 'ab' ? 'active' : ''}`}
          onClick={() => { setTab('ab'); onCandidatesLoaded([]); setMsg(''); }}
        >
          <Compass size={12} /> Point A → B
        </button>
        <button
          type="button"
          className={`pill ${tab === 'loop' ? 'active' : ''}`}
          onClick={() => {
            setTab('loop');
            if (activity === 'commute') setActivity('walking');
            onCandidatesLoaded([]);
            setMsg('');
          }}
        >
          <Footprints size={12} /> Walk / Run / Cycle Loop
        </button>
        <button
          type="button"
          className={`pill ${tab === 'manual' ? 'active' : ''}`}
          onClick={() => { setTab('manual'); onCandidatesLoaded([]); setMsg(''); }}
        >
          Coords
        </button>
      </div>

      {/* Activity */}
      <div>
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 5 }}>How are you traveling?</div>
        <div className="pill-group">
          {ACTIVITIES.filter((a) => (tab === 'loop' ? a.key !== 'commute' : true)).map((a) => (
            <button
              key={a.key}
              type="button"
              className={`pill ${activity === a.key ? 'active' : ''}`}
              onClick={() => setActivity(a.key)}
              title={a.desc}
            >
              {activityIcon(a.key)} {a.short}
            </button>
          ))}
        </div>
      </div>

      {tab === 'ab' && (
        <>
          <PlaceInput
            label="Start"
            value={origin}
            onChange={onOriginChange}
            isPicking={pickTarget === 'origin'}
            onPickOnMap={() => onStartPick(pickTarget === 'origin' ? null : 'origin')}
            placeholder="Search start location…"
          />
          <PlaceInput
            label="Finish"
            value={destination}
            onChange={onDestinationChange}
            isPicking={pickTarget === 'destination'}
            onPickOnMap={() => onStartPick(pickTarget === 'destination' ? null : 'destination')}
            placeholder="Search destination…"
          />

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 11px',
              borderRadius: 10,
              background: preferLongClean ? '#fff0f7' : '#ffffff',
              border: '2px solid #18181b',
              boxShadow: preferLongClean ? '2px 2px 0 #ff2e8b' : 'none',
              cursor: 'pointer',
              fontSize: 12.5,
            }}
          >
            <input
              type="checkbox"
              checked={preferLongClean}
              onChange={(e) => setPreferLongClean(e.target.checked)}
            />
            <div>
              <div style={{ fontWeight: 600 }}>Find long & clean scenic path</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Includes wider low-traffic detours with cleaner air
              </div>
            </div>
          </label>

          <button type="button" className="btn btn-primary" onClick={findRoutes} disabled={loading}>
            <Sparkles size={14} /> {loading ? 'Finding Cleanest Paths…' : 'Find Clean Routes'}
          </button>
        </>
      )}

      {tab === 'loop' && (
        <>
          <PlaceInput
            label="Start / Finish Point"
            value={center}
            onChange={onCenterChange}
            isPicking={pickTarget === 'center'}
            onPickOnMap={() => onStartPick(pickTarget === 'center' ? null : 'center')}
            placeholder="Park, home, or GPS…"
          />
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)' }}>
              <span>Loop Distance</span>
              <strong>{distanceKm} km</strong>
            </div>
            <input
              type="range"
              min={2}
              max={15}
              step={1}
              value={distanceKm}
              onChange={(e) => setDistanceKm(Number(e.target.value))}
              style={{ width: '100%', accentColor: '#ff2e8b' }}
            />
          </div>
          <button type="button" className="btn btn-primary" onClick={findLoops} disabled={loading}>
            <Sparkles size={14} /> {loading ? 'Checking Nearby Loops…' : 'Discover Cleanest Loops'}
          </button>
        </>
      )}

      {tab === 'manual' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input
            className="input"
            placeholder="Route name (e.g. Home to Office)"
            value={manual.name}
            onChange={(e) => setManual({ ...manual, name: e.target.value })}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <input className="input" placeholder="Start lat" value={manual.oLat} onChange={(e) => setManual({ ...manual, oLat: e.target.value })} />
            <input className="input" placeholder="Start lng" value={manual.oLng} onChange={(e) => setManual({ ...manual, oLng: e.target.value })} />
            <input className="input" placeholder="Finish lat" value={manual.dLat} onChange={(e) => setManual({ ...manual, dLat: e.target.value })} />
            <input className="input" placeholder="Finish lng" value={manual.dLng} onChange={(e) => setManual({ ...manual, dLng: e.target.value })} />
          </div>
          <button type="button" className="btn btn-primary" onClick={saveManual} disabled={loading}>
            <Plus size={14} /> {loading ? 'Saving…' : 'Save & Open Route'}
          </button>
        </div>
      )}

      {msg && (
        <div style={{ fontSize: 12, color: '#dc2626', fontWeight: 600 }}>{msg}</div>
      )}

      {candidates.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
              {candidates.length} Route Options
            </span>
            <button type="button" className="btn btn-sm" onClick={() => onCandidatesLoaded([])}>
              Clear
            </button>
          </div>
          <input
            className="input"
            placeholder="Name this route (optional)…"
            value={routeName}
            onChange={(e) => setRouteName(e.target.value)}
          />
          {candidates.map((c) => {
            const meta = scoreMeta(c.score);
            const isSel = c.id === selectedCandidateId;
            return (
              <div
                key={c.id}
                className={`route-item ${isSel ? 'active' : ''}`}
                onClick={() => onSelectCandidate(c)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <RouteIcon size={13} color={meta.color} />
                      {c.label}
                      {c.recommended && (
                        <span style={{ fontSize: 10.5, color: '#ff2e8b', fontWeight: 800 }}>★ Best</span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      {c.distanceKm} km • ~{c.durationMin} min
                    </div>
                  </div>
                  <span className="score-badge" style={{ background: meta.bg, color: meta.color }}>
                    {meta.short} ({c.score})
                  </span>
                </div>
                {c.comparisonNote && (
                  <div style={{ fontSize: 11.5, color: '#047857', fontWeight: 700, marginTop: 5 }}>
                    {c.comparisonNote}
                  </div>
                )}
                <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={savingId === c.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      saveCandidate(c);
                    }}
                  >
                    <CheckCircle2 size={12} /> {savingId === c.id ? 'Saving…' : 'Save & Open'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
