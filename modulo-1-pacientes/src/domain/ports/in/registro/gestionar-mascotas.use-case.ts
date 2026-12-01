// Feature M1-004
// Feature M1-005
// Puerto de entrada de «Gestionar mascotas»: lo que el controller puede pedirle al caso de uso. La
// clínica sale del actor (token), nunca de la ruta ni del cuerpo.
import type {
  AlertaDelPaciente,
  EdadDeMascota,
  EstadoMascota,
  Sexo,
  Tamano,
} from '../../../model/registro/mascota';
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

/** M1-005 (FR-004): fecha, causa y quién y cuándo lo registró. Solo en una mascota `FALLECIDA`. */
export interface FallecimientoVista {
  /** `YYYY-MM-DD`. */
  fecha: string;
  causa: string | null;
  registradoPor: string | null;
  /** ISO 8601 con el offset de la zona de la clínica. */
  registradaEn: string | null;
}

export interface MascotaVista {
  mascotaId: string;
  tutorId: string;
  numeroHistoria: string;
  nombre: string;
  especieId: string;
  razaId: string | null;
  sexo: Sexo;
  /** `YYYY-MM-DD`. */
  fechaNacimiento: string | null;
  fechaNacimientoEstimada: boolean;
  /** Años y meses a hoy en la zona de la clínica; nulo sin fecha de nacimiento. */
  edad: EdadDeMascota | null;
  color: string | null;
  microchip: string | null;
  esterilizado: boolean;
  tamano: Tamano;
  /** Texto decimal con 2 decimales. */
  pesoKg: string | null;
  alergias: string | null;
  condicionesCronicas: string | null;
  alertaComportamiento: string | null;
  /** Proyección de las tres alertas escritas (la reutiliza M1-006). */
  alertas: AlertaDelPaciente[];
  estado: EstadoMascota;
  /** Nulo mientras la mascota está `ACTIVA`. */
  fallecimiento: FallecimientoVista | null;
  version: number;
  /** ISO 8601 con el offset de la zona de la clínica. */
  actualizadoEn: string | null;
}

export interface CambioDeTutorVista {
  tutorAnteriorId: string;
  tutorNuevoId: string;
  cambiadoPor: string;
  /** ISO 8601 con el offset de la zona de la clínica. */
  cambiadoEn: string;
}

export interface MascotaConHistorial extends MascotaVista {
  /** Los cambios de tutor de la mascota, del más reciente al más antiguo. */
  historialDeTutor: CambioDeTutorVista[];
}

export interface RegistrarMascotaComando {
  tutorId: unknown;
  nombre: unknown;
  especieId: unknown;
  razaId?: unknown;
  sexo: unknown;
  fechaNacimiento?: unknown;
  fechaNacimientoEstimada?: unknown;
  color?: unknown;
  microchip?: unknown;
  esterilizado: unknown;
  tamano: unknown;
  pesoKg?: unknown;
  alergias?: unknown;
  condicionesCronicas?: unknown;
  alertaComportamiento?: unknown;
}

export type EditarMascotaComando = Omit<RegistrarMascotaComando, 'tutorId'> & { version: number };

export interface MascotaRegistrada {
  mascotaId: string;
  numeroHistoria: string;
  version: number;
}

export interface CambiarTutorComando {
  tutorId: string;
  version: number;
}

export interface GestionarMascotasUseCase {
  registrar(
    actor: UsuarioAutenticado,
    comando: RegistrarMascotaComando,
  ): Promise<MascotaRegistrada>;
  editar(
    actor: UsuarioAutenticado,
    mascotaId: string,
    comando: EditarMascotaComando,
  ): Promise<MascotaVista>;
  listarDeTutor(actor: UsuarioAutenticado, tutorId: string): Promise<{ items: MascotaVista[] }>;
  cambiarTutor(
    actor: UsuarioAutenticado,
    mascotaId: string,
    comando: CambiarTutorComando,
  ): Promise<MascotaConHistorial>;
}

export const GESTIONAR_MASCOTAS_USE_CASE = Symbol('GESTIONAR_MASCOTAS_USE_CASE');
