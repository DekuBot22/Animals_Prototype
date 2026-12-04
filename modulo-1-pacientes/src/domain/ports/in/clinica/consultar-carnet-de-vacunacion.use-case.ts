// Feature M1-015
// Puerto de entrada de «Consultar carnet de vacunación»: las vacunas aplicadas de una mascota y sus
// dosis pendientes, de solo lectura, para recepción, veterinario y administrador de la clínica.
import type { EstadoDeDosis } from '../../../model/clinica/carnet';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface MascotaDelCarnetVista {
  mascotaId: string;
  nombre: string;
  numeroHistoria: string;
  especie: string;
  raza: string | null;
  sexo: string;
  /** `YYYY-MM-DD`. */
  fechaNacimiento: string | null;
  fechaNacimientoEstimada: boolean;
  estado: string;
}

export interface TutorDelCarnetVista {
  tutorId: string;
  nombre: string;
  telefono: string | null;
}

export interface VacunaAplicadaDelCarnetVista {
  aplicacionId: string;
  /** Fecha-hora con el offset de la zona de la clínica. */
  fecha: string;
  vacuna: string;
  dosisCodigo: string;
  dosisNombre: string;
  codigoLote: string;
  veterinario: string;
  /** `YYYY-MM-DD`. */
  proximaDosisFecha: string | null;
}

export interface DosisPendienteVista {
  dosisCodigo: string;
  dosisNombre: string;
  /** `YYYY-MM-DD`; nula sin fecha de nacimiento. */
  fechaSugerida: string | null;
  estado: EstadoDeDosis;
}

export interface CarnetVista {
  mascota: MascotaDelCarnetVista;
  tutor: TutorDelCarnetVista;
  aplicadas: VacunaAplicadaDelCarnetVista[];
  pendientes: DosisPendienteVista[];
  /** Ninguna dosis pendiente está próxima o vencida. */
  alDia: boolean;
}

export interface ConsultarCarnetDeVacunacionUseCase {
  /** `MASCOTA_NO_ENCONTRADA` si la mascota no existe en la clínica; una fallecida sí se consulta. */
  consultar(actor: UsuarioAutenticado, mascotaId: string): Promise<CarnetVista>;
}

export const CONSULTAR_CARNET_DE_VACUNACION_USE_CASE = Symbol(
  'CONSULTAR_CARNET_DE_VACUNACION_USE_CASE',
);
