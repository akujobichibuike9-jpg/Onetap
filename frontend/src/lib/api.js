import axios from 'axios';

// On Vercel, /api is rewritten to the backend (see vercel.json). Override with VITE_API_URL if needed.
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 60000,
  headers: { 'Content-Type': 'application/json' }
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !err.config?.url?.includes('/auth/')) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      const p = window.location.pathname;
      if (!['/', '/login', '/signup', '/welcome', '/forgot'].includes(p)) window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

/** The error message a person should see. */
export const errMsg = (e, fallback = 'Something went wrong. Please try again.') =>
  e?.response?.data?.error || e?.response?.data?.message || (e?.code === 'ECONNABORTED' ? 'That took too long. Check your connection.' : fallback);

export default api;
