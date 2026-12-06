import { useEffect, useState } from 'react';
import { Alert, Button, LinearProgress, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import { Add, CrisisAlertOutlined, LocalHospitalOutlined, LocalShippingOutlined, TimerOutlined } from '@mui/icons-material';
import { Link, useOutletContext } from 'react-router-dom';
import OperationsMap from '../components/OperationsMap';
import { incidentPin, useOperationalEmergencies } from '../services/emergencyRecords';
import { formatETA, statusLabels, useFleet, vehiclePin } from '../services/fleet';
import { tomtomKey } from '../services/tomtom';

export default function Dashboard() {
  const { role } = useOutletContext();
  const { fleet, error, loading } = useFleet();
  const records = useOperationalEmergencies();
  const [traffic, setTraffic] = useState(undefined);
  const canDispatch = role !== 'driver';
  const emergencies = canDispatch ? records.filter(({ status }) => status !== 'completed' && status !== 'cancelled') : [];

  useEffect(() => {
    const controller = new AbortController();
    async function refreshTraffic() {
      try {
        const params = new URLSearchParams({ point: '28.6139,77.2090', key: tomtomKey });
        const response = await fetch(`https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?${params}`, { signal: controller.signal });
        const data = await response.json();
        if (!controller.signal.aborted) setTraffic(data.flowSegmentData ?? null);
      } catch {
        if (!controller.signal.aborted) setTraffic(null);
      }
    }
    refreshTraffic();
    const interval = setInterval(refreshTraffic, 300000);
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, []);

  const fleetCount = (status) => fleet.filter((ambulance) => ambulance.status === status).length;
  const metrics = [
    { label: 'Available ambulances', value: fleetCount('available'), icon: LocalShippingOutlined },
    { label: 'Ambulances en route', value: fleetCount('en_route'), icon: TimerOutlined },
    { label: 'Ambulances at scene', value: fleetCount('at_scene'), icon: LocalHospitalOutlined },
    ...(canDispatch ? [{ label: 'Open emergencies', value: emergencies.length, icon: CrisisAlertOutlined }] : []),
  ];

  return (
    <div className="dashboard">
      <div className="dashboard-toolbar">
        <Typography color="text.secondary">Dispatch movement is simulated.</Typography>
        {canDispatch && <Button component={Link} to="/active-emergencies" variant="contained" startIcon={<Add />}>New Emergency</Button>}
      </div>
      {error && <Alert severity="warning">{error}</Alert>}
      {loading && <LinearProgress aria-label="Loading fleet" />}
      {!canDispatch && !loading && !error && !fleet.length && <Alert severity="info">Ask a dispatcher to link your account to an ambulance.</Alert>}
      <section className="dashboard-metrics" aria-label="Response metrics">
        {metrics.map(({ label, value, icon: Icon }) => (
          <div className="dashboard-metric" key={label}>
            <div className="dashboard-metric-heading">
              <p className="dashboard-metric-label">{label}</p><Icon fontSize="small" aria-hidden="true" />
            </div>
            <p className="dashboard-metric-value">{loading || (error && !fleet.length) ? '—' : value}</p>
          </div>
        ))}
      </section>

      <div className="dashboard-panels">
        <Paper component="section" className="dashboard-panel" aria-labelledby="response-map-heading">
          <header>
            <h2 id="response-map-heading">{canDispatch ? 'Emergency Response Map' : 'Assigned Ambulance Map'}</h2>
            <Button component={Link} to="/live-tracking" size="small" variant="outlined">Track Dispatches</Button>
          </header>
          <OperationsMap label={canDispatch ? 'Map of ambulances and emergencies' : 'Map of your assigned ambulance'} height="clamp(285px, 48vh, 510px)"
            points={[...fleet.map(vehiclePin), ...emergencies.map(incidentPin)]} />
        </Paper>
        <Paper component="section" className="dashboard-panel dashboard-traffic" aria-labelledby="traffic-heading" sx={{ alignContent: 'start' }}>
          <h2 id="traffic-heading">Traffic near central New Delhi</h2>
          {traffic ? <dl className="dashboard-readings">
            <dt>Current speed</dt><dd>{traffic.currentSpeed} km/h</dd>
            <dt>Free-flow speed</dt><dd>{traffic.freeFlowSpeed} km/h</dd>
            <dt>Road status</dt><dd>{traffic.roadClosure ? 'Closed' : 'Open'}</dd>
          </dl> : <Typography color="text.secondary">{traffic === undefined ? 'Loading traffic information…' : 'Traffic data unavailable.'}</Typography>}
        </Paper>
      </div>

      <Paper component="section" className="dashboard-panel" aria-labelledby="fleet-heading">
        <header>
          <h2 id="fleet-heading">{canDispatch ? 'Fleet Status' : 'Your Ambulance'}</h2>
          {canDispatch && <Button component={Link} to="/ambulances" size="small" variant="outlined">View Ambulances</Button>}
        </header>
        <TableContainer>
          <Table size="small" aria-label="Dashboard ambulances">
            <TableHead>
              <TableRow><TableCell>Ambulance</TableCell><TableCell>Status</TableCell><TableCell>Location</TableCell><TableCell align="right">Pickup ETA</TableCell></TableRow>
            </TableHead>
            <TableBody>
              {fleet.map(({ id, status, current_location: location, journey }) => (
                <TableRow key={id} hover>
                  <TableCell component="th" scope="row" sx={{ fontFamily: 'var(--mono-font)' }}>{id}</TableCell>
                  <TableCell>{statusLabels[status] ?? status}</TableCell>
                  <TableCell>{location.address}</TableCell>
                  <TableCell align="right">{journey ? formatETA(journey.seconds_remaining) : '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    </div>
  );
}
