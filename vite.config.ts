import { defineConfig } from 'vite';

// relative base so the build works from any sub-path (e.g. GitHub Pages /<repo>/)
export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  server: { port: 5181, strictPort: true },
});
