import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ambulanceAPI } from './api';

const FleetContext = createContext(null);

export function FleetProvider({ children }) {
  const [fleet, setFleet] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const request = useRef(null);

  const refresh = useCallback(() => {
    if (!request.current) {
      request.current = ambulanceAPI.getAllAmbulances()
        .then((rows) => {
          setFleet(rows);
          setError('');
          return rows;
        })
        .catch(() => {
          setError('Fleet connection unavailable. Locations and ETAs may be out of date.');
          return null;
        })
        .finally(() => {
          request.current = null;
          setLoading(false);
        });
    }
    return request.current;
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 1000);
    return () => clearInterval(interval);
  }, [refresh]);

  return <FleetContext.Provider value={{ fleet, loading, error, refresh }}>{children}</FleetContext.Provider>;
}

export function useFleet() {
  return useContext(FleetContext);
}

export function coordinatesOf(location) {
  if (!location || !Number.isFinite(location.longitude) || !Number.isFinite(location.latitude)) return null;
  return [location.longitude, location.latitude];
}

export function formatETA(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  const remaining = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
}

export const statusLabels = {
  available: 'Available', en_route: 'En route', at_scene: 'At scene',
  maintenance: 'Maintenance', out_of_service: 'Out of service', cancelled: 'Cancelled',
  dispatched: 'Dispatched', awaiting_dispatch: 'Awaiting dispatch', new: 'New', completed: 'Completed',
};

export const fleetColors = {
  available: '#168054', en_route: '#2563eb', at_scene: '#a66216', maintenance: '#606771', out_of_service: '#b42318',
};

export function vehiclePin(ambulance) {
  const { id, status, current_location: location, journey } = ambulance;
  const details = journey && status === 'en_route' ?
    `Simulated · Pickup ETA ${formatETA(journey.seconds_remaining)}` : `${statusLabels[status] ?? status} · ${location.address}`;
  return { id, kind: 'ambulance', title: id, details, color: fleetColors[status] ?? '#606771', coordinates: coordinatesOf(location) };
}
