import { useMemo, useSyncExternalStore } from 'react';
import { coordinatesOf, useFleet } from './fleet';

const storageKey = 'activeEmergencies';
const storageEvent = 'sars-emergencies-change';

function initialRecords() {
  const now = Date.now();
  return [
    {
      id: "EMG-001",
      type: "Heart Attack",
      description: "Patient experiencing severe chest pain",
      priority: "critical",
      status: "en_route",
      location: {
        address: "Connaught Place, New Delhi",
        latitude: 28.6289,
        longitude: 77.2065,
      },
      timeReported: new Date(now - 1000 * 60 * 15).toISOString(), // 15 min ago from first load
      victims: 1,
      assignedAmbulanceId: "AMB-001",
      timeEstimatedArrival: "5 min",
      specialRequirements: ["Cardiac Care"],
    },
    {
      id: "EMG-002",
      type: "Traffic Accident",
      description: "Multi-vehicle collision on highway",
      priority: "high",
      status: "at_scene",
      location: {
        address: "India Gate, New Delhi",
        latitude: 28.6129,
        longitude: 77.2295,
      },
      timeReported: new Date(now - 1000 * 60 * 45).toISOString(), // 45 min ago
      victims: 3,
      assignedAmbulanceId: "AMB-002",
      specialRequirements: ["Trauma Team", "Multiple Units"],
    },
    {
      id: "EMG-003",
      type: "Respiratory Distress",
      description: "Difficulty breathing, elderly patient",
      priority: "high",
      status: "awaiting_dispatch",
      location: {
        address: "Karol Bagh, New Delhi",
        latitude: 28.6517,
        longitude: 77.1909,
      },
      timeReported: new Date(now - 1000 * 60 * 8).toISOString(), // 8 min ago
      victims: 1,
      specialRequirements: ["Respiratory Support"],
    },
    {
      id: "EMG-004",
      type: "Fall Injury",
      description: "Elderly patient fell at home",
      priority: "medium",
      status: "new",
      location: {
        address: "Dwarka, New Delhi",
        latitude: 28.5921,
        longitude: 77.046,
      },
      timeReported: new Date(now - 1000 * 60 * 5).toISOString(), // 5 min ago
      victims: 1,
      specialRequirements: ["Geriatric Care"],
    },
    {
      id: "EMG-005",
      type: "Minor Injury",
      description: "Cut requiring stitches",
      priority: "low",
      status: "completed",
      location: {
        address: "Nehru Place, New Delhi",
        latitude: 28.5505,
        longitude: 77.2506,
      },
      timeReported: new Date(now - 1000 * 60 * 120).toISOString(), // 2h ago
      victims: 1,
      assignedAmbulanceId: "AMB-003",
    },
    {
      id: "EMG-006",
      type: "Stroke",
      description: "Patient showing signs of stroke, facial drooping",
      priority: "critical",
      status: "new",
      location: {
        address: "Vasant Vihar, New Delhi",
        latitude: 28.5574,
        longitude: 77.1582,
      },
      timeReported: new Date(now - 1000 * 60 * 3).toISOString(), // 3 min ago
      victims: 1,
      specialRequirements: ["Stroke Unit", "Immediate Transfer"],
    },
    {
      id: "EMG-007",
      type: "Fire Accident",
      description: "Burn injuries from kitchen fire",
      priority: "high",
      status: "awaiting_dispatch",
      location: {
        address: "Rohini Sector 18, New Delhi",
        latitude: 28.7418,
        longitude: 77.1172,
      },
      timeReported: new Date(now - 1000 * 60 * 12).toISOString(), // 12 min ago
      victims: 2,
      specialRequirements: ["Burn Care", "Intensive Care"],
    },
    {
      id: "EMG-008",
      type: "Diabetic Emergency",
      description: "Low blood sugar, patient unconscious",
      priority: "high",
      status: "new",
      location: {
        address: "Janakpuri, New Delhi",
        latitude: 28.6219,
        longitude: 77.0855,
      },
      timeReported: new Date(now - 1000 * 60 * 6).toISOString(), // 6 min ago
      victims: 1,
      specialRequirements: ["Glucose Administration"],
    },
    {
      id: "EMG-009",
      type: "Pregnancy Complication",
      description: "Woman in labor, complications reported",
      priority: "critical",
      status: "en_route",
      location: {
        address: "Saket, New Delhi",
        latitude: 28.5244,
        longitude: 77.2066,
      },
      timeReported: new Date(now - 1000 * 60 * 25).toISOString(), // 25 min ago
      victims: 1,
      assignedAmbulanceId: "AMB-004",
      timeEstimatedArrival: "7 min",
      specialRequirements: ["Obstetric Care", "NICU Ready"],
    },
    {
      id: "EMG-010",
      type: "Seizure",
      description: "Patient having continuous seizures",
      priority: "high",
      status: "awaiting_dispatch",
      location: {
        address: "Lajpat Nagar, New Delhi",
        latitude: 28.5678,
        longitude: 77.2431,
      },
      timeReported: new Date(now - 1000 * 60 * 10).toISOString(), // 10 min ago
      victims: 1,
      specialRequirements: ["Neurological Care"],
    },
    {
      id: "EMG-011",
      type: "Allergic Reaction",
      description: "Severe allergic reaction, anaphylaxis suspected",
      priority: "critical",
      status: "new",
      location: {
        address: "Greater Kailash, New Delhi",
        latitude: 28.5494,
        longitude: 77.2426,
      },
      timeReported: new Date(now - 1000 * 60 * 2).toISOString(), // 2 min ago
      victims: 1,
      specialRequirements: ["EpiPen", "Antihistamines"],
    },
    {
      id: "EMG-012",
      type: "Assault",
      description: "Victim of physical assault, multiple injuries",
      priority: "high",
      status: "new",
      location: {
        address: "Tilak Nagar, New Delhi",
        latitude: 28.6414,
        longitude: 77.0952,
      },
      timeReported: new Date(now - 1000 * 60 * 7).toISOString(), // 7 min ago
      victims: 1,
      specialRequirements: ["Trauma Care", "Police Coordination"],
    },
    {
      id: "EMG-013",
      type: "Drowning",
      description: "Child rescued from pool, CPR in progress",
      priority: "critical",
      status: "awaiting_dispatch",
      location: {
        address: "Chanakyapuri, New Delhi",
        latitude: 28.5984,
        longitude: 77.1846,
      },
      timeReported: new Date(now - 1000 * 60 * 4).toISOString(), // 4 min ago
      victims: 1,
      specialRequirements: ["Pediatric Care", "Ventilator"],
    },
    {
      id: "EMG-014",
      type: "Drug Overdose",
      description: "Suspected drug overdose, patient unresponsive",
      priority: "critical",
      status: "new",
      location: {
        address: "Hauz Khas, New Delhi",
        latitude: 28.5494,
        longitude: 77.2001,
      },
      timeReported: new Date(now - 1000 * 60 * 9).toISOString(), // 9 min ago
      victims: 1,
      specialRequirements: ["Toxicology", "Naloxone"],
    },
    {
      id: "EMG-015",
      type: "Animal Bite",
      description: "Dog bite, bleeding profusely",
      priority: "medium",
      status: "completed",
      location: {
        address: "Rajouri Garden, New Delhi",
        latitude: 28.6418,
        longitude: 77.1212,
      },
      timeReported: new Date(now - 1000 * 60 * 90).toISOString(), // 1.5h ago
      victims: 1,
      assignedAmbulanceId: "AMB-005",
      specialRequirements: ["Rabies Vaccine"],
    },
  ];
}

