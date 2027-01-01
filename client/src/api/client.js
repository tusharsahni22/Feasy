import axios from 'axios';
import { safeStorage } from '../lib/safeStorage.js';

// In dev VITE_API_URL is blank → "/api" is proxied to the Express server.
const base = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

const api = axios.create({ baseURL: `${base}/api`, timeout: 20000 });

// Attach auth token from localStorage if present
api.interceptors.request.use((config) => {
  const token = safeStorage.get('feasy_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Normalise errors so callers get a clean message string + status.
// - 401 (expired/invalid session, not a failed login attempt): clear the
//   token and redirect to the login screen instead of leaving stale UI.
// - Offline / timeout / network errors never delete the token: a valid
//   session must survive a connectivity blip.
api.interceptors.response.use(
  (res) => res,
  async (err) => {
    // Auto-retry transient gateway/network failures on safe GETs only
    // (e.g. 502 during a deploy restart) — never retry writes.
    const cfg = err.config || {};
    const transient = !err.response || [502, 503, 504].includes(err.response.status);
    if (transient && (cfg.method || 'get').toLowerCase() === 'get' && (cfg.__retry || 0) < 2) {
      cfg.__retry = (cfg.__retry || 0) + 1;
      await new Promise((r) => setTimeout(r, 600 * cfg.__retry));
      return api(cfg);
    }
    const status = err.response?.status;
    const url = err.config?.url || '';
    const isLoginAttempt = url.includes('/auth/login') || url.includes('/member/login');
    if (status === 401 && !isLoginAttempt) {
      safeStorage.remove('feasy_token');
      const host = window.location.hostname;
      const loginPath = host.split('.')[0].endsWith('-admin') || host.split('.')[0] === 'admin' ? '/' : '/login';
      if (window.location.pathname !== loginPath) {
        window.location.assign(loginPath);
      }
    }
    let message = err.response?.data?.message || err.message || 'Request failed';
    if (!err.response) {
      message = err.code === 'ECONNABORTED'
        ? 'Request timed out — check your connection and retry'
        : 'Network error — you appear to be offline. Your session is kept; retry when connected.';
    }
    const normalized = new Error(message);
    normalized.status = status;
    normalized.code = err.code;
    return Promise.reject(normalized);
  }
);

export default api;
