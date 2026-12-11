import axios from 'axios';

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1',
  // Allow enough headroom for Render free-tier cold starts (~30-60s).
  timeout: 65_000,
});
