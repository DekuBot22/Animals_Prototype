/// <reference types="vite/client" />
// Feature BASE

interface ImportMetaEnv {
  // Prefijo opcional de las llamadas al backend de M1. Por defecto vacío: mismo origen (proxy de Vite).
  readonly VITE_API_BASE_URL?: string;
  // URL del backend de M0 (inicio de sesión único, sedes y clínica). Por defecto http://localhost:3000.
  readonly VITE_PLATAFORMA_URL?: string;
}
