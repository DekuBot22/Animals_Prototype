/// <reference types="vite/client" />
// Feature M0-001

interface ImportMetaEnv {
  // Prefijo opcional de las llamadas al backend. Por defecto vacío: mismo origen (proxy de Vite).
  readonly VITE_API_BASE_URL?: string;
}
