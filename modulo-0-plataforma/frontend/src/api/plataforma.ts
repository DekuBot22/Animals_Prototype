// Feature M0-001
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
