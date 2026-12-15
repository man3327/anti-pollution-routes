import { useState } from 'react';
import { Bike, Footprints, Car, Compass, Sparkles, Plus, CheckCircle2 } from 'lucide-react';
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
  const [distanceKm, setDistanceKm] = useState(4);
  const [routeName, setRouteName] = useState('');
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [msg, setMsg] = useState('');

  // Manual coordinates fallback
  const [manual, setManual] = useState({ name: '', oLat: '', oLng: '', dLat: '', dLng: '' });

  const findRoutes = async () => {
    if (!origin || !destination) {
      setMsg('Pick or search both Origin and Destination first.');
      return;
    }
    setMsg('');
    setLoading(true);
    try {
      const { data } = await api.post('/discover/routes', { origin, destination, activity });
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
        : `${origin?.label?.split(',')[0] || 'Start'} → ${destination?.label?.split(',')[0] || 'End'}`;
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
      setMsg(`Saved "${data.route.name}" with 7-day history!`);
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
      setMsg('Route saved and scored!');
      onRouteSaved(data.route);
    } catch (e) {
      setMsg(e.response?.data?.error || e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 14 }}>Plan Clean Route</strong>
        {candidates.length > 0 && (
          <button type="button" className="btn btn-sm" onClick={() => onCandidatesLoaded([])}>
            Clear Options
          </button>
        )}
      </div>

      {/* Mode Tabs */}
      <div className="pill-group">
        <button
          type="button"
          className={`pill ${tab === 'ab' ? 'active' : ''}`}
          onClick={() => { setTab('ab'); onCandidatesLoaded([]); setMsg(''); }}
        >
          <Compass size={12} /> A → B Route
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

      {/* Activity Pills */}
      <div>
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 5 }}>Activity Profile</div>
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
            label="Origin"
            value={origin}
            onChange={onOriginChange}
            isPicking={pickTarget === 'origin'}
            onPickOnMap={() => onStartPick(pickTarget === 'origin' ? null : 'origin')}
            placeholder="Start point or address…"
          />
          <PlaceInput
            label="Destination"
            value={destination}
            onChange={onDestinationChange}
            isPicking={pickTarget === 'destination'}
            onPickOnMap={() => onStartPick(pickTarget === 'destination' ? null : 'destination')}
            placeholder="Destination address…"
          />
          <button type="button" className="btn btn-primary" onClick={findRoutes} disabled={loading}>
            <Sparkles size={14} /> {loading ? 'Scoring Corridors…' : 'Find Cleanest Routes'}
          </button>
        </>
      )}

      {tab === 'loop' && (
        <>
          <PlaceInput
            label="Start / Finish Location"
            value={center}
            onChange={onCenterChange}
            isPicking={pickTarget === 'center'}
            onPickOnMap={() => onStartPick(pickTarget === 'center' ? null : 'center')}
            placeholder="Park, home, or GPS…"
          />
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)' }}>
              <span>Target Loop Distance</span>
              <strong>{distanceKm} km</strong>
            </div>
            <input
              type="range"
              min={2}
              max={15}
              step={1}
              value={distanceKm}
              onChange={(e) => setDistanceKm(Number(e.target.value))}
              style={{ width: '100%', accentColor: '#10b981' }}
            />
          </div>
          <button type="button" className="btn btn-primary" onClick={findLoops} disabled={loading}>
            <Sparkles size={14} /> {loading ? 'Checking Air Around Loops…' : 'Discover Cleanest Loops'}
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
            <input className="input" placeholder="Origin lat" value={manual.oLat} onChange={(e) => setManual({ ...manual, oLat: e.target.value })} />
            <input className="input" placeholder="Origin lng" value={manual.oLng} onChange={(e) => setManual({ ...manual, oLng: e.target.value })} />
            <input className="input" placeholder="Dest lat" value={manual.dLat} onChange={(e) => setManual({ ...manual, dLat: e.target.value })} />
            <input className="input" placeholder="Dest lng" value={manual.dLng} onChange={(e) => setManual({ ...manual, dLng: e.target.value })} />
          </div>
          <button type="button" className="btn btn-primary" onClick={saveManual} disabled={loading}>
            <Plus size={14} /> {loading ? 'Saving…' : 'Save & Score Route'}
          </button>
        </div>
      )}

      {msg && (
        <div style={{ fontSize: 12, color: msg.includes('Saved') ? '#6ee7b7' : '#fcd34d' }}>
          {msg}
        </div>
      )}

      {/* Candidate Results */}
      {candidates.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
          <input
            className="input"
            placeholder="Optional custom route name before saving…"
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
                    <div style={{ fontWeight: 600, fontSize: 13 }}>
                      {c.label}{' '}
                      {c.recommended && (
                        <span style={{ fontSize: 10.5, color: '#10b981', marginLeft: 4 }}>★ Cleanest</span>
                      )}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {c.distanceKm} km • ~{c.durationMin} min • AQI {Math.round(c.aqi)}
                    </div>
                  </div>
                  <span className="score-badge" style={{ background: meta.bg, color: meta.color }}>
                    {c.score}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 6 }}>{c.advice}</div>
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
                    <CheckCircle2 size={12} /> {savingId === c.id ? 'Saving…' : 'Save & Monitor'}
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
