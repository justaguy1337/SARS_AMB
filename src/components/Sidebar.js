import { Link, NavLink } from 'react-router-dom';
import {
  AssessmentOutlined, ChevronLeft, ChevronRight, Close, HelpOutline,
  LocalHospitalOutlined, LocalShippingOutlined, MapOutlined, MonitorHeartOutlined, SettingsOutlined, SpeedOutlined,
} from '@mui/icons-material';

const allRoles = ['admin', 'dispatcher', 'driver'];
const dispatchRoles = ['admin', 'dispatcher'];

export const roleLabels = { admin: 'Admin', dispatcher: 'Dispatcher', driver: 'Driver' };
export const navigation = [
  { label: 'Dashboard', path: '/', icon: SpeedOutlined, roles: allRoles },
  { label: 'Active Emergencies', path: '/active-emergencies', icon: LocalHospitalOutlined, roles: dispatchRoles },
  { label: 'Ambulances', path: '/ambulances', icon: LocalShippingOutlined, roles: dispatchRoles },
  { label: 'Route Planning', path: '/routes', icon: MapOutlined, roles: dispatchRoles },
  { label: 'Dispatch Tracking', path: '/live-tracking', icon: MonitorHeartOutlined, roles: allRoles },
  { label: 'Analytics', path: '/analytics', icon: AssessmentOutlined, roles: ['admin'] },
  { label: 'Settings', path: '/settings', icon: SettingsOutlined, roles: allRoles },
  { label: 'Help', path: '/help', icon: HelpOutline, roles: allRoles },
];

export default function Sidebar({ links, collapsed, onToggle, onNavigate, desktop }) {
  const toggleLabel = desktop ? (collapsed ? 'Expand sidebar' : 'Collapse sidebar') : 'Close navigation';
  const ToggleIcon = desktop ? (collapsed ? ChevronRight : ChevronLeft) : Close;

  return (
    <aside className="app-sidebar" aria-label="Sidebar">
      <Link className="app-brand" to="/" onClick={onNavigate} aria-label="SARS dashboard">
        <img className="app-brand-mark" src={`${process.env.PUBLIC_URL}/sars-mark.svg`} alt="" />
        {!collapsed && <span><strong>SARS</strong><small>Ambulance dispatch</small></span>}
      </Link>
      <nav className="app-navigation" aria-label="Main navigation">
        {links.map(({ label, path, icon: Icon }) => (
          <NavLink key={path} to={path} end={path === '/'} onClick={onNavigate}
            className="app-nav-link" aria-label={label} title={collapsed ? label : undefined}>
            <Icon fontSize="small" />
            {!collapsed && <span>{label}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="app-sidebar-footer">
        <button type="button" className="shell-button" onClick={onToggle} aria-label={toggleLabel} title={toggleLabel}>
          <ToggleIcon fontSize="small" />
          {!collapsed && (desktop ? 'Collapse' : 'Close')}
        </button>
      </div>
    </aside>
  );
}
