import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Erlaubt zusätzliche Preview-Hosts ausschließlich über die exakte
// __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS-Umgebungsvariable (kein Wildcard).
// Vite hängt den Wert selbst nur als einen Eintrag an, daher wird die Liste
// hier kommagetrennt in einzelne exakte Hosts zerlegt.
const previewHosts = (process.env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS ?? '')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean);

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: previewHosts,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
