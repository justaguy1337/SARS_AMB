import { act, fireEvent, render, screen, waitFor, waitForElementToBeRemoved, within } from '@testing-library/react';
import App from './App';
import OperationsMap from './components/OperationsMap';
import { ambulanceAPI, authAPI, dispatchAPI, emergencyAPI } from './services/api';
import { getRoadRoute } from './services/tomtom';

jest.mock('./components/OperationsMap', () => jest.fn(() => null));
jest.mock('./services/tomtom', () => ({ ...jest.requireActual('./services/tomtom'), getRoadRoute: jest.fn() }));

jest.mock('./services/api', () => ({
  ...jest.requireActual('./services/api'),
  authAPI: { me: jest.fn(), register: jest.fn(), login: jest.fn(), logout: jest.fn() },
  ambulanceAPI: { getAllAmbulances: jest.fn() },
  emergencyAPI: { list: jest.fn() },
  dispatchAPI: { createDispatch: jest.fn(), getDispatchById: jest.fn(), getNotification: jest.fn(), retryNotification: jest.fn() },
}));

const admin = { id: 1, name: 'Test Admin', email: 'admin@example.test', role: 'admin' };
const driver = { id: 2, name: 'Test Driver', email: 'driver@example.test', role: 'driver' };

beforeEach(() => {
  window.history.replaceState({}, '', '/');
  window.localStorage.clear();
  jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
  global.fetch = jest.fn().mockResolvedValue({ json: async () => ({}) });
  ambulanceAPI.getAllAmbulances.mockReset().mockResolvedValue([]);
  dispatchAPI.getDispatchById.mockReset();
  dispatchAPI.createDispatch.mockReset();
  dispatchAPI.getNotification.mockReset().mockResolvedValue(null);
  dispatchAPI.retryNotification.mockReset();
  emergencyAPI.list.mockReset().mockResolvedValue([]);
  getRoadRoute.mockReset();
  authAPI.me.mockReset().mockResolvedValue(admin);
  authAPI.register.mockReset();
  authAPI.logout.mockReset().mockResolvedValue();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  delete global.fetch;
});

async function renderApp() {
  const view = render(<App />);
  await waitForElementToBeRemoved(() => [
    ...screen.queryAllByRole('progressbar'),
    ...screen.queryAllByText('Loading traffic information…'),
  ]);
  return view;
}

test('renders the dashboard and opens a page through the shared search', async () => {
  await renderApp();
  expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'New Emergency' })).toHaveAttribute('href', '/active-emergencies');

  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  const search = await screen.findByRole('dialog', { name: 'Search pages' });
  fireEvent.change(within(search).getByRole('textbox', { name: 'Page name' }), { target: { value: 'Settings' } });
  expect(within(search).queryByRole('link', { name: 'Help' })).not.toBeInTheDocument();
  fireEvent.click(within(search).getByRole('link', { name: 'Settings' }));
  expect(window.location.pathname).toBe('/settings');
});

test('retains the selected color theme across a remount', async () => {
  const { unmount } = await renderApp();
  fireEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }));
  expect(window.localStorage.getItem('sars-theme')).toBe('light');

  unmount();
  await renderApp();
  expect(screen.getByRole('button', { name: 'Switch to dark theme' })).toBeInTheDocument();
});

test('opens mobile navigation and follows a link', async () => {
  await renderApp();
  expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
  const navigation = await screen.findByRole('navigation', { name: 'Main navigation' });
  fireEvent.click(within(navigation).getByRole('link', { name: 'Help' }));
  expect(window.location.pathname).toBe('/help');
  expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument();
});

test('applies Settings theme changes to the page and syncs the header toggle', async () => {
  window.history.replaceState({}, '', '/settings');
  const themeColor = document.createElement('meta');
  themeColor.name = 'theme-color';
  document.head.append(themeColor);
  try {
    await renderApp();
    fireEvent.click(screen.getByRole('tab', { name: 'Preferences' }));

    expect(themeColor.content).toBe('#050505');
    fireEvent.mouseDown(screen.getByRole('combobox', { name: /^Theme/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'Light' }));

    expect(themeColor.content).toBe('#f5f6f8');
    expect(window.localStorage.getItem('sars-theme')).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(screen.getByRole('combobox', { name: /^Theme/ })).toHaveTextContent('Dark');
    expect(themeColor.content).toBe('#050505');
  } finally {
    themeColor.remove();
  }
});

