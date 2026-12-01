// Feature M1-003
// Feature M1-004
// Puerto de entrada de «Gestionar tutores»: lo que el controller puede pedirle al caso de uso. La
// clínica sale del actor (token), nunca de la ruta.
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';
import type { Pagina } from '../../../model/shared/paginacion';

export interface TutorVista {
  tutorId: string;
  tipoDocumento: string;
  numeroDocumento: string;
  nombres: string;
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
}

/** Un resultado de la búsqueda: lo del plan más lo que la pantalla necesita para editar sin otra llamada. */
export interface TutorEncontrado extends TutorVista {
  /** Mascotas `ACTIVA` que tiene hoy el tutor (M1-004). */
  mascotasActivas: number;
}

export interface ConsultaDeTutores {
  q?: unknown;
  pagina?: unknown;
  tamanoPagina?: unknown;
}

export interface RegistrarTutorComando {
  tipoDocumento: unknown;
  numeroDocumento: unknown;
  nombres: unknown;
  apellidos?: unknown;
  email?: unknown;
  telefono?: unknown;
  direccion?: unknown;
  ciudad?: unknown;
  aceptaRecordatorios?: unknown;
}

export type EditarTutorComando = RegistrarTutorComando & { version: number };

export interface TutorRegistrado {
  tutorId: string;
  version: number;
}

export interface GestionarTutoresUseCase {
  buscar(actor: UsuarioAutenticado, consulta: ConsultaDeTutores): Promise<Pagina<TutorEncontrado>>;
  registrar(actor: UsuarioAutenticado, comando: RegistrarTutorComando): Promise<TutorRegistrado>;
  editar(
    actor: UsuarioAutenticado,
    tutorId: string,
    comando: EditarTutorComando,
  ): Promise<TutorVista>;
}

export const GESTIONAR_TUTORES_USE_CASE = Symbol('GESTIONAR_TUTORES_USE_CASE');
