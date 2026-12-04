// Feature M1-015
// Cliente de «Carnet de vacunación» (`GET /api/mascotas/{id}/carnet`, solo lectura). `fecha` de cada
// vacuna aplicada llega con el offset de la zona de la clínica; `proximaDosisFecha` y `fechaSugerida`
// son días de calendario (`AAAA-MM-DD`).
import { peticion } from './http';

export type EstadoDeDosisApi = 'AL_DIA' | 'PROXIMA' | 'VENCIDA';

export interface VacunaAplicadaApi {
  aplicacionId: string;
  fecha: string;
  vacuna: string;
  dosisCodigo: string;
  dosisNombre: string;
  codigoLote: string;
  veterinario: string;
  proximaDosisFecha: string | null;
}

export interface DosisPendienteApi {
  dosisCodigo: string;
  dosisNombre: string;
  /** Nula si la mascota no tiene fecha de nacimiento. */
  fechaSugerida: string | null;
  estado: EstadoDeDosisApi;
}

export interface CarnetApi {
  mascota: {
    mascotaId: string;
    nombre: string;
    numeroHistoria: string;
    especie: string;
    raza: string | null;
    sexo: 'MACHO' | 'HEMBRA' | 'DESCONOCIDO';
    fechaNacimiento: string | null;
    fechaNacimientoEstimada: boolean;
    estado: 'ACTIVA' | 'FALLECIDA';
  };
  tutor: { tutorId: string; nombre: string; telefono: string | null };
  aplicadas: VacunaAplicadaApi[];
  pendientes: DosisPendienteApi[];
  /** Ninguna dosis pendiente está próxima o vencida. */
  alDia: boolean;
}

export const carnetDeVacunacion = (mascotaId: string) =>
  peticion<CarnetApi>(`/api/mascotas/${mascotaId}/carnet`);