test('uses the same pickup ETA in tracking and the dashboard fleet table', async () => {
  const location = { latitude: 28.61, longitude: 77.21, address: 'Test pickup' };
  const journey = {
    dispatch_id: 'DSP-TEST', destination_address: 'Test pickup', status: 'en_route', progress: 0.5,
    current_location: location, seconds_remaining: 30, distance_remaining_meters: 400, next_route_point_index: 2,
  };
  ambulanceAPI.getAllAmbulances.mockResolvedValue([{ id: 'AMB-TEST', status: 'en_route', current_location: location, journey }]);
  dispatchAPI.getDispatchById.mockResolvedValue({
    ...journey, ambulance_id: 'AMB-TEST', seconds_remaining: 60,
    route: { coordinates: [[77.20, 28.60], [77.205, 28.605], [77.22, 28.62]] },
  });
  window.history.replaceState({}, '', '/live-tracking/DSP-TEST');
  await renderApp();
  expect(await screen.findByText('0:30')).toBeInTheDocument();
  expect(OperationsMap.mock.calls.at(-1)[0].routes[0].coordinates).toEqual([[77.21, 28.61], [77.22, 28.62]]);

  fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
  fireEvent.click(await screen.findByRole('link', { name: 'Dashboard' }));
  await waitFor(() => expect(within(screen.getByRole('table', { name: 'Dashboard ambulances' })).getByText('0:30')).toBeInTheDocument());
});

test.each(['completed', 'en_route', 'at_scene'])('hides dispatch actions for a %s emergency', async (status) => {
  emergencyAPI.list.mockResolvedValue([{
    id: 'EMG-TEST', status, type: 'Medical Emergency', priority: 'high', description: 'Test incident',
    location: { address: 'Test pickup' }, timeReported: '2026-01-01T12:00:00Z',
  }]);
  window.history.replaceState({}, '', '/active-emergencies');
  await renderApp();

  const row = await screen.findByRole('row', { name: /EMG-TEST/ });
  expect(within(row).queryByTitle('Assign ambulance')).not.toBeInTheDocument();
  fireEvent.click(within(row).getByTitle('View Details'));
  await screen.findByRole('heading', { name: 'Emergency Detail' });
  expect(screen.queryByRole('button', { name: 'Dispatch', exact: true })).not.toBeInTheDocument();
  expect(screen.queryByText('This emergency is awaiting dispatch.')).not.toBeInTheDocument();
});

test('opens ambulance selection from the details of an awaiting emergency', async () => {
  const id = 'EMG-61b8258d-18fc-471c-b509-be18b60acc33';
  emergencyAPI.list.mockResolvedValue([{
    id, status: 'awaiting_dispatch', type: 'Medical Emergency', priority: 'high', description: 'Test incident',
    location: { address: 'Test pickup', latitude: 28.61, longitude: 77.21 }, timeReported: '2026-01-01T12:00:00Z',
  }]);
  window.history.replaceState({}, '', '/active-emergencies');
  await renderApp();

  const row = await screen.findByRole('row', { name: /EMG-61B8258D/ });
  expect(within(row).getByText('EMG-61B8258D', { exact: true })).toHaveAttribute('title', id);
  expect(within(row).getByTitle('Assign ambulance')).toBeInTheDocument();
  fireEvent.click(within(row).getByTitle('View Details'));
  expect(await screen.findByText(`ID: ${id}`)).toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Dispatch', exact: true }));
  expect(window.location.pathname).toBe('/track');
  expect(window.history.state.usr.emergencyData.id).toBe(id);
  expect(await screen.findByText('No ambulances with a known location are currently available.')).toBeInTheDocument();
});

