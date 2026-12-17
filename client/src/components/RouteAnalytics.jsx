import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  CartesianGrid,
} from 'recharts';
import {
  RefreshCw,
  Trash2,
  Mail,
  Sunrise,
  Sun,
  Sunset,
  Clock,
  Sliders,
  LayoutDashboard,
  CalendarClock,
} from 'lucide-react';
import api from '../api';
import { ACTIVITIES, activityLabel, formatClock12, scoreMeta, trafficLabel } from '../constants';

export default function RouteAnalytics({ route, onRouteUpdated, onDeleted }) {
  const [section, setSection] = useState('overview'); // 'overview' | 'schedule' | 'details'
  const [viewMode, setViewMode] = useState('slots'); // 'slots' | 'forecast'
  const [forecastDay, setForecastDay] = useState(1);
  const [slotFilter, setSlotFilter] = useState('top10'); // 'top10' | 'morning' | 'midday' | 'evening' | 'all'
  const [activityView, setActivityView] = useState(route.activity || 'commute');

  const [latest, setLatest] = useState(route.latest || null);
  const [tableData, setTableData] = useState(null);
  const [summaryDays, setSummaryDays] = useState([]);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setActivityView(route.activity || 'commute');
    setLatest(route.latest || null);
    setStatusMsg('');
  }, [route._id, route.activity, route.latest]);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const url =
        viewMode === 'slots'
          ? `/routes/${route._id}/slots?activity=${activityView}`
          : `/routes/${route._id}/forecast?days=${forecastDay}&activity=${activityView}`;
      const [mainRes, latestRes, summaryRes] = await Promise.all([
        api.get(url),
        api.get(`/routes/${route._id}/latest`),
        api.get(`/routes/${route._id}/forecast/summary?activity=${activityView}`),
      ]);
      setTableData(mainRes.data);
      setLatest(latestRes.data);
      setSummaryDays(summaryRes.data?.days || []);
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    } finally {
      setLoading(false);
    }
  }, [route._id, viewMode, forecastDay, activityView]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const refreshNow = async () => {
    setStatusMsg('Refreshing air quality, weather & traffic…');
    try {
      const { data } = await api.post(`/routes/${route._id}/refresh`);
      setLatest(data);
      setStatusMsg('Live conditions updated.');
      await loadAnalytics();
      onRouteUpdated();
    } catch (e) {
      setStatusMsg('Refresh failed: ' + (e.response?.data?.error || e.message));
    }
  };

  const changeRouteActivity = async (newActivity) => {
    setActivityView(newActivity);
    try {
      await api.patch(`/routes/${route._id}`, { activity: newActivity });
      onRouteUpdated();
    } catch {
      // keep local view
    }
  };

  const sendTestEmail = async () => {
    setStatusMsg('Sending clean-window alert…');
    try {
      const { data } = await api.post(`/routes/${route._id}/notify-test`);
      setStatusMsg(data.message || `Alert status: ${data.status}`);
    } catch (e) {
      setStatusMsg('Alert failed: ' + (e.response?.data?.error || e.message));
    }
  };

  const removeRoute = async () => {
    if (!window.confirm(`Delete "${route.name}"?`)) return;
    await api.delete(`/routes/${route._id}`);
    onDeleted();
  };

  const filteredSlots = useMemo(() => {
    const rows = (tableData?.table || []).filter((r) => r.score !== null);
    if (slotFilter === 'morning') return rows.filter((r) => r.hour >= 5 && r.hour < 9);
    if (slotFilter === 'midday') return rows.filter((r) => r.hour >= 10 && r.hour < 16);
    if (slotFilter === 'evening') return rows.filter((r) => r.hour >= 17 && r.hour < 21);
    if (slotFilter === 'top10') return [...rows].sort((a, b) => a.score - b.score).slice(0, 10);
    return rows;
  }, [tableData, slotFilter]);

  const activeScore =
    latest?.activityScores?.[activityView] != null
      ? latest.activityScores[activityView]
      : latest?.score;
  const activeMeta = scoreMeta(activeScore);
  const windows = tableData?.windows || {};
  const bestOverall = tableData?.best;

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Clean Hero Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 className="pixel-font" style={{ margin: 0, fontSize: 18 }}>{route.name}</h2>
            <span className="score-badge" style={{ background: activeMeta.bg, color: activeMeta.color }}>
              {activeMeta.label} {activeScore != null ? `• ${activeScore}/100` : ''}
            </span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
            {activityLabel(activityView)}
            {route.distanceKm ? ` • ${route.distanceKm} km` : ''}
            {route.durationMin ? ` • ~${route.durationMin} min` : ''}
            {bestOverall ? (
              <>
                {' '}• Best time: <strong style={{ color: '#be185d' }}>{formatClock12(bestOverall.time)}</strong>
              </>
            ) : null}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm btn-primary" onClick={refreshNow}>
            <RefreshCw size={13} /> Refresh
          </button>
          <button type="button" className="btn btn-sm" onClick={sendTestEmail}>
            <Mail size={13} /> Email Alert
          </button>
          <button type="button" className="btn btn-sm btn-danger" onClick={removeRoute}>
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {statusMsg && <div style={{ fontSize: 12.5, color: '#047857', fontWeight: 700 }}>{statusMsg}</div>}
      {error && <div style={{ fontSize: 12.5, color: '#dc2626', fontWeight: 700 }}>{error}</div>}

      {/* Simple Workspace Tabs */}
      <div className="workspace-tabs">
        <button
          type="button"
          className={`tab-btn ${section === 'overview' ? 'active' : ''}`}
          onClick={() => setSection('overview')}
        >
          <LayoutDashboard size={14} /> Overview
        </button>
        <button
          type="button"
          className={`tab-btn ${section === 'schedule' ? 'active' : ''}`}
          onClick={() => setSection('schedule')}
        >
          <CalendarClock size={14} /> 15-Min Schedule
        </button>
        <button
          type="button"
          className={`tab-btn ${section === 'details' ? 'active' : ''}`}
          onClick={() => setSection('details')}
        >
          <Sliders size={14} /> Details & Modes
        </button>
      </div>

      {/* TAB 1: SIMPLE OVERVIEW */}
      {section === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {latest?.advice && (
            <div style={{ padding: '12px 14px', borderRadius: 10, background: '#fff5fa', border: '2px solid #18181b', fontSize: 13.5, fontWeight: 600 }}>
              {latest.advice}
            </div>
          )}

          {/* 3 Friendly Summary Tiles */}
          {latest && (
            <div className="metrics-grid">
              <div className="metric-tile">
                <div className="metric-label">Air Quality Now</div>
                <div className="metric-value" style={{ color: activeMeta.color, fontSize: 18 }}>
                  {activeMeta.label}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  AQI {latest.aqi != null ? Math.round(latest.aqi) : '—'} • Score {activeScore ?? '—'}/100
                </div>
              </div>
              <div className="metric-tile">
                <div className="metric-label">Road Traffic</div>
                <div className="metric-value" style={{ fontSize: 18 }}>
                  {trafficLabel(latest.traffic)}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  {(latest.traffic || 1) <= 1.15 ? 'Smooth flow along route' : 'Expect slower speeds'}
                </div>
              </div>
              <div className="metric-tile">
                <div className="metric-label">Weather</div>
                <div className="metric-value" style={{ fontSize: 18 }}>
                  {latest.temp != null ? `${Math.round(latest.temp)}°C` : 'Mild'} • {latest.wind ?? 0} m/s wind
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  {latest.rain > 0.5 ? `Rain ${latest.rain} mm` : 'Dry conditions'}
                </div>
              </div>
            </div>
          )}

          {/* Best Times Today */}
          <div>
            <div style={{ fontWeight: 600, marginBottom: 8, fontSize: 13.5 }}>Best Times to Go</div>
            <div className="metrics-grid">
              {[
                { title: 'Morning (5–9 AM)', icon: <Sunrise size={13} />, slot: windows.morningWalk },
                { title: 'Afternoon', icon: <Sun size={13} />, slot: windows.midday },
                { title: 'Evening', icon: <Sunset size={13} />, slot: windows.evening },
              ].map((w) => {
                const m = scoreMeta(w.slot?.score);
                return (
                  <div key={w.title} className="metric-tile">
                    <div className="metric-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      {w.icon} {w.title}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
                      <span style={{ fontSize: 17, fontWeight: 700 }}>{formatClock12(w.slot?.time)}</span>
                      {w.slot?.score != null && (
                        <span className="score-badge" style={{ background: m.bg, color: m.color }}>
                          {m.short}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 5-Day Outlook */}
          {summaryDays.length > 0 && (
            <div>
              <div style={{ fontWeight: 600, marginBottom: 8, fontSize: 13.5 }}>
                Upcoming Days (click any day for 15-min times)
              </div>
              <div className="forecast-strip">
                {summaryDays.map((d) => {
                  const m = scoreMeta(d.bestScore ?? d.avgScore);
                  return (
                    <button
                      key={d.date}
                      type="button"
                      className="day-card"
                      onClick={() => {
                        setViewMode('forecast');
                        setForecastDay(d.daysAhead);
                        setSection('schedule');
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: 13 }}>{d.dayName}</strong>
                        <span className="score-badge" style={{ background: m.bg, color: m.color }}>
                          {m.short}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 5 }}>
                        Best: <strong style={{ color: 'var(--text)' }}>{formatClock12(d.bestTime)}</strong>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: 15-MIN SCHEDULE & GRAPH */}
      {section === 'schedule' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div className="pill-group">
              <button
                type="button"
                className={`pill ${viewMode === 'slots' ? 'active' : ''}`}
                onClick={() => setViewMode('slots')}
              >
                Last 7 Days Avg
              </button>
              {summaryDays.map((d) => (
                <button
                  key={d.date}
                  type="button"
                  className={`pill ${viewMode === 'forecast' && forecastDay === d.daysAhead ? 'active' : ''}`}
                  onClick={() => { setViewMode('forecast'); setForecastDay(d.daysAhead); }}
                >
                  {d.dayName}
                </button>
              ))}
            </div>
            {loading && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Updating…</span>}
          </div>

          {tableData && tableData.table?.some((r) => r.score !== null) ? (
            <div style={{ width: '100%', height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={tableData.table} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ff2e8b" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#ff2e8b" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                  <XAxis dataKey="time" interval={11} stroke="#52525b" fontSize={11} tickFormatter={formatClock12} />
                  <YAxis domain={[0, 100]} stroke="#52525b" fontSize={11} />
                  <ReferenceLine y={25} stroke="#10b981" strokeDasharray="4 4" />
                  <Tooltip
                    contentStyle={{
                      background: '#ffffff',
                      border: '2px solid #18181b',
                      borderRadius: 10,
                      boxShadow: '3px 3px 0 #18181b',
                      fontSize: 12,
                      color: '#18181b',
                    }}
                    labelFormatter={formatClock12}
                    formatter={(val) => [`${val}/100 (${scoreMeta(val).label})`, 'Pollution Score']}
                  />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke="#ff2e8b"
                    strokeWidth={2.5}
                    fill="url(#scoreGrad)"
                    connectNulls
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
              No interval data yet. Click <strong>Refresh</strong> to load scores.
            </div>
          )}

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
              <strong style={{ fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Clock size={14} color="#ff2e8b" /> 15-Minute Time Windows
              </strong>
              <div className="pill-group">
                {[
                  { id: 'top10', label: 'Best 10 Times' },
                  { id: 'morning', label: 'Morning' },
                  { id: 'midday', label: 'Afternoon' },
                  { id: 'evening', label: 'Evening' },
                  { id: 'all', label: 'All Day' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`pill ${slotFilter === f.id ? 'active' : ''}`}
                    onClick={() => setSlotFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="slot-table-wrap">
              <table className="slot-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Rating</th>
                    <th>Score</th>
                    <th>AQI</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSlots.map((r) => {
                    const m = scoreMeta(r.score);
                    const isBest = tableData?.best?.slot === r.slot;
                    return (
                      <tr key={r.slot}>
                        <td>
                          <strong>{formatClock12(r.time)}</strong>
                          {isBest && (
                            <span style={{ marginLeft: 6, fontSize: 10.5, color: '#ff2e8b', fontWeight: 800 }}>
                              ★ BEST
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="score-badge" style={{ background: m.bg, color: m.color }}>
                            {m.label}
                          </span>
                        </td>
                        <td><strong style={{ color: m.color }}>{r.score}</strong>/100</td>
                        <td>{r.aqi ?? '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DETAILS & ACTIVITY MODES */}
      {section === 'details' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 8 }}>
              Compare or switch activity mode for this route:
            </div>
            <div className="metrics-grid">
              {ACTIVITIES.map((a) => {
                const s = latest?.activityScores?.[a.key];
                const m = scoreMeta(s);
                const isSel = activityView === a.key;
                return (
                  <button
                    key={a.key}
                    type="button"
                    className={`day-card ${isSel ? 'active' : ''}`}
                    onClick={() => changeRouteActivity(a.key)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>{a.label}</strong>
                      {s != null && (
                        <span className="score-badge" style={{ background: m.bg, color: m.color }}>
                          {s}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>{a.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {latest && (
            <div className="metrics-grid">
              <div className="metric-tile">
                <div className="metric-label">US AQI</div>
                <div className="metric-value">{latest.aqi != null ? Math.round(latest.aqi) : '—'}</div>
              </div>
              <div className="metric-tile">
                <div className="metric-label">PM2.5</div>
                <div className="metric-value">{latest.pm25 != null ? `${latest.pm25} µg/m³` : '—'}</div>
              </div>
              <div className="metric-tile">
                <div className="metric-label">PM10</div>
                <div className="metric-value">{latest.pm10 != null ? `${latest.pm10} µg/m³` : '—'}</div>
              </div>
              <div className="metric-tile">
                <div className="metric-label">NO₂ (Exhaust)</div>
                <div className="metric-value">{latest.no2 != null ? `${latest.no2} µg/m³` : '—'}</div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
