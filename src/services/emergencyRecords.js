import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { emergencyAPI } from './api';
import { coordinatesOf, useFleet } from './fleet';

const Emergencies = createContext(null);

export function EmergencyProvider({ enabled, children }) {
  const [records, setRecords] = useState([]);
  const [error, setError] = useState('');
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    const request = ++latest.current;
    try {
      const result = await emergencyAPI.list();
      if (request === latest.current) {
        setRecords(result);
        setError('');
      }
    } catch {
      if (request === latest.current) setError('Emergency records are unavailable. The list may be out of date.');
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    refresh();
    const interval = setInterval(refresh, 5000);
    return () => {
      clearInterval(interval);
      latest.current += 1;
    };
  }, [enabled, refresh]);

  return <Emergencies.Provider value={{ records, error, refresh }}>{children}</Emergencies.Provider>;
}

export function useEmergencies() {
  return useContext(Emergencies);
}

export function useOperationalEmergencies() {
  const { records } = useEmergencies();
  const { fleet } = useFleet();
  return useMemo(() => {
    const journeys = new Map(fleet.flatMap(({ journey }) => journey ? [[journey.dispatch_id, journey]] : []));
    return records.map((record) => {
      const journey = journeys.get(record.dispatchId);
      return journey && record.assignedAmbulanceId ? { ...record, status: journey.status, journey } : record;
    });
  }, [fleet, records]);
}

export function localEmergencyReports() {
  try {
    const records = JSON.parse(localStorage.getItem('activeEmergencies'));
    if (!Array.isArray(records)) return [];
    // The previous browser cache could also contain the built-in demo incidents.
    return records.filter(({ id }) => typeof id === 'string' && !/^EMG-0(?:0[1-9]|1[0-5])$/.test(id));
  } catch {
    return [];
  }
}

const priorityColors = { critical: '#b42318', high: '#b9521b', medium: '#a66216', low: '#168054' };
const incidentSymbols = [
  [/heart|cardiac/, 'heart'], [/traffic|collision|vehicle|road accident/, 'crash'],
  [/respiratory|breath|asthma/, 'breathing'], [/fall/, 'fall'], [/stroke|seizure|neurolog/, 'neurological'],
  [/fire|burn/, 'fire'], [/diabet|glucose|hypoglyc/, 'glucose'], [/pregnan|maternity|labor|labour/, 'maternity'],
  [/allerg|anaphyla/, 'allergy'], [/assault|violence/, 'assault'], [/drown|water/, 'water'],
  [/poison|overdose/, 'poison'], [/animal|bite/, 'animal'], [/injur|trauma|fracture|bleed/, 'injury'],
];

export function incidentPin(emergency) {
  return {
    id: emergency.id, kind: 'incident', title: emergency.type, details: emergency.location?.address,
    symbol: incidentSymbols.find(([pattern]) => pattern.test(emergency.type?.toLowerCase() ?? ''))?.[1] ?? 'medical',
    color: priorityColors[emergency.priority] ?? '#b42318', coordinates: coordinatesOf(emergency.location),
  };
}
