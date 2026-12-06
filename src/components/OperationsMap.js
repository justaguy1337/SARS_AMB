import { useEffect, useRef, useState } from 'react';
import { tomtomKey } from '../services/tomtom';

const defaultCenter = [77.209, 28.6139];
const paths = {
  ambulance: 'M3 6h11v10H3z M14 9h4l3 4v3h-7 M7 9h4 M9 7v4 M6 16a2 2 0 1 0 4 0 M16 16a2 2 0 1 0 4 0',
  medical: 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5z',
  heart: 'M20 6a4.5 4.5 0 0 0-8 2 4.5 4.5 0 0 0-8-2c-4 5 2 10 8 14 6-4 12-9 8-14z M4 12h4l2-3 2 6 2-3h6',
  crash: 'M3 16v-3l2-2 2-5h10l2 5 2 2v3z M5 16v3h3v-3m8 0v3h3v-3 M6 11h12 M6 14h2m8 0h2',
  breathing: 'M12 3v10m0-3-3-3M12 10l3-3 M9 6C6 4 3 11 3 17c0 4 6 3 6-1zm6 0c3-2 6 5 6 11 0 4-6 3-6-1z',
  fall: 'M15 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0 M5 7l5 3 3-1 4 4 4 1 M10 10l-3 4m6-5 2 7-3 4 M4 21h17',
  injury: 'm4 14 10-10c2-2 5-1 6 1s2 4 0 6L10 21c-2 2-5 1-6-1s-2-4 0-6z m4-4 6 6 M11 7l6 6 M10 12h.01m2 2h.01',
  neurological: 'M8 19H6v-4H3l2-4a7 7 0 1 1 13 4v5h-5 M13 4l-3 6h4l-2 5',
  fire: 'M12 2c2 5 7 7 7 13a7 7 0 1 1-14 0c0-3 2-5 4-7 0 3 2 4 2 4 2-3 2-7 1-10z M12 14c2 2 3 3 3 5a3 3 0 1 1-6 0c0-2 1-3 3-5z',
  glucose: 'M12 3c3 5 6 8 6 12a6 6 0 1 1-12 0c0-4 3-7 6-12z M9 15h6m-3-3v6',
  maternity: 'M9 5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm-1 3h4l1 4c3 0 5 2 5 5v2h-6v3H9v-6H6l2-8z',
  allergy: 'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l3 3m6 6 3 3M6 18l3-3m6-6 3-3 M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  assault: 'M12 3l8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6z M12 8v5m0 3h.01',
  water: 'M3 14q2-3 4 0t4 0 4 0 4 0 3 0M3 19q2-3 4 0t4 0 4 0 4 0 3 0 M15 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0 M7 11l4-4 3 4',
  poison: 'M8 3h8m-7 0v6l-4 8c-1 2 0 4 2 4h10c2 0 3-2 2-4l-4-8V3 M7 15h10m-7 3h.01m4 0h.01',
  animal: 'M7 13c2-1 2-4 5-4s3 3 5 4c3 2 3 6 0 7-2 1-3-1-5-1s-3 2-5 1c-3-1-3-5 0-7z M3 8h.01m5-4h.01m8 0h.01m5 4h.01',
  hospital: 'M4 21h16M6 21V4h12v17M9 9h6m-3-3v6m-2 9v-6h4v6',
  pickup: 'M12 22s6-6 6-12a6 6 0 1 0-12 0c0 6 6 12 6 12z M12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
};

function makePin(symbol) {
  const element = document.createElement('div');
  element.className = 'operations-pin-anchor';
  const badge = document.createElement('span');
  badge.className = 'operations-pin';
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[symbol] ?? paths.medical);
  svg.append(path);
  badge.append(svg);
  element.append(badge);
  return element;
}

