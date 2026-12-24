import axios from "axios";
import { createBackendWakeup, installBackendRecovery } from './backendWakeup.js';

const baseURL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const api = axios.create({ baseURL });
const healthClient = axios.create({ baseURL });

export const backendWakeup = createBackendWakeup(async ({ signal, timeout }) => {
  const response = await healthClient.get('/health', {
    signal, timeout, validateStatus: status => status === 200 || status === 404,
  });
  // 404 supports a rolling deployment: older Express backend has no /health yet.
  if (response.status !== 404 && response.data?.service !== 'pixelalbum-api') throw new Error('Backend not ready');
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("adminToken");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

installBackendRecovery(api, backendWakeup);

export default api;
