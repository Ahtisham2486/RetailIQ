import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development, any request to /api is forwarded to the backend.
// The browser thinks it is talking to one server, so no CORS setup is needed.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:5000' } },
});
