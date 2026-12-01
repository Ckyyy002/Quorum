import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { tsconfigPaths: true },
  server: {
    // Same-origin in dev: the httpOnly refresh cookie works without CORS.
    proxy: {
      '/api': 'http://localhost:3000',
      // US-11: the live task board (Socket.IO upgrades to a WebSocket through the same proxy).
      '/socket.io': { target: 'http://localhost:3000', ws: true },
    },
  },
});
