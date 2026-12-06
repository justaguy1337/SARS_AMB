import { useEffect, useMemo, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ThemeProvider, alpha, createTheme } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import LinearProgress from '@mui/material/LinearProgress';
import useMediaQuery from '@mui/material/useMediaQuery';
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
import { EmergencyProvider } from './services/emergencyRecords';
import { AuthProvider, useAuth } from './services/auth';
import './App.css';

function makeTheme(mode) {
  const dark = mode === 'dark';
  const colors = dark ? {
    background: '#050505', paper: '#111111', raised: '#1c1c1c', border: '#2a2a2a',
    text: '#ffffff', secondary: '#a3a3a3', muted: '#858585', inverse: '#050505',
  } : {
    background: '#f5f6f8', paper: '#ffffff', raised: '#eef0f3', border: '#d9dde4',
    text: '#171b24', secondary: '#3e4858', muted: '#586375', inverse: '#ffffff',
  };
  const tone = (main, contrastText) => ({ main, contrastText, soft: alpha(main, dark ? 0.16 : 0.10) });

  return createTheme({
    palette: {
      mode,
      background: { default: colors.background, paper: colors.paper },
      text: { primary: colors.text, secondary: colors.secondary },
      divider: colors.border,
      primary: { main: colors.text, contrastText: colors.inverse },
      error: tone(dark ? '#ff8888' : '#b42318', colors.inverse),
      success: tone(dark ? '#70d4a4' : '#166534', colors.inverse),
      warning: tone(dark ? '#f4c66b' : '#8a4b08', colors.inverse),
      info: tone(dark ? '#93c5fd' : '#1755a6', colors.inverse),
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
  return (
    <FleetProvider key={account.id}>
      <EmergencyProvider enabled={account.role !== 'driver'}>
        <AppShell {...props} account={account} />
      </EmergencyProvider>
    </FleetProvider>
  );
}

function App() {
  const [themePreference, setThemePreference] = useState(() => {
    const saved = localStorage.getItem('sars-theme');
    return saved === 'light' || saved === 'auto' ? saved : 'dark';
  });
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const mode = themePreference === 'auto' ? (prefersDark ? 'dark' : 'light') : themePreference;
  const theme = useMemo(() => makeTheme(mode), [mode]);

  useEffect(() => {
    localStorage.setItem('sars-theme', themePreference);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.palette.background.default);
  }, [themePreference, theme]);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Router>
        <AuthProvider>
          <Routes>
            <Route path="sign-in" element={<Account key="sign-in" />} />
            <Route path="create-account" element={<Account key="create-account" registering />} />
            <Route element={<SignedInShell mode={mode} themePreference={themePreference} onThemeChange={setThemePreference} />}>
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
