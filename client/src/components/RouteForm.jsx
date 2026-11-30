import { useState } from 'react';
import api from '../api';

export default function RouteForm({ userId, onAdded }) {
  const [f, setF] = useState({ name: '', oLat: '', oLng: '', dLat: '', dLng: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async () => {
    await api.post('/routes', {
      user: userId, name: f.name,
      origin: { lat: +f.oLat, lng: +f.oLng },
      destination: { lat: +f.dLat, lng: +f.dLng },
    });
    onAdded();
  };

  return (
    <div>
      <input placeholder="Route name" onChange={set('name')} />
      <input placeholder="Origin lat" onChange={set('oLat')} />
      <input placeholder="Origin lng" onChange={set('oLng')} />
      <input placeholder="Dest lat" onChange={set('dLat')} />
      <input placeholder="Dest lng" onChange={set('dLng')} />
      <button onClick={submit}>Add route</button>
    </div>
  );
}