import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, LinearProgress, Paper, Stack, Typography } from '@mui/material';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import OperationsMap from '../components/OperationsMap';
import { ambulanceAPI, dispatchAPI } from '../services/api';
import { useEmergencies } from '../services/emergencyRecords';
import { coordinatesOf, formatETA, useFleet } from '../services/fleet';
import { geocodePickup, getRoadRoute } from '../services/tomtom';

const routeColors = ['#2563eb', '#a855f7', '#168054', '#d97706', '#dc5268'];
const autoDispatchSeconds = 5;

export default function Track() {
  const { state, key } = useLocation();
  const emergency = state?.emergencyData;
  const preferredAmbulanceId = state?.ambulanceId;
  const hospital = state?.hospital;
  const navigate = useNavigate();
  const { refresh } = useFleet();
  const { refresh: refreshEmergencies } = useEmergencies();
  const requestId = state?.dispatchRequestId ?? `dispatch:${emergency?.id ?? 'new'}:${key}`;
  const emergencyId = emergency?.id ?? `EMG-${requestId}`;
  const sending = useRef(false);
  const [options, setOptions] = useState(null);
  const [requestError, setRequestError] = useState('');
  const [dispatchError, setDispatchError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const [countdown, setCountdown] = useState(null);
  const [dispatching, setDispatching] = useState(false);
  const selected = options?.routes.find(({ id }) => id === selectedId);

  useEffect(() => {
    if (!emergency) return;
    const controller = new AbortController();
    const signal = controller.signal;
    async function load() {
      try {
        const pickup = coordinatesOf(emergency.location) ? emergency.location :
          await geocodePickup(typeof emergency.location === 'string' ? emergency.location : emergency.location?.address, signal);
        const fleet = await ambulanceAPI.getAllAmbulances();
        const available = fleet.filter(({ status, current_location: location }) => status === 'available' && coordinatesOf(location));
        if (!available.length) throw new Error('No ambulances with a known location are currently available.');
        const results = await Promise.allSettled(available.map(async (ambulance, index) => ({
          id: ambulance.id, ambulance, color: routeColors[index % routeColors.length],
          ...await getRoadRoute([coordinatesOf(ambulance.current_location), coordinatesOf(pickup)], { signal }),
        })));
        const routes = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
          .sort((first, second) => first.duration_seconds - second.duration_seconds);
        if (!routes.length) throw new Error('No road routes were available. Check the pickup address and try again.');
        if (signal.aborted) return;
        setSelectedId(routes.find(({ id }) => id === preferredAmbulanceId)?.id ?? routes[0].id);
        setOptions({ pickup, routes, unavailable: available.length - routes.length });
        setCountdown(autoDispatchSeconds);
      } catch (error) {
        if (!signal.aborted) setRequestError(error.message);
      }
    }
    load();
    return () => controller.abort();
  }, [attempt, emergency, preferredAmbulanceId]);

  const dispatch = useCallback(async () => {
    if (sending.current || !selected) return;
    sending.current = true;
    setCountdown(null);
    setDispatching(true);
    setDispatchError('');
    try {
      const { id, coordinates, duration_seconds, distance_meters } = selected;
      const response = await dispatchAPI.createDispatch({
        request_id: requestId,
        emergency_id: emergencyId,
        ambulance_id: id,
        destination_address: options.pickup.address,
        journey_route: { coordinates, duration_seconds, distance_meters },
        hospital_name: hospital?.name ?? 'AIIMS New Delhi',
        hospital_address: hospital?.address ?? 'Ansari Nagar, New Delhi, Delhi 110029',
        emergency_report: { ...emergency, location: options.pickup, patientAge: emergency.patientAge || null,
          victims: Number(emergency.victims) || 1, patientName: emergency.patientName || 'Unknown' },
        patient_info: `${emergency.patientName || 'Unknown Patient'} - ${emergency.description}`,
      });
      refresh();
      refreshEmergencies();
      navigate(`/live-tracking/${response.dispatch_id}`, { replace: true, state: { notification: response.whatsapp_status } });
    } catch (error) {
      const detail = error.response?.data?.detail;
      setDispatchError(typeof detail === 'string' ? detail : error.response?.status === 422 ? 'Check the emergency details before dispatching.' : error.message);
      setDispatching(false);
      sending.current = false;
    }
  }, [emergency, emergencyId, hospital, navigate, options, refresh, refreshEmergencies, requestId, selected]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      dispatch();
      return;
    }
    const timer = setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown, dispatch]);

  if (!emergency) return <Navigate to="/active-emergencies" replace />;

  function retryRoutes() {
    setRequestError('');
    setDispatchError('');
    setOptions(null);
    setCountdown(null);
    setAttempt((value) => value + 1);
  }

  return (
    <Stack spacing={3}>
      {!options && (requestError ? (
        <Alert severity="error" action={<Button onClick={retryRoutes}>Retry routes</Button>}>{requestError}</Alert>
      ) : <LinearProgress aria-label="Calculating road routes" />)}
      {dispatchError && <Alert severity="error" action={<Button onClick={retryRoutes}>Recalculate</Button>}>{dispatchError}</Alert>}
      {options && <>
        <Box>
          <Typography variant="h6">Pickup location</Typography>
          <Typography color="text.secondary">{options.pickup.address}</Typography>
          <Typography color="text.secondary">Hospital assignment: {hospital?.name ?? 'AIIMS New Delhi'}</Typography>
          {options.unavailable > 0 && <Typography color="text.secondary">Road routing unavailable for {options.unavailable} ambulance(s).</Typography>}
        </Box>
        <Paper sx={{ overflow: 'hidden' }}>
          <OperationsMap label="Road routes to the pickup" routes={options.routes.map((route) => ({ ...route, selected: route.id === selectedId }))}
            points={[
              { id: 'pickup', kind: 'incident', color: '#b42318', title: options.pickup.address, coordinates: selected?.coordinates.at(-1) ?? coordinatesOf(options.pickup) },
              ...options.routes.map(({ id, coordinates, color, duration_seconds }) => ({
                id, coordinates: coordinates[0], color, kind: 'ambulance', title: id, details: `Pickup ETA ${formatETA(duration_seconds)}`,
              })),
            ]} />
        </Paper>
        <Stack direction="row" flexWrap="wrap" gap={1} aria-label="Available ambulances sorted by pickup ETA">
          {options.routes.map(({ id, duration_seconds, distance_meters }) => (
            <Button key={id} variant={id === selectedId ? 'contained' : 'outlined'} aria-pressed={id === selectedId} disabled={dispatching}
              onClick={() => {
                if (id === selectedId) return;
                setSelectedId(id);
                setCountdown((remaining) => remaining === null ? null : autoDispatchSeconds);
              }}>
              {id} · {formatETA(duration_seconds)} · {(distance_meters / 1000).toFixed(1)} km
            </Button>
          ))}
        </Stack>
        <Stack direction="row" flexWrap="wrap" gap={1}>
          <Button variant="contained" onClick={dispatch} disabled={dispatching}>{dispatching ? 'Dispatching…' : `Dispatch ${selectedId}`}</Button>
          <Button variant="outlined" disabled={dispatching} onClick={() => setCountdown(countdown === null ? autoDispatchSeconds : null)}>
            {countdown === null ? 'Start 5-second auto-dispatch' : `Cancel auto-dispatch (${countdown}s)`}
          </Button>
        </Stack>
      </>}
      <Box><Button component={Link} to="/active-emergencies">Back to emergencies</Button></Box>
    </Stack>
  );
}