test('automatically dispatches the chosen ambulance after five seconds', async () => {
  jest.useFakeTimers();
  const location = { latitude: 28.61, longitude: 77.21, address: 'Test pickup' };
  ambulanceAPI.getAllAmbulances.mockResolvedValue([{
    id: 'AMB-TEST', status: 'available', current_location: location, driver: { phone: '+15555550100' },
  }]);
  getRoadRoute.mockResolvedValue({ coordinates: [[77.21, 28.61], [77.22, 28.62]], duration_seconds: 60, distance_meters: 500 });
  dispatchAPI.createDispatch.mockResolvedValue({ dispatch_id: 'DSP-TEST' });
  dispatchAPI.getDispatchById.mockResolvedValue({ dispatch_id: 'DSP-TEST' });
  window.history.replaceState({ usr: { emergencyData: { id: 'EMG-TEST', location, description: 'Demo incident' } } }, '', '/track');
  render(<App />);
  expect(await screen.findByRole('button', { name: 'Cancel auto-dispatch (5s)' })).toBeInTheDocument();

  for (let second = 0; second < 4; second += 1) {
    await act(async () => jest.advanceTimersByTime(1000));
  }
  expect(dispatchAPI.createDispatch).not.toHaveBeenCalled();
  await act(async () => jest.advanceTimersByTime(1000));
  expect(dispatchAPI.createDispatch).toHaveBeenCalledTimes(1);
  expect(dispatchAPI.createDispatch).toHaveBeenCalledWith(expect.objectContaining({ ambulance_id: 'AMB-TEST' }));
});

test('loads saved Twilio delivery status and retries only the notification', async () => {
  window.history.replaceState({}, '', '/live-tracking/DSP-TEST');
  dispatchAPI.getDispatchById.mockResolvedValue({ dispatch_id: 'DSP-TEST' });
  const failed = { attempt_id: 'failed-attempt', status: 'undelivered', error_code: '63015' };
  dispatchAPI.getNotification.mockResolvedValue(failed);
  dispatchAPI.retryNotification.mockResolvedValue({ attempt_id: 'new-attempt', status: 'pending' });
  await renderApp();
  const retry = await screen.findByRole('button', { name: 'Retry WhatsApp' });
  expect(screen.getByText(/Twilio error 63015/)).toBeInTheDocument();
  fireEvent.click(retry);
  expect(await screen.findByText(/queued for submission/)).toBeInTheDocument();
  expect(dispatchAPI.retryNotification).toHaveBeenCalledWith('DSP-TEST', 'failed-attempt');
  expect(dispatchAPI.createDispatch).not.toHaveBeenCalled();
});

test('uses the signed-in driver role for route access and navigation', async () => {
  authAPI.me.mockResolvedValue(driver);
  window.history.replaceState({}, '', '/analytics');
  await renderApp();
  const openNavigation = await screen.findByRole('button', { name: 'Open navigation' });
  expect(window.location.pathname).toBe('/');
  expect(screen.queryByRole('link', { name: 'New Emergency' })).not.toBeInTheDocument();
  fireEvent.click(openNavigation);
  const navigation = await screen.findByRole('navigation', { name: 'Main navigation' });
  expect(within(navigation).getByRole('link', { name: 'Dispatch Tracking' })).toBeInTheDocument();
  expect(within(navigation).queryByRole('link', { name: 'Analytics' })).not.toBeInTheDocument();
});

test('creates an account with the chosen role, then signs out', async () => {
  authAPI.me.mockRejectedValue({ response: { status: 401 } });
  authAPI.register.mockResolvedValue(driver);
  window.history.replaceState({}, '', '/create-account');
  render(<App />);

  fireEvent.change(await screen.findByRole('textbox', { name: 'Full name' }), { target: { value: 'Test Driver' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: driver.email } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'long-test-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue to roles' }));
  fireEvent.click(screen.getByRole('radio', { name: /Dispatcher/ }));
  expect(screen.getByLabelText(/^Role setup code/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: /Driver/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  expect(authAPI.register).toHaveBeenCalledWith(expect.objectContaining({ email: driver.email, role: 'driver' }));
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(await screen.findByRole('heading', { name: 'Sign in to SARS' })).toBeInTheDocument();
});
