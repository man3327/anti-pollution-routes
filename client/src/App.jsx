import { useEffect, useState } from 'react';
import api from './api';
import RouteForm from './components/RouteForm';
import RouteChart from './components/RouteChart';

export default function App() {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [routes, setRoutes] = useState([]);
  const [error, setError] = useState('');

  const login = async () => {
    try {
      setError('');
      setUser((await api.post('/users', { email })).data);
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
  };

  const load = async () => {
    const res = await api.get(`/routes?userId=${user._id}`);
    setRoutes(res.data);
  };

  useEffect(() => { if (user) load(); }, [user]);

  if (!user) {
    return (
      <div style={{ maxWidth: 420, margin: '40px auto' }}>
        <h2>Anti-Pollution Routes</h2>
        <input placeholder="Your email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button onClick={login}>Continue</button>
        {error && <p style={{ color: '#f87171' }}>{error}</p>}
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 900, margin: '20px auto', padding: 12 }}>
      <h2>Anti-Pollution Routes</h2>
      <p style={{ opacity: 0.7 }}>Signed in as {user.email}</p>
      <RouteForm userId={user._id} onAdded={load} />
      {routes.map((r) => (
        <RouteChart key={r._id} route={r} onDeleted={load} />
      ))}
    </div>
  );
}