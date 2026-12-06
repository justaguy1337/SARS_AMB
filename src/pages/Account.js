import { useState } from 'react';
import { Alert, Box, Button, CircularProgress, FormControl, FormControlLabel, Paper, Radio, RadioGroup, Stack, TextField, Typography } from '@mui/material';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { accountError, useAuth } from '../services/auth';
import { roleLabels } from '../components/Sidebar';

const descriptions = {
  driver: 'View your assigned ambulance and its dispatch route.',
  dispatcher: 'Manage emergencies, fleet assignments, and dispatches.',
  admin: 'Manage dispatch operations and view analytics.',
};

export default function Account({ registering = false }) {
  const { account, connectionError, signIn } = useAuth();
  const { state } = useLocation();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'driver', setup_code: '' });
  const [chooseRole, setChooseRole] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (account) return <Navigate to={state?.returnTo ?? '/'} replace />;

  const change = (event) => {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
  };

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (registering && !chooseRole) {
      setChooseRole(true);
      return;
    }
    setBusy(true);
    try {
      await signIn(registering ? form : { email: form.email, password: form.password }, registering);
    } catch (failure) {
      setError(accountError(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box className="account-page" component="main">
      <Paper className="account-card" component="form" onSubmit={submit} aria-labelledby="account-title">
        <img className="account-logo" src={`${process.env.PUBLIC_URL}/sars-mark.svg`} alt="SARS" />
        <Typography id="account-title" component="h1" variant="h4">
          {chooseRole ? 'Choose your role' : registering ? 'Create your SARS account' : 'Sign in to SARS'}
        </Typography>
        {account === undefined ? <CircularProgress aria-label="Checking your session" size={27} /> : <Stack spacing={2}>
          {(error || connectionError) && <Alert severity="error">{error || connectionError}</Alert>}
          {chooseRole ? <>
            <FormControl component="fieldset" disabled={busy}>
              <RadioGroup aria-label="Account role" name="role" value={form.role} onChange={change}>
                {['driver', 'dispatcher', 'admin'].map((role) => (
                  <FormControlLabel key={role} value={role} control={<Radio size="small" />} className="account-role-option"
                    label={<Box><Typography fontWeight={700}>{roleLabels[role]}</Typography><Typography variant="body2" color="text.secondary">{descriptions[role]}</Typography></Box>} />
                ))}
              </RadioGroup>
            </FormControl>
            {form.role !== 'driver' && <TextField label="Role setup code" name="setup_code" type="password" value={form.setup_code}
              onChange={change} required autoComplete="off" helperText="Use the setup code provided by your organization." />}
          </> : <>
            {registering && <TextField label="Full name" name="name" required autoComplete="name" value={form.name}
              onChange={change} slotProps={{ htmlInput: { maxLength: 100 } }} />}
            <TextField label="Email" name="email" type="email" required autoComplete="email" value={form.email} onChange={change} />
            <TextField label="Password" name="password" type="password" required autoComplete={registering ? 'new-password' : 'current-password'}
              value={form.password} onChange={change} helperText={registering ? 'Use at least 10 characters.' : undefined}
              slotProps={{ htmlInput: { minLength: registering ? 10 : 1, maxLength: 128 } }} />
          </>}
          <Button type="submit" variant="contained" size="large" disabled={busy}>
            {busy ? 'Please wait…' : chooseRole ? 'Create account' : registering ? 'Continue to roles' : 'Sign in'}
          </Button>
          {chooseRole ? <Button onClick={() => { setChooseRole(false); setError(''); }} disabled={busy}>Back to account details</Button> :
            <Button component={Link} to={registering ? '/sign-in' : '/create-account'} state={state}>
              {registering ? 'Already have an account? Sign in' : 'Create an account'}
            </Button>}
        </Stack>}
      </Paper>
    </Box>
  );
}
