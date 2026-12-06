import { useEffect, useMemo, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import LinearProgress from '@mui/material/LinearProgress';
import Dashboard from './pages/Dashboard';
import RoutePlanning from './pages/RoutePlanning';
import Analytics from './pages/Analytics';
import ActiveEmergencies from './pages/ActiveEmergencies';
import Ambulances from './pages/Ambulances';
import Track from './pages/Track';
import LiveTracking from './pages/LiveTracking';
import Settings from './pages/Settings';
import Help from './pages/Help';
import Account from './pages/Account';
import AppShell from './components/AppShell';
import { FleetProvider } from './services/fleet';
import { AuthProvider, useAuth } from './services/auth';
import './App.css';

function makeTheme(mode) {
  const dark = mode === 'dark';
  const colors = dark ? {
    background: '#050505', paper: '#111111', raised: '#1c1c1c', border: '#2a2a2a',
    text: '#ffffff', secondary: '#a3a3a3', muted: '#858585', inverse: '#050505',
  } : {
    background: '#ffffff', paper: '#f3f3f3', raised: '#e7e7e7', border: '#d4d4d4',
    text: '#101010', secondary: '#3f3f46', muted: '#65656b', inverse: '#ffffff',
  };

  return createTheme({
    palette: {
      mode,
      background: { default: colors.background, paper: colors.paper },
      text: { primary: colors.text, secondary: colors.secondary },
      divider: colors.border,
      primary: { main: colors.text, contrastText: colors.inverse },
      error: { main: dark ? '#ff8888' : '#b42318', contrastText: dark ? '#050505' : '#ffffff' },
      success: { main: dark ? '#70d4a4' : '#166534' },
      warning: { main: dark ? '#f4c66b' : '#8a4b08' },
      info: { main: dark ? '#93c5fd' : '#1755a6' },
    },
    shape: { borderRadius: 0 },
    typography: {
      fontFamily: 'Inter, system-ui, sans-serif',
      h4: { fontSize: '1.5rem', fontWeight: 800, letterSpacing: '-0.02em' },
      h5: { fontSize: '1.125rem', fontWeight: 700 },
      h6: { fontSize: '0.9375rem', fontWeight: 600 },
      button: { fontWeight: 600, textTransform: 'none' },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: { ':root': {
          colorScheme: mode,
          '--app-bg': colors.background,
          '--app-panel': colors.paper,
          '--app-raised': colors.raised,
          '--app-border': colors.border,
          '--app-text': colors.text,
          '--app-secondary': colors.secondary,
          '--app-muted': colors.muted,
          '--app-inverse': colors.inverse,
        } },
      },
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: { root: { backgroundImage: 'none', border: `1px solid ${colors.border}` } },
      },
      MuiButton: { defaultProps: { disableElevation: true } },
      MuiTableCell: {
        styleOverrides: {
          head: { backgroundColor: colors.raised, color: colors.muted, fontSize: 11,
            textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700 },
          root: { borderColor: colors.border },
        },
      },
    },
  });
}

function SignedInShell(props) {
  const { account } = useAuth();
  const location = useLocation();

  if (account === undefined) return <LinearProgress aria-label="Checking your session" />;
  if (!account) return <Navigate to="/sign-in" replace state={{ returnTo: location.pathname }} />;
  return <FleetProvider key={account.id}><AppShell {...props} account={account} /></FleetProvider>;
}

function App() {
  const [mode, setMode] = useState(() => localStorage.getItem('sars-theme') === 'light' ? 'light' : 'dark');
  const theme = useMemo(() => makeTheme(mode), [mode]);

  useEffect(() => {
    localStorage.setItem('sars-theme', mode);
  }, [mode]);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Router>
        <AuthProvider>
          <Routes>
            <Route path="sign-in" element={<Account key="sign-in" />} />
            <Route path="create-account" element={<Account key="create-account" registering />} />
            <Route element={<SignedInShell mode={mode} onToggleMode={() => setMode((value) => value === 'dark' ? 'light' : 'dark')} />}>
              <Route index element={<Dashboard />} />
              <Route path="active-emergencies" element={<ActiveEmergencies />} />
              <Route path="ambulances" element={<Ambulances />} />
              <Route path="routes" element={<RoutePlanning />} />
              <Route path="analytics" element={<Analytics />} />
              <Route path="track" element={<Track />} />
              <Route path="live-tracking/:dispatchId?" element={<LiveTracking />} />
              <Route path="settings" element={<Settings />} />
              <Route path="help" element={<Help />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </Router>
    </ThemeProvider>
  );
}

export default App;