const initial = initialRecords();

function read(raw) {
  if (raw === null) return initial;
  try {
    const records = JSON.parse(raw);
    return Array.isArray(records) ? records : initial;
  } catch {
    return initial;
  }
}

function getSnapshot() {
  return localStorage.getItem(storageKey);
}

function subscribe(callback) {
  window.addEventListener(storageEvent, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(storageEvent, callback);
    window.removeEventListener('storage', callback);
  };
}

export function updateEmergencyRecords(update) {
  localStorage.setItem(storageKey, JSON.stringify(update(read(getSnapshot()))));
  window.dispatchEvent(new Event(storageEvent));
}

export function useEmergencyRecords() {
  const raw = useSyncExternalStore(subscribe, getSnapshot);
  return useMemo(() => read(raw), [raw]);
}

export function useOperationalEmergencies() {
  const records = useEmergencyRecords();
  const { fleet } = useFleet();
  return useMemo(() => {
    const journeys = new Map(fleet.flatMap(({ journey, last_journey: lastJourney }) =>
      [journey, lastJourney].filter(Boolean).map((item) => [item.dispatch_id, item])));
    return records.map((record) => {
      const journey = journeys.get(record.dispatchId);
      if (journey) return { ...record, status: journey.status, journey };
      if (!record.dispatchId && /^AMB-00[1-8]$/.test(record.assignedAmbulanceId ?? '') && record.status !== 'completed') {
        return { ...record, assignedAmbulanceId: null, status: 'awaiting_dispatch', timeEstimatedArrival: null };
      }
      return record;
    });
  }, [fleet, records]);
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
