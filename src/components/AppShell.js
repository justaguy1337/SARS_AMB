import { useEffect, useState } from 'react';
import { Drawer, useMediaQuery } from '@mui/material';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Sidebar, { navigation } from './Sidebar';
import TopNavBar from './TopNavBar';

const routeTitles = {
  ...Object.fromEntries(navigation.map(({ path, label }) => [path, label])),
  '/track': 'Track Ambulance',
};

export default function AppShell({ account, mode, themePreference, onThemeChange }) {
  const location = useLocation();
  const desktop = useMediaQuery('(min-width: 1024px)');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sars-sidebar') === 'collapsed');
  const { role } = account;
  const links = navigation.filter(({ roles }) => roles.includes(role));
  const title = location.pathname.startsWith('/live-tracking/') ? 'Dispatch Tracking' : routeTitles[location.pathname] ?? 'SARS';

  useEffect(() => {
    localStorage.setItem('sars-sidebar', collapsed ? 'collapsed' : 'expanded');
  }, [collapsed]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const segment = `/${location.pathname.split('/')[1].toLowerCase()}`;
  const allowed = segment === '/track' ? role !== 'driver' : links.some(({ path }) => path === segment);
  if (!allowed) return <Navigate to="/" replace />;

  const sidebar = (
    <Sidebar
      links={links}
      collapsed={desktop && collapsed}
      onToggle={() => desktop ? setCollapsed(!collapsed) : setMobileOpen(false)}
      onNavigate={() => setMobileOpen(false)}
      desktop={desktop}
    />
  );

  return (
    <div className={`app-shell${collapsed ? ' app-shell--collapsed' : ''}`}>
      {desktop ? sidebar : (
        <Drawer
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          slotProps={{ paper: { sx: { width: 240, bgcolor: 'background.paper' } } }}
        >
          {sidebar}
        </Drawer>
      )}
      <div className="app-main">
        <TopNavBar
          title={title}
          links={links}
          account={account}
          mode={mode}
          onToggleMode={() => onThemeChange(mode === 'dark' ? 'light' : 'dark')}
          onMenuClick={desktop ? undefined : () => setMobileOpen(true)}
        />
        <main className="app-content">
          <Outlet context={{ role, themePreference, onThemeChange }} />
        </main>
      </div>
    </div>
  );
}
