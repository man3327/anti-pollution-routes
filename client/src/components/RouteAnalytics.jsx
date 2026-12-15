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
  Award,
} from 'lucide-react';
import api from '../api';
import { ACTIVITIES, activityLabel, scoreMeta } from '../constants';

export default function RouteAnalytics({ route, onRouteUpdated, onDeleted }) {
  const [viewMode, setViewMode] = useState('slots'); // 'slots' | 'forecast'
  const [forecastDay, setForecastDay] = useState(1);
  const [slotFilter, setSlotFilter] = useState('all'); // 'all' | 'morning' | 'midday' | 'evening' | 'top10'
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
    setStatusMsg('Scoring live AQI, weather & traffic…');
    try {
      const { data } = await api.post(`/routes/${route._id}/refresh`);
      setLatest(data);
      setStatusMsg('Updated live score.');
      await loadAnalytics();
      onRouteUpdated();
    } catch (e) {
      setStatusMsg('Score failed: ' + (e.response?.data?.error || e.message));
    }
  };

  const changeRouteActivity = async (newActivity) => {
    setActivityView(newActivity);
    try {
      await api.patch(`/routes/${route._id}`, { activity: newActivity });
      onRouteUpdated();
    } catch {
      // keep local view even if patch fails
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
    if (!window.confirm(`Delete "${route.name}" and its score history?`)) return;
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header Card */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>{route.name}</h2>
              <span className="score-badge" style={{ background: activeMeta.bg, color: activeMeta.color }}>
                {activeScore ?? '—'} • {activeMeta.label}
              </span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
              Mode: <strong>{activityLabel(activityView)}</strong>
              {route.distanceKm ? ` • ${route.distanceKm} km` : ''}
              {route.durationMin ? ` • ~${route.durationMin} min` : ''}
              {route.isLoop ? ' • Loop Route' : ''}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={refreshNow}>
              <RefreshCw size={13} /> Score Now
            </button>
            <button type="button" className="btn btn-sm" onClick={sendTestEmail}>
              <Mail size={13} /> Test Email Alert
            </button>
            <button type="button" className="btn btn-sm btn-danger" onClick={removeRoute}>
              <Trash2 size={13} /> Delete
            </button>
          </div>
        </div>

        {/* Switch Activity Mode */}
        <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Optimize score for:</span>
          <div className="pill-group">
            {ACTIVITIES.map((a) => (
              <button
                key={a.key}
                type="button"
                className={`pill ${activityView === a.key ? 'active' : ''}`}
                onClick={() => changeRouteActivity(a.key)}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>

        {statusMsg && (
          <div style={{ marginTop: 10, fontSize: 12.5, color: '#6ee7b7' }}>{statusMsg}</div>
        )}
        {error && (
          <div style={{ marginTop: 10, fontSize: 12.5, color: '#fca5a5' }}>{error}</div>
        )}

        {/* Live Telemetry Metrics */}
        {latest && (
          <div style={{ marginTop: 14 }}>
            <div className="metrics-grid">
              <div className="metric-tile">
                <div className="metric-label">Pollution Score</div>
                <div className="metric-value" style={{ color: activeMeta.color }}>
                  {activeScore ?? '—'}
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 400 }}>/100</span>
                </div>
              </div>
              <div className="metric-tile">
                <div className="metric-label">US AQI</div>
                <div className="metric-value">{latest.aqi != null ? Math.round(latest.aqi) : '—'}</div>
              </div>
              <div className="metric-tile">
                <div className="metric-label">PM2.5 / NO₂</div>
                <div className="metric-value" style={{ fontSize: 16 }}>
                  {latest.pm25 != null ? `${latest.pm25}` : '—'} / {latest.no2 != null ? `${latest.no2}` : '—'}
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}> µg/m³</span>
                </div>
              </div>
              <div className="metric-tile">
                <div className="metric-label">Traffic / Wind</div>
                <div className="metric-value" style={{ fontSize: 16 }}>
                  x{(latest.traffic || 1).toFixed(2)} • {latest.wind ?? 0} m/s
                </div>
              </div>
            </div>
            {latest.advice && (
              <div style={{ marginTop: 10, fontSize: 12.5, color: '#cbd5e1', background: 'var(--bg-elevated)', padding: '8px 11px', borderRadius: 8, border: '1px solid var(--border)' }}>
                {latest.advice}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Best Time Windows Summary */}
      <div className="card">
        <div style={{ fontWeight: 600, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Award size={15} color="#10b981" /> Best Clean-Air Windows ({viewMode === 'slots' ? 'Last 7 Days Avg' : `Forecast`})
        </div>
        <div className="metrics-grid">
          {[
            { title: 'Cleanest Overall', icon: <Clock size={13} />, slot: windows.overall },
            { title: 'Morning Walk (05–09)', icon: <Sunrise size={13} />, slot: windows.morningWalk },
            { title: 'Midday (10–16)', icon: <Sun size={13} />, slot: windows.midday },
            { title: 'Evening (17–21)', icon: <Sunset size={13} />, slot: windows.evening },
          ].map((w) => {
            const m = scoreMeta(w.slot?.score);
            return (
              <div key={w.title} className="metric-tile">
                <div className="metric-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  {w.icon} {w.title}
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4 }}>
                  <span style={{ fontSize: 18, fontWeight: 700 }}>{w.slot?.time || '—'}</span>
                  {w.slot?.score != null && (
                    <span className="score-badge" style={{ background: m.bg, color: m.color }}>
                      {w.slot.score}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Upcoming 5-Day Forecast Strip */}
      {summaryDays.length > 0 && (
        <div className="card">
          <div style={{ fontWeight: 600, marginBottom: 10 }}>Upcoming Days Pollution Forecast</div>
          <div className="forecast-strip">
            {summaryDays.map((d) => {
              const m = scoreMeta(d.bestScore ?? d.avgScore);
              const isSel = viewMode === 'forecast' && forecastDay === d.daysAhead;
              return (
                <button
                  key={d.date}
                  type="button"
                  className={`day-card ${isSel ? 'active' : ''}`}
                  onClick={() => {
                    setViewMode('forecast');
                    setForecastDay(d.daysAhead);
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13 }}>{d.dayName}</strong>
                    <span className="score-badge" style={{ background: m.bg, color: m.color }}>
                      {d.bestScore ?? d.avgScore ?? '—'}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 5 }}>
                    Best: <strong>{d.bestTime || '—'}</strong> • Avg AQI {d.avgAqi ?? '—'}
                  </div>
                  {d.morningBestTime && (
                    <div style={{ fontSize: 11, color: '#6ee7b7', marginTop: 2 }}>
                      Walk/Run: {d.morningBestTime} ({d.morningBestScore})
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Chart + 15-Minute Interval List */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div className="pill-group">
            <button
              type="button"
              className={`pill ${viewMode === 'slots' ? 'active' : ''}`}
              onClick={() => setViewMode('slots')}
            >
              Last 7 Days (15-min Avg)
            </button>
            <button
              type="button"
              className={`pill ${viewMode === 'forecast' ? 'active' : ''}`}
              onClick={() => setViewMode('forecast')}
            >
              Upcoming Forecast ({summaryDays.find((d) => d.daysAhead === forecastDay)?.dayName || `+${forecastDay}d`})
            </button>
          </div>
          {loading && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Loading…</span>}
        </div>

        {tableData && tableData.table?.some((r) => r.score !== null) ? (
          <div style={{ width: '100%', height: 250 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={tableData.table} margin={{ top: 8, right: 10, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="time" interval={7} stroke="#64748b" fontSize={11} />
                <YAxis domain={[0, 100]} stroke="#64748b" fontSize={11} />
                <ReferenceLine y={25} stroke="#10b981" strokeDasharray="3 3" />
                <ReferenceLine y={60} stroke="#f59e0b" strokeDasharray="3 3" />
                <Tooltip
                  contentStyle={{
                    background: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  formatter={(val, _name, item) => [
                    `${val}/100 (AQI ${item?.payload?.aqi ?? '—'})`,
                    'Pollution Score',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="score"
                  stroke="#10b981"
                  strokeWidth={2}
                  fill="url(#scoreGrad)"
                  connectNulls
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            No interval data yet. Click <strong>Score Now</strong> to capture live data.
          </div>
        )}

        {/* 15-Minute Interval Pollution Score List */}
        <div style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <strong style={{ fontSize: 13.5 }}>15-Minute Interval Pollution Scores</strong>
            <div className="pill-group">
              {[
                { id: 'all', label: 'All (96)' },
                { id: 'top10', label: 'Top 10 Cleanest' },
                { id: 'morning', label: 'Morning (05–09)' },
                { id: 'midday', label: 'Midday (10–16)' },
                { id: 'evening', label: 'Evening (17–21)' },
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
                  <th>Time (15-min)</th>
                  <th>Score</th>
                  <th>Status</th>
                  <th>AQI</th>
                  <th>Wind</th>
                  <th>Samples</th>
                </tr>
              </thead>
              <tbody>
                {filteredSlots.map((r) => {
                  const m = scoreMeta(r.score);
                  const isBest = tableData?.best?.slot === r.slot;
                  return (
                    <tr key={r.slot}>
                      <td>
                        <strong>{r.time}</strong>
                        {isBest && (
                          <span style={{ marginLeft: 6, fontSize: 10.5, color: '#10b981', fontWeight: 700 }}>
                            ★ CLEANEST
                          </span>
                        )}
                      </td>
                      <td>
                        <strong style={{ color: m.color }}>{r.score}</strong>
                      </td>
                      <td>
                        <span className="score-badge" style={{ background: m.bg, color: m.color }}>
                          {m.label}
                        </span>
                      </td>
                      <td>{r.aqi ?? '—'}</td>
                      <td>{r.wind != null ? `${r.wind} m/s` : '—'}</td>
                      <td style={{ color: 'var(--text-muted)' }}>{r.samples || 'Forecast'}</td>
                    </tr>
                  );
                })}
                {filteredSlots.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 18 }}>
                      No interval scores in this window yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
