import { useState } from 'react';
import api from '../api';

const empty = { name: '', oLat: '', oLng: '', dLat: '', dLng: '' };

export default function RouteForm({ userId, onAdded }) {
  const [f, setF] = useState(empty);
  const [msg, setMsg] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async () => {
    const raw = [f.oLat, f.oLng, f.dLat, f.dLng];
    const [oLat, oLng, dLat, dLng] = raw.map(Number);
    const bad = [oLat, oLng, dLat, dLng].some((n) => Number.isNaN(n))
      || raw.some((v) => v.trim() === '');
    if (!f.name.trim() || bad) {
      setMsg('Enter a route name and numeric coordinates, e.g. 27.1795 and 78.0211');
      return;
    }
    setMsg('Saving…');
    try {
      const { data } = await api.post('/routes', {
        user: userId,
        name: f.name.trim(),
        origin: { lat: oLat, lng: oLng },
        destination: { lat: dLat, lng: dLng },
      });
      setMsg(data.scoreError
        ? `Route added, but first score failed: ${data.scoreError}`
        : 'Route added and scored');
      setF(empty);
      onAdded();
    } catch (e) {
      setMsg('Failed: ' + (e.response?.data?.error || e.message));
    }
  };

  const field = (k, ph) => (
    <input placeholder={ph} value={f[k]} onChange={set(k)} style={{ display: 'block', margin: '6px 0', width: 280 }} />
  );

  return (
    <div style={{ margin: '16px 0' }}>
      {field('name', 'Route name (e.g. Home to Office)')}
      {field('oLat', 'Origin latitude (e.g. 27.1795)')}
      {field('oLng', 'Origin longitude (e.g. 78.0211)')}
      {field('dLat', 'Destination latitude (e.g. 27.1751)')}
      {field('dLng', 'Destination longitude (e.g. 78.0421)')}
      <button onClick={submit}>Add route</button>
      <p>{msg}</p>
    </div>
  );
}