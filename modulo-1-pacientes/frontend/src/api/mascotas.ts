// Feature M1-004
// Feature M1-005
// Cliente de «Ficha de la mascota»: registrar, editar, listar las de un tutor y cambiar de tutor en
// el backend de M1 (`/api/mascotas`, `/api/tutores/{tutorId}/mascotas`). No usa la sede activa. Las
// fechas-hora llegan con el offset de la zona de la clínica; la fecha de nacimiento, `YYYY-MM-DD`;
// el peso viaja como texto decimal (`"12.00"`), nunca como número.
import { peticion } from './http';
import type { EspecieApi } from './catalogos';

export const SEXOS = ['MACHO', 'HEMBRA', 'DESCONOCIDO'] as const;
export type Sexo = (typeof SEXOS)[number];
export const TAMANOS = ['PEQUENO', 'MEDIANO', 'GRANDE', 'GIGANTE', 'NO_APLICA'] as const;
export type Tamano = (typeof TAMANOS)[number];
export type TipoDeAlerta = 'ALERGIA' | 'CONDICION_CRONICA' | 'COMPORTAMIENTO';

export interface AlertaApi {
  tipo: TipoDeAlerta;
  descripcion: string;
}

export interface EdadApi {
  anios: number;
  meses: number;
  /** La fecha de nacimiento es estimada: se muestra «aprox.». */
  aproximada: boolean;
}

/** M1-005 (FR-004): fecha, causa y quién y cuándo lo registró. Solo en una mascota `FALLECIDA`. */
export interface FallecimientoApi {
  /** `YYYY-MM-DD`. */
  fecha: string;
  causa: string | null;
  registradoPor: string | null;
  /** ISO 8601 con el offset de la zona de la clínica. */
  registradaEn: string | null;
}

export interface MascotaApi {
  mascotaId: string;
  tutorId: string;
  /** `HC-000124`. */
  numeroHistoria: string;
  nombre: string;
  especieId: string;
  razaId: string | null;
  sexo: Sexo;
  fechaNacimiento: string | null;
  fechaNacimientoEstimada: boolean;
  edad: EdadApi | null;
  color: string | null;
  microchip: string | null;
  esterilizado: boolean;
  tamano: Tamano;
  pesoKg: string | null;
  alergias: string | null;
  condicionesCronicas: string | null;
  alertaComportamiento: string | null;
  alertas: AlertaApi[];
  estado: 'ACTIVA' | 'FALLECIDA';
  /** Nulo mientras está `ACTIVA` (M1-005). */
  fallecimiento?: FallecimientoApi | null;
  version: number;
  /** ISO 8601 con el offset de la zona de la clínica. */
  actualizadoEn: string | null;
}

export interface CambioDeTutorApi {
  tutorAnteriorId: string;
  tutorNuevoId: string;
  cambiadoPor: string;
  cambiadoEn: string;
}

export interface MascotaConHistorialApi extends MascotaApi {
  /** Del cambio más reciente al más antiguo. */
  historialDeTutor: CambioDeTutorApi[];
}

/** Los mismos campos al registrar (más `tutorId`) y al editar (más `version`). */
export interface CuerpoDeMascota {
  nombre: string;
  especieId: string;
  razaId?: string;
  sexo: Sexo;
  fechaNacimiento?: string;
  fechaNacimientoEstimada: boolean;
  color?: string;
  microchip?: string;
  esterilizado: boolean;
  tamano: Tamano;
  pesoKg?: string;
  alergias?: string;
  condicionesCronicas?: string;
  alertaComportamiento?: string;
}

export const mascotasDeTutor = (tutorId: string) =>
  peticion<{ items: MascotaApi[] }>(`/api/tutores/${tutorId}/mascotas`);

export const registrarMascota = (datos: CuerpoDeMascota & { tutorId: string }) =>
  peticion<{ mascotaId: string; numeroHistoria: string; version: number }>('/api/mascotas', {
    method: 'POST',
    body: datos,
  });

export const editarMascota = (mascotaId: string, datos: CuerpoDeMascota & { version: number }) =>
  peticion<MascotaApi>(`/api/mascotas/${mascotaId}`, { method: 'PUT', body: datos });

export const cambiarTutorDeMascota = (
  mascotaId: string,
  datos: { tutorId: string; version: number },
) =>
  peticion<MascotaConHistorialApi>(`/api/mascotas/${mascotaId}/tutor`, {
    method: 'PATCH',
    body: datos,
  });

/**
 * Especies y razas de la clínica (M1-001). Solo la administración puede pedir también las
 * inactivas (para nombrar la especie de mascotas antiguas); los demás roles ven las activas.
 */
export const especiesParaMascotas = (incluirInactivas: boolean) =>
  peticion<{ items: EspecieApi[] }>('/api/especies', {
    consulta: incluirInactivas ? { incluirInactivas: true } : undefined,
  });

/**
 * M1-005: registra el fallecimiento (irreversible). Recepción y veterinaria. `fecha` va entre el
 * nacimiento y hoy (`YYYY-MM-DD`); `causa` es opcional (hasta 500 caracteres).
 */
export const registrarFallecimiento = (
  mascotaId: string,
  datos: { fecha: string; causa?: string; version: number },
) =>
  peticion<{ mascotaId: string; estado: 'FALLECIDA'; version: number }>(
    `/api/mascotas/${mascotaId}/fallecimiento`,
    { method: 'POST', body: datos },
  );
