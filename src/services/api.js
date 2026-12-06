/**
 * API Service Layer for SARS
 * Handles all backend communication
 */

import axios from 'axios';

const API_BASE_URL = process.env.REACT_APP_API_URL || `http://${window.location.hostname === '127.0.0.1' ? '127.0.0.1' : 'localhost'}:8000/api`;

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const sessionExpiredEvent = 'sars-session-expired';
apiClient.interceptors.response.use(undefined, (error) => {
  if (error.response?.status === 401 && !error.config?.url?.startsWith('/auth/')) {
    window.dispatchEvent(new Event(sessionExpiredEvent));
  }
  return Promise.reject(error);
});

export const authAPI = {
  me: async () => (await apiClient.get('/auth/me', { timeout: 5000 })).data,
  login: async (data) => (await apiClient.post('/auth/login', data)).data,
  register: async (data) => (await apiClient.post('/auth/register', data)).data,
  logout: async () => apiClient.post('/auth/logout'),
  assignDriver: async (email, ambulanceId) => (await apiClient.put('/auth/driver-assignment', { email, ambulance_id: ambulanceId })).data,
};

// Transcription API
export const transcriptionAPI = {
  /**
   * Upload audio file and get transcription with extracted data
   */
  uploadAndTranscribe: async (audioFile) => {
    const formData = new FormData();
    formData.append('audio', audioFile);
    
    const response = await apiClient.post('/transcription/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    
    // Return the data object which contains transcription and extracted_data
    return response.data.data || response.data;
  },
};

// Ambulance API
export const ambulanceAPI = {
  /**
   * Get all available ambulances
   */
  getAllAmbulances: async () => {
    const response = await apiClient.get('/ambulances/', { timeout: 5000 });
    return response.data;
  },

  createAmbulance: async (ambulance) => {
    const response = await apiClient.post('/ambulances/', ambulance);
    return response.data;
  },

  /**
   * Get ambulances by agency
   */
  getByAgency: async (agencyId) => {
    const response = await apiClient.get(`/ambulances/agency/${agencyId}`);
    return response.data;
  },

  /**
   * Update ambulance location
   */
  updateLocation: async (ambulanceId, location) => {
    const response = await apiClient.put(`/ambulances/${ambulanceId}/location`, location);
    return response.data;
  },

  /**
   * Update ambulance status
   */
  updateStatus: async (ambulanceId, status) => {
    const response = await apiClient.put(`/ambulances/${ambulanceId}/status`, { status });
    return response.data;
  },
};

// Dispatch API
export const emergencyAPI = {
  list: async () => (await apiClient.get('/emergencies/', { timeout: 5000 })).data,
  create: async (report) => (await apiClient.post('/emergencies/', report)).data.emergency,
  archive: async (id) => apiClient.delete(`/emergencies/${encodeURIComponent(id)}`),
  importReports: async (reports) => (await apiClient.post('/emergencies/import', reports)).data,
};

export const dispatchAPI = {
  /**
   * Create new dispatch
   */
  createDispatch: async (dispatchData) => {
    const response = await apiClient.post('/dispatch/', dispatchData);
    return response.data;
  },

  /**
   * Get all dispatches
   */
  getAllDispatches: async () => {
    const response = await apiClient.get('/dispatch');
    return response.data;
  },

  /**
   * Get dispatch by ID
   */
  getDispatchById: async (dispatchId) => {
    const response = await apiClient.get(`/dispatch/${dispatchId}`);
    return response.data;
  },

  getNotification: async (id) => (await apiClient.get(`/dispatch/${encodeURIComponent(id)}/notification`, { timeout: 5000 })).data,
  retryNotification: async (id, attemptId) => (await apiClient.post(`/dispatch/${encodeURIComponent(id)}/notification/retry`, { attempt_id: attemptId })).data,

  /**
   * Update dispatch status
   */
  updateStatus: async (dispatchId, status) => {
    const response = await apiClient.put(`/dispatch/${dispatchId}/status`, { status });
    return response.data;
  },
};

// Maps & Routing API
export const mapsAPI = {
  /**
   * Calculate ETA for ambulances to patient location
   */
  calculateETA: async (ambulanceLocations, patientLocation) => {
    const response = await apiClient.post('/maps/calculate-eta', {
      ambulances: ambulanceLocations,
      destination: patientLocation,
    });
    return response.data;
  },

  /**
   * Get optimized route
   */
  getRoute: async (origin, destination) => {
    const response = await apiClient.post('/maps/route', {
      origin,
      destination,
    });
    return response.data;
  },
};

// Agency API
export const agencyAPI = {
  /**
   * Get all agencies
   */
  getAllAgencies: async () => {
    const response = await apiClient.get('/agencies');
    return response.data;
  },

  /**
   * Get agency by ID
   */
  getAgencyById: async (agencyId) => {
    const response = await apiClient.get(`/agencies/${agencyId}`);
    return response.data;
  },
};

// Tracking API (WebSocket alternative using polling)
export const trackingAPI = {
  /**
   * Get real-time locations of all ambulances
   */
  getLiveLocations: async () => {
    const response = await apiClient.get('/tracking/locations');
    return response.data;
  },

  /**
   * Update ambulance location (from mobile app or GPS)
   */
  updateLocation: async (ambulanceId, location) => {
    const response = await apiClient.post('/tracking/update', {
      ambulance_id: ambulanceId,
      ...location,
    });
    return response.data;
  },
};

const api = {
  transcriptionAPI,
  ambulanceAPI,
  dispatchAPI,
  mapsAPI,
  agencyAPI,
  trackingAPI,
};

export default api;
