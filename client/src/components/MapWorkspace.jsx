import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Navigation, Play, Pause, RotateCcw, Radio, Compass } from 'lucide-react';
import api from '../api';
import { getRoutePath, haversineKm, pointAtProgress, scoreMeta, activityLabel } from '../constants';

const BASEMAPS = {
  esri: {
    label: 'Street (EN)',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri & OpenStreetMap contributors',
  },
  satellite: {
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri',
  },
  osm: {
    label: 'OSM Local',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
  },
};

export default function MapWorkspace({
  activeRoute,
  candidates,
  selectedCandidateId,
  onSelectCandidate,
  pickTarget,
  onMapPicked,
  plannerOrigin,
  plannerDest,
  plannerCenter,
}) {
  const mapElRef = useRef(null);
  const mapRef = useRef(null);
  const tileLayerRef = useRef(null);
  const layerGroupRef = useRef(null);
  const travelerMarkerRef = useRef(null);
  const watchIdRef = useRef(null);
  const lastTelemetryPtRef = useRef(null);

  const [basemap, setBasemap] = useState('esri');

  const [travelMode, setTravelMode] = useState('idle'); // 'idle' | 'gps' | 'sim'
  const [simPlaying, setSimPlaying] = useState(false);
  const [simProgress, setSimProgress] = useState(0); // 0..1
  const [simSpeed, setSimSpeed] = useState(5);
  const [autoFollow, setAutoFollow] = useState(true);
  const [livePos, setLivePos] = useState(null);
  const [telemetry, setTelemetry] = useState(null);
  const [gpsError, setGpsError] = useState('');

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const map = L.map(mapElRef.current, {
      center: [28.6139, 77.209],
      zoom: 13,
      zoomControl: true,
    });
    const bm = BASEMAPS.esri;
    tileLayerRef.current = L.tileLayer(bm.url, {
      attribution: bm.attribution,
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  // Switch basemap tiles cleanly without re-creating map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      tileLayerRef.current.remove();
    }
    const bm = BASEMAPS[basemap] || BASEMAPS.osm;
    tileLayerRef.current = L.tileLayer(bm.url, {
      attribution: bm.attribution,
      maxZoom: 19,
    }).addTo(map);
  }, [basemap]);

  // Handle map clicks when user is picking Origin / Destination / Loop Center
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handler = (e) => {
      if (!pickTarget) return;
      onMapPicked({
        lat: +e.latlng.lat.toFixed(5),
        lng: +e.latlng.lng.toFixed(5),
        label: `Pinned (${e.latlng.lat.toFixed(4)}, ${e.latlng.lng.toFixed(4)})`,
      });
    };

    const el = mapElRef.current;
    map.on('click', handler);
    if (el) el.style.cursor = pickTarget ? 'crosshair' : '';
    return () => {
      map.off('click', handler);
      if (el) el.style.cursor = '';
    };
  }, [pickTarget, onMapPicked]);

  // Render active route, planner pins, and candidate routes
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;
    group.clearLayers();

    const boundsPts = [];

    // Draw planner pins if picking/planning
    const addPin = (pt, color, title) => {
      if (!pt) return;
      const m = L.circleMarker([pt.lat, pt.lng], {
        radius: 8,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 1,
      }).bindTooltip(title);
      m.addTo(group);
      boundsPts.push([pt.lat, pt.lng]);
    };

    if (candidates && candidates.length > 0) {
      // Draw non-selected first, selected on top
      const ordered = [...candidates].sort((a, b) =>
        a.id === selectedCandidateId ? 1 : b.id === selectedCandidateId ? -1 : 0
      );
      ordered.forEach((c) => {
        const isSel = c.id === selectedCandidateId;
        const meta = scoreMeta(c.score);
        const path = getRoutePath(c);
        if (path.length >= 2) {
          const line = L.polyline(path, {
            color: meta.color,
            weight: isSel ? 7 : 4,
            opacity: isSel ? 0.95 : 0.45,
            dashArray: isSel ? null : '6 6',
          });
          line.on('click', () => onSelectCandidate(c));
          line.bindTooltip(`${c.label}: Score ${c.score} (${meta.label})`);
          line.addTo(group);
          path.forEach((p) => boundsPts.push(p));
        }
      });
      addPin(plannerOrigin, '#10b981', 'Start');
      if (!candidates[0]?.isLoop) addPin(plannerDest, '#f43f5e', 'Destination');
      if (candidates[0]?.isLoop) addPin(plannerCenter, '#38bdf8', 'Loop Start/Finish');
    } else if (activeRoute) {
      const path = getRoutePath(activeRoute);
      const score = activeRoute.latest?.score;
      const meta = scoreMeta(score);
      if (path.length >= 2) {
        L.polyline(path, {
          color: meta.color,
          weight: 6,
          opacity: 0.9,
        })
          .bindTooltip(`${activeRoute.name} — Score ${score ?? 'N/A'}`)
          .addTo(group);
        path.forEach((p) => boundsPts.push(p));
      }
      addPin(activeRoute.origin, '#10b981', activeRoute.origin?.label || 'Origin');
      if (!activeRoute.isLoop) {
        addPin(activeRoute.destination, '#f43f5e', activeRoute.destination?.label || 'Destination');
      }
      addPin(plannerOrigin, '#22c55e', 'New Origin');
      addPin(plannerDest, '#fb7185', 'New Destination');
      addPin(plannerCenter, '#38bdf8', 'Loop Center');
    } else {
      addPin(plannerOrigin, '#10b981', 'Origin');
      addPin(plannerDest, '#f43f5e', 'Destination');
      addPin(plannerCenter, '#38bdf8', 'Loop Center');
    }

    if (boundsPts.length >= 2 && travelMode === 'idle') {
      map.fitBounds(boundsPts, { padding: [45, 45], maxZoom: 15 });
    } else if (boundsPts.length === 1 && travelMode === 'idle') {
      map.setView(boundsPts[0], 14);
    }
  }, [activeRoute, candidates, selectedCandidateId, plannerOrigin, plannerDest, plannerCenter, travelMode, onSelectCandidate]);

  // Fetch live local pollution telemetry when position changes meaningfully
  const fetchTelemetry = useCallback(async (pt, force = false) => {
    const prev = lastTelemetryPtRef.current;
    if (!force && prev && haversineKm(prev, pt) < 0.08) return;
    lastTelemetryPtRef.current = pt;
    try {
      const activity = activeRoute?.activity || 'commute';
      const { data } = await api.get('/telemetry', {
        params: { lat: pt.lat, lng: pt.lng, activity },
      });
      setTelemetry(data);
    } catch {
      // ignore transient telemetry network errors
    }
  }, [activeRoute?.activity]);

  // Update traveler marker on map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!livePos) {
      if (travelerMarkerRef.current) {
        travelerMarkerRef.current.remove();
        travelerMarkerRef.current = null;
      }
      return;
    }

    if (!travelerMarkerRef.current) {
      const icon = L.divIcon({
        className: 'traveler-marker-wrap',
        html: '<div class="pulsing-dot"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });
      travelerMarkerRef.current = L.marker([livePos.lat, livePos.lng], { icon, zIndexOffset: 1000 }).addTo(map);
    } else {
      travelerMarkerRef.current.setLatLng([livePos.lat, livePos.lng]);
    }

    if (autoFollow) {
      map.panTo([livePos.lat, livePos.lng], { animate: true, duration: 0.4 });
    }
  }, [livePos, autoFollow]);

  // Real GPS watchPosition loop
  useEffect(() => {
    if (travelMode !== 'gps') {
      if (watchIdRef.current != null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported in this browser.');
      return;
    }
    setGpsError('');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setLivePos(pt);
        fetchTelemetry(pt);
      },
      (err) => setGpsError(err.message || 'Location permission denied'),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    return () => {
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [travelMode, activeRoute?._id, fetchTelemetry]);

  // Simulated route travel loop
  useEffect(() => {
    if (travelMode !== 'sim' || !activeRoute) return;
    const path = getRoutePath(activeRoute);
    const pt = pointAtProgress(path, simProgress);
    if (pt) {
      setLivePos(pt);
      fetchTelemetry(pt);
    }
  }, [travelMode, simProgress, activeRoute, fetchTelemetry]);

  useEffect(() => {
    if (travelMode !== 'sim' || !simPlaying) return;
    const id = setInterval(() => {
      setSimProgress((p) => {
        const next = p + 0.006 * (simSpeed / 5);
        if (next >= 1) {
          setSimPlaying(false);
          return 1;
        }
        return next;
      });
    }, 300);
    return () => clearInterval(id);
  }, [travelMode, simPlaying, simSpeed]);

  const stopTravel = () => {
    setTravelMode('idle');
    setSimPlaying(false);
    setLivePos(null);
    setTelemetry(null);
    lastTelemetryPtRef.current = null;
    setGpsError('');
  };

  const startGpsTravel = () => {
    setSimPlaying(false);
    lastTelemetryPtRef.current = null;
    setTravelMode('gps');
  };

  const startSimTravel = () => {
    if (!activeRoute) return;
    lastTelemetryPtRef.current = null;
    setSimProgress(0);
    setTravelMode('sim');
    setSimPlaying(true);
  };

  const remainingKm = (() => {
    if (!livePos || !activeRoute) return null;
    if (travelMode === 'sim') {
      const total = activeRoute.distanceKm || haversineKm(activeRoute.origin, activeRoute.destination);
      return +(total * (1 - simProgress)).toFixed(2);
    }
    return +haversineKm(livePos, activeRoute.destination).toFixed(2);
  })();

  return (
    <div className="map-container-wrap">
      <div ref={mapElRef} className="leaflet-map" />

      {/* Top Map Controls */}
      <div className="map-hud-top">
        <div className="map-hud-card" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {travelMode === 'idle' ? (
            <>
              <button type="button" className="btn btn-sm btn-primary" onClick={startGpsTravel}>
                <Navigation size={13} /> Live GPS Travel
              </button>
              {activeRoute && (
                <button type="button" className="btn btn-sm" onClick={startSimTravel}>
                  <Play size={13} /> Simulate Route
                </button>
              )}
            </>
          ) : (
            <>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#ff2e8b' }}>
                <Radio size={14} /> {travelMode === 'gps' ? 'Live GPS' : 'Simulating'}
              </span>
              {travelMode === 'sim' && (
                <>
                  <button type="button" className="btn btn-sm" onClick={() => setSimPlaying((s) => !s)}>
                    {simPlaying ? <Pause size={12} /> : <Play size={12} />}
                    {simPlaying ? 'Pause' : 'Resume'}
                  </button>
                  <select
                    className="input"
                    style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                    value={simSpeed}
                    onChange={(e) => setSimSpeed(Number(e.target.value))}
                  >
                    <option value={1}>1x</option>
                    <option value={5}>5x</option>
                    <option value={15}>15x</option>
                  </select>
                </>
              )}
              <button
                type="button"
                className={`btn btn-sm ${autoFollow ? 'btn-primary' : ''}`}
                onClick={() => setAutoFollow((f) => !f)}
                title="Auto-center map as you move"
              >
                <Compass size={12} /> Follow
              </button>
              <button type="button" className="btn btn-sm btn-danger" onClick={stopTravel}>
                <RotateCcw size={12} /> Stop
              </button>
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {pickTarget && (
            <div className="map-hud-card" style={{ borderColor: '#ff2e8b', color: '#be185d', fontSize: 12.5, fontWeight: 700 }}>
              Click anywhere on the map to set {pickTarget}
            </div>
          )}
          <div className="map-hud-card" style={{ padding: '4px 6px', display: 'flex', gap: 4 }}>
            {Object.entries(BASEMAPS).map(([key, bm]) => (
              <button
                key={key}
                type="button"
                className={`btn btn-sm ${basemap === key ? 'btn-primary' : ''}`}
                onClick={() => setBasemap(key)}
              >
                {bm.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Live Travel Telemetry HUD */}
      {(travelMode !== 'idle' || gpsError) && (
        <div className="map-hud-bottom">
          <div className="map-hud-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {gpsError && <div style={{ color: '#dc2626', fontSize: 12, fontWeight: 600 }}>{gpsError}</div>}
            {travelMode === 'sim' && (
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={simProgress}
                onChange={(e) => setSimProgress(Number(e.target.value))}
                style={{ width: '100%', accentColor: '#ff2e8b' }}
              />
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                  Live Local Air ({activityLabel(activeRoute?.activity)})
                </div>
                {telemetry ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 2, flexWrap: 'wrap' }}>
                    <span
                      className="score-badge"
                      style={{ background: scoreMeta(telemetry.score).bg, color: scoreMeta(telemetry.score).color }}
                    >
                      Score {telemetry.score} • {telemetry.category.label}
                    </span>
                    <span style={{ fontSize: 12.5, fontWeight: 600 }}>AQI {Math.round(telemetry.aqi)}</span>
                    {telemetry.pm25 != null && <span style={{ fontSize: 12.5 }}>PM2.5 {telemetry.pm25} µg/m³</span>}
                    <span style={{ fontSize: 12.5 }}>Wind {telemetry.wind} m/s</span>
                  </div>
                ) : (
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Waiting for location telemetry…</div>
                )}
              </div>

              {remainingKm != null && (
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>REMAINING</div>
                  <div style={{ fontSize: 16, fontWeight: 800 }}>{remainingKm} km</div>
                </div>
              )}
            </div>
            {telemetry?.advice && (
              <div style={{ fontSize: 12, color: '#be185d', fontWeight: 600 }}>{telemetry.advice}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
