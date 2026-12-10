/// <reference types="vitest/config" />
// Feature BASE
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { crearProxy } from './vite.proxy';

// En desarrollo, /api y /admin van al backend de M2 (puerto 3002): el navegador ve un solo origen.
// M2 no tiene login propio: las llamadas a M0 (inicio de sesión único, sedes y clínica) van
// directo a `VITE_PLATAFORMA_URL` (CORS de M0 ya permite el origen de esta app).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const backend = env.BACKEND_URL || 'http://localhost:3002';

  return {
    plugins: [react()],
    server: {
      port: 5172,
      strictPort: true,
      proxy: crearProxy(backend),
    },
    preview: { port: 5172, proxy: crearProxy(backend) },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      css: { modules: { classNameStrategy: 'non-scoped' } },
    },
  };
});
