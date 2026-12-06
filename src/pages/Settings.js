import React, { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  Box,
  Grid,
  Paper,
  Typography,
  Button,
  Switch,
  FormControlLabel,
  Divider,
  Card,
  CardContent,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Avatar,
  Tabs,
  Tab,
} from '@mui/material';
import {
  Person,
  Notifications,
  Palette,
  Save,
} from '@mui/icons-material';

import { useAuth } from '../services/auth';
import { roleLabels } from '../components/Sidebar';

const Settings = () => {
  const { account } = useAuth();
  const { themePreference, onThemeChange } = useOutletContext();
  const [activeTab, setActiveTab] = useState(0);
  const [settings, setSettings] = useState({
    emailNotifications: true,
    smsNotifications: true,
    pushNotifications: true,
    criticalAlerts: true,
    highPriorityAlerts: true,
    mediumPriorityAlerts: false,
    language: 'en',
    timezone: 'Asia/Kolkata',
    mapStyle: 'standard',
  });

  const handleChange = (field, value) => {
    setSettings({ ...settings, [field]: value });
  };

  const handleSave = () => {
    alert('Settings saved successfully!');
  };

  const TabPanel = ({ children, value, index }) => (
    <Box hidden={value !== index} sx={{ py: 3 }}>
      {value === index && children}
    </Box>
  );

  return (
    <Box sx={{ minWidth: 0 }}>
        <Box sx={{ mb: 3 }}>
          <Typography variant="h4" fontWeight="bold" color="text.primary">
            Settings
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Manage your account and application preferences
          </Typography>
        </Box>

        <Paper elevation={0} sx={{ border: '1px solid var(--app-border)' }}>
          <Tabs
            value={activeTab}
            onChange={(e, newValue) => setActiveTab(newValue)}
            sx={{ borderBottom: '1px solid var(--app-border)', px: 2 }}
          >
            <Tab icon={<Person />} iconPosition="start" label="Profile" />
            <Tab icon={<Notifications />} iconPosition="start" label="Notifications" />
            <Tab icon={<Palette />} iconPosition="start" label="Preferences" />
          </Tabs>

          {/* Profile Tab */}
          <TabPanel value={activeTab} index={0}>
            <Box sx={{ px: 3 }}>
              <Box display="flex" alignItems="center" mb={3}>
                <Avatar sx={{ width: 56, height: 56 }}><Person /></Avatar>
                <Box ml={2}>
                  <Typography variant="h6">{account.name}</Typography>
                  <Typography color="text.secondary">{account.email}</Typography>
                </Box>
              </Box>
              <Typography variant="subtitle2">Account role</Typography>
              <Typography color="text.secondary">{roleLabels[account.role]}</Typography>
            </Box>
          </TabPanel>

          {/* Notifications Tab */}
          <TabPanel value={activeTab} index={1}>
            <Box sx={{ px: 3 }}>
              <Typography variant="h6" fontWeight={600} gutterBottom>
                Notification Channels
              </Typography>
              <Typography variant="body2" color="text.secondary" mb={3}>
                Choose how you want to receive notifications
              </Typography>

              <Grid container spacing={2}>
                <Grid size={{ xs: 12 }}>
                  <Card variant="outlined">
                    <CardContent>
                      <Box display="flex" justifyContent="space-between" alignItems="center">
                        <Box>
                          <Typography variant="body1" fontWeight={500}>
                            Email Notifications
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            Receive updates via email
                          </Typography>
                        </Box>
                        <Switch
                          checked={settings.emailNotifications}
                          onChange={(e) => handleChange('emailNotifications', e.target.checked)}
                        />
                      </Box>
                    </CardContent>
                  </Card>
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <Card variant="outlined">
                    <CardContent>
                      <Box display="flex" justifyContent="space-between" alignItems="center">
                        <Box>
                          <Typography variant="body1" fontWeight={500}>
                            SMS Notifications
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            Receive alerts via SMS
                          </Typography>
                        </Box>
                        <Switch
                          checked={settings.smsNotifications}
                          onChange={(e) => handleChange('smsNotifications', e.target.checked)}
                        />
                      </Box>
                    </CardContent>
                  </Card>
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <Card variant="outlined">
                    <CardContent>
                      <Box display="flex" justifyContent="space-between" alignItems="center">
                        <Box>
                          <Typography variant="body1" fontWeight={500}>
                            Push Notifications
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            Get push notifications in browser
                          </Typography>
                        </Box>
                        <Switch
                          checked={settings.pushNotifications}
                          onChange={(e) => handleChange('pushNotifications', e.target.checked)}
                        />
                      </Box>
                    </CardContent>
                  </Card>
                </Grid>
              </Grid>

              <Typography variant="h6" fontWeight={600} gutterBottom sx={{ mt: 4 }}>
                Alert Preferences
              </Typography>
              <Typography variant="body2" color="text.secondary" mb={3}>
                Select which priority levels trigger notifications
              </Typography>

              <Grid container spacing={2}>
                <Grid size={{ xs: 12 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={settings.criticalAlerts}
                        onChange={(e) => handleChange('criticalAlerts', e.target.checked)}
                      />
                    }
                    label={
                      <Box>
                        <Typography variant="body1">Critical Priority Alerts</Typography>
                        <Typography variant="caption" color="text.secondary">
                          Always notify for critical emergencies
                        </Typography>
                      </Box>
                    }
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={settings.highPriorityAlerts}
                        onChange={(e) => handleChange('highPriorityAlerts', e.target.checked)}
                      />
                    }
                    label={
                      <Box>
                        <Typography variant="body1">High Priority Alerts</Typography>
                        <Typography variant="caption" color="text.secondary">
                          Notify for high priority emergencies
                        </Typography>
                      </Box>
                    }
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={settings.mediumPriorityAlerts}
                        onChange={(e) => handleChange('mediumPriorityAlerts', e.target.checked)}
                      />
                    }
                    label={
                      <Box>
                        <Typography variant="body1">Medium Priority Alerts</Typography>
                        <Typography variant="caption" color="text.secondary">
                          Notify for medium priority emergencies
                        </Typography>
                      </Box>
                    }
                  />
                </Grid>
              </Grid>
            </Box>
          </TabPanel>

          {/* Preferences Tab */}
          <TabPanel value={activeTab} index={2}>
            <Box sx={{ px: 3 }}>
              <Typography variant="h6" fontWeight={600} gutterBottom>
                Application Preferences
              </Typography>
              <Typography variant="body2" color="text.secondary" mb={3}>
                Customize your application experience
              </Typography>

              <Grid container spacing={3}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <FormControl fullWidth>
                    <InputLabel>Language</InputLabel>
                    <Select
                      value={settings.language}
                      label="Language"
                      onChange={(e) => handleChange('language', e.target.value)}
                    >
                      <MenuItem value="en">English</MenuItem>
                      <MenuItem value="hi">हिन्दी (Hindi)</MenuItem>
                      <MenuItem value="es">Español (Spanish)</MenuItem>
                      <MenuItem value="fr">Français (French)</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <FormControl fullWidth>
                    <InputLabel>Timezone</InputLabel>
                    <Select
                      value={settings.timezone}
                      label="Timezone"
                      onChange={(e) => handleChange('timezone', e.target.value)}
                    >
                      <MenuItem value="Asia/Kolkata">Asia/Kolkata (IST)</MenuItem>
                      <MenuItem value="America/New_York">America/New York (EST)</MenuItem>
                      <MenuItem value="Europe/London">Europe/London (GMT)</MenuItem>
                      <MenuItem value="Asia/Tokyo">Asia/Tokyo (JST)</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <FormControl fullWidth>
                    <InputLabel id="theme-label">Theme</InputLabel>
                    <Select
                      labelId="theme-label"
                      value={themePreference}
                      label="Theme"
                      onChange={(e) => onThemeChange(e.target.value)}
                    >
                      <MenuItem value="light">Light</MenuItem>
                      <MenuItem value="dark">Dark</MenuItem>
                      <MenuItem value="auto">Auto (System)</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <FormControl fullWidth>
                    <InputLabel>Map Style</InputLabel>
                    <Select
                      value={settings.mapStyle}
                      label="Map Style"
                      onChange={(e) => handleChange('mapStyle', e.target.value)}
                    >
                      <MenuItem value="standard">Standard</MenuItem>
                      <MenuItem value="satellite">Satellite</MenuItem>
                      <MenuItem value="hybrid">Hybrid</MenuItem>
                      <MenuItem value="terrain">Terrain</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
              </Grid>

              <Typography variant="h6" fontWeight={600} gutterBottom sx={{ mt: 4 }}>
                Data & Privacy
              </Typography>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12 }}>
                  <Card variant="outlined">
                    <CardContent>
                      <Typography variant="body1" fontWeight={500} gutterBottom>
                        Data Usage
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block" mb={2}>
                        Manage how your data is used and stored
                      </Typography>
                      <Button variant="outlined" size="small" sx={{ mr: 1 }}>
                        Download My Data
                      </Button>
                      <Button variant="outlined" size="small" color="error">
                        Delete Account
                      </Button>
                    </CardContent>
                  </Card>
                </Grid>
              </Grid>
            </Box>
          </TabPanel>

          <Divider />
          <Box sx={{ p: 3, display: 'flex', justifyContent: 'flex-end', bgcolor: 'var(--app-raised)' }}>
            <Button variant="outlined" sx={{ mr: 2 }}>
              Cancel
            </Button>
            <Button variant="contained" startIcon={<Save />} onClick={handleSave}>
              Save Changes
            </Button>
          </Box>
        </Paper>
    </Box>
  );
};

export default Settings;
