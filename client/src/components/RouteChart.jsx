import { useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import api from '../api';

export default function RouteChart({ route }) {
  const [mode, setMode] = useState('slots');          // slots | forecast
  const [data, setData] = useState(null);

  useEffect(() => {
    const url = mode === 'slots' ? `/routes/${route._id}/slots` : `/routes/${route._id}/forecast?days=1`;
    api.get(url).then((r) => setData(r.data));
  }, [route._id, mode]);

  if (!data) return <p>Loading…</p>;
  return (
    <div>
      <h3>{route.name}</h3>
      <button onClick={() => setMode('slots')}>Last week</button>
      <button onClick={() => setMode('forecast')}>Tomorrow</button>
      {data.best && <p>Cleanest time: {data.best.time} (score {data.best.score})</p>}
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={data.table}>
          <XAxis dataKey="time" interval={7} />
          <YAxis domain={[0, 100]} />
          <Tooltip />
          <Line dataKey="score" dot={false} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}