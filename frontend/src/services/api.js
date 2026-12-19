import axios from 'axios';

function resolveApiBaseUrl() {
  const raw = (import.meta.env.VITE_API_BASE_URL || '/api').trim().replace(/\/+$/, '');
  if (raw.startsWith('/') || raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw.endsWith('/api') ? raw : `${raw}/api`;
  }
  // Supports Render Blueprint `fromService` `property: host` (e.g. relay-api.onrender.com)
  return `https://${raw}/api`;
}

const API_BASE_URL = resolveApiBaseUrl();

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 65000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function setAuthToken(token) {
  if (token) {
    apiClient.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete apiClient.defaults.headers.common.Authorization;
  }
}

apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const isTimeout = error?.code === 'ECONNABORTED';
    const serverMessage = isTimeout
      ? 'Request timed out while waiting for the server. On free-tier hosting, cold starts can take up to 50s—please try again.'
      : error?.response?.data?.error?.message ||
        error?.message ||
        'An unexpected error occurred';
    const enriched = new Error(serverMessage);
    enriched.status = error?.response?.status;
    enriched.code = error?.response?.data?.error?.code || error?.code;
    enriched.details = error?.response?.data?.error?.details;
    return Promise.reject(enriched);
  }
);

export const authApi = {
  register: (body) => apiClient.post('/auth/register', body),
  login: (body) => apiClient.post('/auth/login', body),
  me: () => apiClient.get('/auth/me'),
  updateProfile: (body) => apiClient.patch('/auth/me', body),
  changePassword: (body) => apiClient.patch('/auth/password', body),
  logout: () => apiClient.post('/auth/logout'),
};

export const projectsApi = {
  list: () => apiClient.get('/projects'),
  get: (projectId) => apiClient.get(`/projects/${projectId}`),
  create: (body) => apiClient.post('/projects', body),
  update: (projectId, body) => apiClient.patch(`/projects/${projectId}`, body),
  remove: (projectId) => apiClient.delete(`/projects/${projectId}`),
};

export const keysApi = {
  list: (projectId) => apiClient.get(`/projects/${projectId}/keys`),
  create: (projectId, body) => apiClient.post(`/projects/${projectId}/keys`, body),
  regenerate: (projectId, keyId) =>
    apiClient.post(`/projects/${projectId}/keys/${keyId}/regenerate`),
  revoke: (projectId, keyId) => apiClient.delete(`/projects/${projectId}/keys/${keyId}`),
};

export const eventsApi = {
  list: (projectId, params) => apiClient.get(`/projects/${projectId}/events`, { params }),
  get: (projectId, eventId) => apiClient.get(`/projects/${projectId}/events/${eventId}`),
  ingestWithApiKey: (apiKey, body, idempotencyKey) =>
    axios
      .post(`${API_BASE_URL}/v1/events`, body, {
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
      })
      .then((res) => res.data),
};

export const endpointsApi = {
  list: (projectId) => apiClient.get(`/projects/${projectId}/endpoints`),
  get: (endpointId) => apiClient.get(`/endpoints/${endpointId}`),
  create: (projectId, body) => apiClient.post(`/projects/${projectId}/endpoints`, body),
  update: (endpointId, body) => apiClient.patch(`/endpoints/${endpointId}`, body),
  remove: (endpointId) => apiClient.delete(`/endpoints/${endpointId}`),
  test: (endpointId) => apiClient.post(`/endpoints/${endpointId}/test`),
  listSubscriptions: (endpointId) => apiClient.get(`/endpoints/${endpointId}/subscriptions`),
  addSubscription: (endpointId, body) =>
    apiClient.post(`/endpoints/${endpointId}/subscriptions`, body),
  removeSubscription: (subscriptionId) => apiClient.delete(`/subscriptions/${subscriptionId}`),
};

export const deliveriesApi = {
  list: (projectId, params) => apiClient.get(`/projects/${projectId}/deliveries`, { params }),
  get: (deliveryId) => apiClient.get(`/deliveries/${deliveryId}`),
  retry: (deliveryId) => apiClient.post(`/deliveries/${deliveryId}/retry`),
  analytics: (projectId, params) => apiClient.get(`/projects/${projectId}/analytics`, { params }),
};

export const aiApi = {
  ask: (projectId, body) => apiClient.post(`/projects/${projectId}/ai/ask`, body),
  sync: (projectId) => apiClient.post(`/projects/${projectId}/ai/sync`),
};
