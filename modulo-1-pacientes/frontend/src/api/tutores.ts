// Feature M1-003
// Cliente de «Tutores»: buscar, registrar y editar en el backend de M1 (`/api/tutores`). No usa la
// sede activa. Las fechas llegan con el offset de la zona de la clínica.
import { peticion } from './http';

export const TIPOS_DE_DOCUMENTO = ['CC', 'CE', 'NIT', 'PASAPORTE', 'PPT'] as const;
export type TipoDeDocumento = (typeof TIPOS_DE_DOCUMENTO)[number];

export interface TutorApi {
  tutorId: string;
  tipoDocumento: TipoDeDocumento;
  numeroDocumento: string;
  nombres: string;
  /** Nulo con NIT: `nombres` es la razón social. */
  apellidos: string | null;
  /** Nombre o razón social. */
  nombre: string;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  aceptaRecordatorios: boolean;
  version: number;
  /** ISO 8601 con el offset de la zona de la clínica. */
  actualizadoEn: string | null;
  /** Mascotas activas (no fallecidas) del tutor; las cuenta M1-004. */
  mascotasActivas: number;
}

export interface PaginaDeTutores {
  items: TutorApi[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

/** Los mismos campos al registrar y al editar (editar agrega `version`). */
export interface CuerpoDeTutor {
  tipoDocumento: TipoDeDocumento;
  numeroDocumento: string;
  nombres: string;
  apellidos?: string;
  email?: string;
  telefono?: string;
  direccion?: string;
  ciudad?: string;
  aceptaRecordatorios: boolean;
}

export const buscarTutores = (q: string, pagina = 1, tamanoPagina = 20) =>
  peticion<PaginaDeTutores>('/api/tutores', { consulta: { q, pagina, tamanoPagina } });

export const registrarTutor = (datos: CuerpoDeTutor) =>
  peticion<{ tutorId: string; version: number }>('/api/tutores', { method: 'POST', body: datos });

export const editarTutor = (tutorId: string, datos: CuerpoDeTutor & { version: number }) =>
  peticion<Omit<TutorApi, 'mascotasActivas'>>(`/api/tutores/${tutorId}`, {
    method: 'PUT',
    body: datos,
  });
