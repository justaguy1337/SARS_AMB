import { useState } from 'react';
import { Alert, Button, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { Link } from 'react-router-dom';
import OperationsMap from '../components/OperationsMap';
import { incidentPin, useOperationalEmergencies } from '../services/emergencyRecords';
import { coordinatesOf, formatETA, statusLabels, useFleet, vehiclePin } from '../services/fleet';
import { getRoadRoute } from '../services/tomtom';

const hospitals = [
  { id: 'HOSP-001', name: 'AIIMS New Delhi', address: 'Ansari Nagar, New Delhi, Delhi 110029', coordinates: [77.21, 28.5672] },
  { id: 'HOSP-002', name: 'Safdarjung Hospital', address: 'Ansari Nagar West, New Delhi, Delhi 110029', coordinates: [77.2063, 28.5676] },
  { id: 'HOSP-003', name: 'Ram Manohar Lohia Hospital', address: 'Baba Kharak Singh Marg, New Delhi, Delhi 110001', coordinates: [77.2136, 28.6281] },
];

export default function RoutePlanning() {
  const { fleet, error: fleetError } = useFleet();
  const records = useOperationalEmergencies();
  const [ambulanceId, setAmbulanceId] = useState('');
  const [pickupId, setPickupId] = useState('');
  const [hospitalId, setHospitalId] = useState('');
  const [routeType, setRouteType] = useState('fastest');
  const [route, setRoute] = useState(null);
  const [error, setError] = useState('');
  const [calculating, setCalculating] = useState(false);
  const emergencies = records.filter(({ location, status }) => coordinatesOf(location) && status !== 'completed');
  const ambulance = fleet.find(({ id }) => id === ambulanceId);
  const pickup = emergencies.find(({ id }) => id === pickupId);
  const hospital = hospitals.find(({ id }) => id === hospitalId);
  const canCalculate = ambulance && pickup && hospital;

  const change = (setter) => (event) => {
    setter(event.target.value);
    setRoute(null);
    setError('');
  };

  async function calculate() {
    setRoute(null);
    setError('');
    setCalculating(true);
    try {
      const positions = [coordinatesOf(ambulance.current_location), coordinatesOf(pickup.location), hospital.coordinates];
      const result = await getRoadRoute(positions, { routeType });
      setRoute({ ...result, id: `${ambulanceId}:${pickupId}:${hospitalId}:${routeType}`, color: '#2563eb', selected: true, dispatchRequestId: crypto.randomUUID() });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setCalculating(false);
    }
  }

  return (
    <Stack spacing={3}>
      {fleetError && <Alert severity="warning">{fleetError}</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      <Paper sx={{ p: 2 }}>
        <Stack direction={{ xs: 'column', lg: 'row' }} gap={2} alignItems={{ lg: 'center' }}>
          <TextField select label="Ambulance" value={ambulanceId} onChange={change(setAmbulanceId)} disabled={calculating} size="small" fullWidth>
            {fleet.map(({ id, status }) => <MenuItem key={id} value={id}>{id} · {statusLabels[status] ?? status}</MenuItem>)}
          </TextField>
          <TextField select label="Pickup" value={pickupId} onChange={change(setPickupId)} disabled={calculating} size="small" fullWidth>
            {emergencies.map(({ id, type, location }) => <MenuItem key={id} value={id}>{type} · {location.address}</MenuItem>)}
          </TextField>
          <TextField select label="Hospital" value={hospitalId} onChange={change(setHospitalId)} disabled={calculating} size="small" fullWidth>
            {hospitals.map(({ id, name }) => <MenuItem key={id} value={id}>{name}</MenuItem>)}
          </TextField>
          <TextField select label="Route" value={routeType} onChange={change(setRouteType)} disabled={calculating} size="small" fullWidth>
            <MenuItem value="fastest">Fastest</MenuItem>
            <MenuItem value="shortest">Shortest</MenuItem>
          </TextField>
          <Button variant="contained" onClick={calculate} disabled={!canCalculate || calculating} sx={{ flexShrink: 0 }}>
            {calculating ? 'Calculating…' : 'Calculate route'}
          </Button>
        </Stack>
      </Paper>
      <Paper sx={{ overflow: 'hidden' }}>
        <OperationsMap label="Route planning map" routes={route ? [route] : []} points={[
          ...fleet.map(vehiclePin), ...emergencies.map(incidentPin),
          ...hospitals.map(({ id, name, address, coordinates }) => ({ id, kind: 'incident', symbol: 'hospital', title: name, details: address, coordinates, color: '#a855f7' })),
        ]} />
      </Paper>
      {route && <Paper sx={{ p: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} gap={2} justifyContent="space-between" alignItems={{ md: 'center' }}>
          <div>
            <Typography variant="h6">Planned route · {(route.distance_meters / 1000).toFixed(1)} km</Typography>
            <Typography color="text.secondary">Pickup {formatETA(route.legs[0]?.travelTimeInSeconds)} · Pickup to hospital {formatETA(route.legs[1]?.travelTimeInSeconds)}</Typography>
          </div>
          <Button component={Link} to="/track" variant="contained" disabled={ambulance?.status !== 'available' || Boolean(pickup?.assignedAmbulanceId)}
            state={{ emergencyData: pickup, ambulanceId, hospital, dispatchRequestId: route.dispatchRequestId }}>Review dispatch</Button>
        </Stack>
      </Paper>}
    </Stack>
  );
}
