import { useEffect, useState } from 'react';
import { Crosshair, MapPin, Search } from 'lucide-react';
import api from '../api';

export default function PlaceInput({
  label,
  value,
  onChange,
  onPickOnMap,
  isPicking,
  placeholder = 'Search place or address…',
}) {
  const [query, setQuery] = useState(value?.label || '');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (value?.label && value.label !== query) {
      setQuery(value.label);
    }
  }, [value?.label]);

  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 3) {
      setResults([]);
      return;
    }
    const id = setTimeout(async () => {
      try {
        const { data } = await api.get('/geocode', { params: { q } });
        setResults(data || []);
      } catch {
        setResults([]);
      }
    }, 350);
    return () => clearTimeout(id);
  }, [query, open]);

  const useGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt = {
          lat: +pos.coords.latitude.toFixed(5),
          lng: +pos.coords.longitude.toFixed(5),
          label: 'My Current Location',
        };
        setQuery(pt.label);
        setOpen(false);
        onChange(pt);
      },
      () => {},
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div style={{ position: 'relative' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>{label}</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="btn btn-sm" onClick={useGps} title="Use my GPS location">
            <Crosshair size={12} /> GPS
          </button>
          <button
            type="button"
            className={`btn btn-sm ${isPicking ? 'btn-primary' : ''}`}
            onClick={onPickOnMap}
            title="Click directly on the map"
          >
            <MapPin size={12} /> {isPicking ? 'Click Map…' : 'Pick'}
          </button>
        </div>
      </div>

      <div style={{ position: 'relative' }}>
        <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-dim)' }} />
        <input
          className="input"
          style={{ paddingLeft: 30 }}
          placeholder={placeholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
      </div>

      {value && (
        <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 3 }}>
          {value.lat.toFixed(4)}, {value.lng.toFixed(4)}
        </div>
      )}

      {open && results.length > 0 && (
        <div className="search-dropdown">
          {results.map((r, i) => (
            <div
              key={i}
              className="search-option"
              onClick={() => {
                const shortLabel = r.label.split(',').slice(0, 2).join(',');
                setQuery(shortLabel);
                setOpen(false);
                onChange({ lat: r.lat, lng: r.lng, label: shortLabel });
              }}
            >
              {r.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
