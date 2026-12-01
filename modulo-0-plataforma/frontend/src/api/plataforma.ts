// Feature M0-001
// Feature M0-005
// Servicio S-M0-01 (M0-005) que la barra superior de cada app usa: GET /api/clinica.
import { peticion } from './http';

export interface DatosClinica {
  clinicaId: string;
  nombreComercial: string;
  razonSocial: string;
  nit: string;
  zonaHoraria: string;
  plan: string;
}

export function consultarClinicaActual(): Promise<DatosClinica> {
  return peticion<DatosClinica>('/api/clinica');
}

// Feature M0-005
// GET /api/sedes (S-M0-01): las sedes de la clínica del usuario. `telefono` es string o null.
export interface SedePlataforma {
  sedeId: string;
  nombre: string;
  ciudad: string;
  direccion: string;
  telefono: string | null;
  activa: boolean;
}

export function consultarSedesActivas(): Promise<{ items: SedePlataforma[] }> {
  return peticion<{ items: SedePlataforma[] }>('/api/sedes', { consulta: { activa: true } });
}
