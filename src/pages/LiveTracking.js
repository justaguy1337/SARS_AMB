import { useEffect, useState } from 'react';
import { Alert, Button, LinearProgress, Paper, Stack, Typography } from '@mui/material';
import { Link, useLocation, useOutletContext, useParams } from 'react-router-dom';
import OperationsMap from '../components/OperationsMap';
import DispatchNotification from '../components/DispatchNotification';
import { dispatchAPI } from '../services/api';
import { coordinatesOf, fleetColors, formatETA, statusLabels, useFleet } from '../services/fleet';

export default function LiveTracking() {
  const { dispatchId } = useParams();
  const { state } = useLocation();
  const { role } = useOutletContext();
  const id = dispatchId || state?.emergency?.dispatchId;
  const { fleet, loading, error } = useFleet();
  const vehicle = id && fleet.find(({ journey }) => journey?.dispatch_id === id);
  const onFleet = Boolean(vehicle);
  const [detail, setDetail] = useState(null);
  const [failure, setFailure] = useState(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    dispatchAPI.getDispatchById(id).then((response) => {
      if (!cancelled) setDetail(response);
    }).catch(() => {
      if (!cancelled) setFailure(id);
    });
    return () => { cancelled = true; };
  }, [id, onFleet]);

  if (!id) {
    const assigned = fleet.filter(({ journey }) => journey);
    return (
      <Stack spacing={2}>
        {error && <Alert severity="warning">{error}</Alert>}
        {loading && <LinearProgress aria-label="Loading dispatches" />}
        {!loading && !assigned.length && <Typography color="text.secondary">No ambulances are currently assigned to a tracked dispatch.</Typography>}
        {assigned.map(({ id: ambulanceId, journey }) => (
          <Paper key={journey.dispatch_id} sx={{ p: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
            <div>
              <Typography variant="h6">{ambulanceId} · {statusLabels[journey.status]}</Typography>
              <Typography color="text.secondary">{journey.destination_address} · Pickup ETA {formatETA(journey.seconds_remaining)}</Typography>
            </div>
            <Button component={Link} to={`/live-tracking/${journey.dispatch_id}`} variant="outlined">View route</Button>
          </Paper>
        ))}
      </Stack>
    );
  }

  if (failure === id && detail?.dispatch_id !== id) {
    return <Alert severity="error" action={<Button component={Link} to="/live-tracking">View dispatches</Button>}>Tracking information is unavailable for this dispatch.</Alert>;
  }
  if (detail?.dispatch_id !== id) return <LinearProgress aria-label="Loading route" />;
  const notification = role !== 'driver' && <DispatchNotification key={id} id={id} initial={state?.notification} closed={detail.closed} />;
  if (!detail.route) return <Stack spacing={2}>{notification}<Alert severity="info">This dispatch has no recorded road route.</Alert></Stack>;

  const journey = vehicle?.journey ?? detail;
  const arrived = journey.status === 'at_scene';
  const cancelled = journey.status === 'cancelled';
  const position = coordinatesOf(journey.current_location);
  const nextPoint = journey.next_route_point_index;
  const remainingRoute = journey.status === 'en_route' && position ? [{
    id,
    coordinates: Number.isInteger(nextPoint)
      ? [position, ...detail.route.coordinates.slice(nextPoint)]
      : detail.route.coordinates,
    selected: true,
    color: '#2563eb',
  }] : [];

  return (
    <Stack spacing={3}>
      <Stack direction="row" gap={2} alignItems="center" justifyContent="space-between" flexWrap="wrap">
        <div>
          <Typography variant="h5">{detail.ambulance_id} · {statusLabels[journey.status]}</Typography>
          <Typography color="text.secondary">{journey.destination_address} · Simulated journey to pickup</Typography>
        </div>
        <Button component={Link} to="/live-tracking">All tracked dispatches</Button>
      </Stack>
      {notification}
      {error && <Alert severity="warning">{error}</Alert>}
      <section className="dashboard-metrics" aria-label="Journey metrics">
        <div className="dashboard-metric"><span className="dashboard-metric-label">Pickup ETA</span><span className="dashboard-metric-value">{cancelled ? '—' : formatETA(journey.seconds_remaining)}</span></div>
        <div className="dashboard-metric"><span className="dashboard-metric-label">Distance remaining</span><span className="dashboard-metric-value">{(journey.distance_remaining_meters / 1000).toFixed(1)} km</span></div>
        <div className="dashboard-metric"><span className="dashboard-metric-label">Journey progress</span><span className="dashboard-metric-value">{arrived ? '100' : Math.floor(journey.progress * 100)}%</span></div>
        <div className="dashboard-metric"><span className="dashboard-metric-label">Status</span><Typography variant="h5">{statusLabels[journey.status]}</Typography></div>
      </section>
      <Paper sx={{ overflow: 'hidden' }}>
        <OperationsMap label="Ambulance route to pickup" fitKey={id} routes={remainingRoute}
          points={[
            { id: detail.ambulance_id, kind: 'ambulance', color: fleetColors[journey.status] ?? '#606771', title: detail.ambulance_id, coordinates: position },
            { id: 'pickup', kind: 'incident', color: '#b42318', title: journey.destination_address, coordinates: detail.route.coordinates.at(-1) },
          ]} />
      </Paper>
    </Stack>
  );
}
