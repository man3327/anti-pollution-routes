import { useEffect, useState, useCallback } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../api';

export default function RouteChart({ route, onDeleted }) {
  const [mode, setMode] = useState('slots');
  const [data, setData] = useState(null);
  const [latest, setLatest] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const url = mode === 'slots'
        ? `/routes/${route._id}/slots`
        : `/routes/${route._id}/forecast?days=1`;
      const [d, l] = await Promise.all([
        api.get(url),
        api.get(`/routes/${route._id}/latest`),
      ]);
      setData(d.data);
      setLatest(l.data);
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
  }, [route._id, mode]);

  useEffect(() => { load(); }, [load]);

  const refresh = async () => {
    try {
      await api.post(`/routes/${route._id}/refresh`);
      await load();
    } catch (e) {
      alert('Score failed: ' + (e.response?.data?.error || e.message));
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${route.name}"?`)) return;
    await api.delete(`/routes/${route._id}`);
    onDeleted();
  };

  const points = data ? data.table.filter((r) => r.score !== null).length : 0;

  return (
    <div style={{ margin: '24px 0', padding: 12, border: '1px solid #333', borderRadius: 8 }}>
      <h3>{route.name}</h3>
      <button onClick={() => setMode('slots')}>Last week</button>{' '}
      <button onClick={() => setMode('forecast')}>Tomorrow</button>{' '}
      <button onClick={refresh}>Score now</button>{' '}
      <button onClick={remove}>Delete</button>
      {error && <p style={{ color: '#f87171' }}>{error}</p>}
      {latest && (
        <p>
          Latest score: <b>{latest.score}</b> (AQI {Math.round(latest.aqi)}, traffic x{latest.traffic.toFixed(2)},
          wind {latest.wind} m/s)
        </p>
      )}
      {data?.best
        ? <p>Cleanest time: {data.best.time} (score {data.best.score})</p>
        : <p>No data yet. Click "Score now", then let the server run to build history.</p>}
      {data && points > 0 && (
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={data.table}>
            <XAxis dataKey="time" interval={7} stroke="#9ca3af" />
            <YAxis domain={[0, 100]} stroke="#9ca3af" />
            <Tooltip />
            <Line dataKey="score" stroke="#34d399" dot={{ r: 3 }} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}