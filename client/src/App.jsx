import { useEffect, useState } from 'react';
import api from './api';
import RouteForm from './components/RouteForm';
import RouteChart from './components/RouteChart';

export default function App() {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [routes, setRoutes] = useState([]);

  const login = async () => setUser((await api.post('/users', { email })).data);
  const load = async () => setRoutes((await api.get(`/routes?userId=${user._id}`)).data);
  useEffect(() => { if (user) load(); }, [user]);

  if (!user) return (
    <div>
      <input placeholder="Your email" onChange={(e) => setEmail(e.target.value)} />
      <button onClick={login}>Continue</button>
    </div>
  );
  return (
    <div>
      <h2>Anti-Pollution Routes</h2>
      <RouteForm userId={user._id} onAdded={load} />
      {routes.map((r) => <RouteChart key={r._id} route={r} />)}
    </div>
  );
}