export default function OperationsMap({ label, points, routes = [], height = 440, fitKey }) {
  const container = useRef(null);
  const map = useRef(null);
  const markers = useRef(new Map());
  const lastBoundsKey = useRef('');
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(!window.tt);

  useEffect(() => {
    if (!window.tt) return;
    let instance;
    try {
      instance = window.tt.map({ key: tomtomKey, container: container.current, center: defaultCenter, zoom: 11 });
      instance.addControl(new window.tt.NavigationControl());
    } catch {
      instance?.remove();
      setFailed(true);
      return;
    }
    map.current = instance;
    const entries = markers.current;
    instance.once('load', () => setReady(true));
    const resize = new ResizeObserver(() => instance.resize());
    resize.observe(container.current);
    return () => {
      resize.disconnect();
      entries.forEach(({ marker }) => marker.remove());
      entries.clear();
      instance.remove();
      map.current = null;
      lastBoundsKey.current = '';
    };
  }, []);

  useEffect(() => {
    if (!ready || !map.current) return;
    const validPoints = points.filter(({ coordinates }) => coordinates);
    const ids = new Set(validPoints.map(({ id }) => id));
    for (const [id, entry] of markers.current) {
      if (!ids.has(id)) {
        entry.marker.remove();
        markers.current.delete(id);
      }
    }
    validPoints.forEach(({ id, coordinates, kind, symbol, title, details, color }) => {
      const pin = symbol ?? (kind === 'incident' ? 'pickup' : kind);
      let entry = markers.current.get(id);
      if (entry && entry.pin !== pin) {
        entry.marker.remove();
        entry = undefined;
      }
      if (!entry) {
        const element = makePin(pin);
        element.dataset.symbol = pin;
        const content = document.createElement('div');
        const heading = document.createElement('strong');
        const description = document.createElement('p');
        content.append(heading, description);
        const popup = new window.tt.Popup({ offset: 18 }).setDOMContent(content);
        const marker = new window.tt.Marker({ element }).setLngLat(coordinates).setPopup(popup).addTo(map.current);
        entry = { marker, element, heading, description, pin };
        markers.current.set(id, entry);
      }
      entry.marker.setLngLat(coordinates);
      entry.element.style.setProperty('--pin-color', color);
      entry.element.setAttribute('aria-label', title);
      entry.heading.textContent = title;
      entry.description.textContent = details ?? '';
    });

    const visibleRoutes = routes.filter(({ coordinates }) => coordinates.length >= 2);
    const data = { type: 'FeatureCollection', features: visibleRoutes.map(({ coordinates, color, selected }) => ({
      type: 'Feature', geometry: { type: 'LineString', coordinates },
      properties: { color, width: selected ? 6 : 3, opacity: selected ? 1 : 0.55 },
    })) };
    const source = map.current.getSource('operational-routes');
    if (source) {
      source.setData(data);
    } else {
      map.current.addSource('operational-routes', { type: 'geojson', data });
      map.current.addLayer({ id: 'operational-routes', type: 'line', source: 'operational-routes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-width': ['get', 'width'], 'line-color': ['get', 'color'], 'line-opacity': ['get', 'opacity'] } });
    }
    const boundsKey = fitKey ?? (visibleRoutes.length ? visibleRoutes.map(({ id }) => id).join('|') : [...ids].sort().join('|'));
    if (boundsKey && boundsKey !== lastBoundsKey.current) {
      lastBoundsKey.current = boundsKey;
      const bounds = new window.tt.LngLatBounds();
      validPoints.forEach(({ coordinates }) => bounds.extend(coordinates));
      visibleRoutes.forEach(({ coordinates }) => coordinates.forEach((point) => bounds.extend(point)));
      map.current.fitBounds(bounds, { padding: 45, maxZoom: 15, duration: 0 });
    }
  }, [fitKey, points, ready, routes]);

  return (
    <div className="operations-map" style={{ height }} aria-label={label} role="region">
      <div className="operations-map-canvas" ref={container} />
      {!ready && <span className="operations-map-message">{failed ? 'Map unavailable' : 'Loading map…'}</span>}
    </div>
  );
}
