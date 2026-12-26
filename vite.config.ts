import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'app',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    // three.js alone is larger than the default 500 kB warning. Files are served from this computer.
    chunkSizeWarningLimit: 1600,
  },
});
