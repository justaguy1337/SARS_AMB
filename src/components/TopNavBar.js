import { useEffect, useState } from 'react';
import { Alert, Dialog, DialogContent, DialogTitle, List, ListItemButton, ListItemIcon, ListItemText, Snackbar, TextField } from '@mui/material';
import { DarkModeOutlined, LightModeOutlined, LogoutOutlined, Menu, Search } from '@mui/icons-material';
import { Link } from 'react-router-dom';
import { roleLabels } from './Sidebar';
import { accountError, useAuth } from '../services/auth';

export default function TopNavBar({ title, links, account, mode, onToggleMode, onMenuClick }) {
  const { signOut } = useAuth();
  const [error, setError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const matches = links.filter(({ label }) => label.toLowerCase().includes(query.trim().toLowerCase()));
  const themeLabel = mode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';

  useEffect(() => {
    const handleShortcut = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setQuery('');
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  async function logout() {
    setSigningOut(true);
    try {
      await signOut();
    } catch (failure) {
      setError(accountError(failure));
      setSigningOut(false);
    }
  }

  return (
    <header className="app-topbar">
      <div className="app-topbar-inner">
        <div className="app-topbar-title">
          {onMenuClick && (
            <button className="shell-button shell-icon" type="button" aria-label="Open navigation" onClick={onMenuClick}>
              <Menu fontSize="small" />
            </button>
          )}
          <div><span>SARS</span><h1>{title}</h1></div>
        </div>
        <div className="app-topbar-actions">
          <button className="shell-button shell-search" type="button" aria-label="Search pages" onClick={() => {
            setQuery('');
            setSearchOpen(true);
          }}>
            <Search fontSize="small" /><span>Search pages</span><kbd>Ctrl K</kbd>
          </button>
          <button className="shell-button shell-icon" type="button" aria-label={themeLabel} title={themeLabel} onClick={onToggleMode}>
            {mode === 'dark' ? <LightModeOutlined fontSize="small" /> : <DarkModeOutlined fontSize="small" />}
          </button>
          <Link to="/settings" className="app-role-badge" title={account.name}>{roleLabels[account.role]}</Link>
          <button className="shell-button shell-icon" type="button" aria-label="Sign out" title="Sign out" onClick={logout} disabled={signingOut}>
            <LogoutOutlined fontSize="small" />
          </button>
        </div>
      </div>
      <Dialog open={searchOpen} onClose={() => setSearchOpen(false)} fullWidth maxWidth="xs" aria-labelledby="search-pages-title">
        <DialogTitle id="search-pages-title">Search pages</DialogTitle>
        <DialogContent>
          <TextField autoFocus fullWidth size="small" label="Page name" value={query}
            onChange={(event) => setQuery(event.target.value)} sx={{ mt: 1 }} />
          <List aria-label="Matching pages">
            {matches.map(({ label, path, icon: Icon }) => (
              <ListItemButton key={path} component={Link} to={path} onClick={() => setSearchOpen(false)}>
                <ListItemIcon><Icon fontSize="small" /></ListItemIcon>
                <ListItemText primary={label} />
              </ListItemButton>
            ))}
            {matches.length === 0 && <ListItemText primary="No matching pages" />}
          </List>
        </DialogContent>
      </Dialog>
      <Snackbar open={Boolean(error)} onClose={() => setError('')} autoHideDuration={6000}>
        <Alert severity="error" onClose={() => setError('')}>{error}</Alert>
      </Snackbar>
    </header>
  );
}
