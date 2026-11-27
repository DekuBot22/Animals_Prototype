/// <reference types="vitest/config" />
// Feature M0-001
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { crearProxy } from './vite.proxy';

// En desarrollo, /api, /admin y /auth van al backend de M0 (puerto 3000): el navegador ve un
// solo origen, así la cookie de sesión vet_sso viaja sin CORS.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const backend = env.BACKEND_URL || 'http://localhost:3000';

  return {
    plugins: [react()],
    server: {
      port: 5170,
      strictPort: true,
      proxy: crearProxy(backend),
    },
    preview: { port: 5170, proxy: crearProxy(backend) },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      css: { modules: { classNameStrategy: 'non-scoped' } },
    },
  };
});
