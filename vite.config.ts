import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json';

const isWebBuild = process.env.JSVIEW_WEB_BUILD === '1';

export default defineConfig({
  plugins: [react()],
  base: isWebBuild ? '/' : './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: isWebBuild ? 'dist-web' : 'dist',
    emptyOutDir: true,
  },
});
