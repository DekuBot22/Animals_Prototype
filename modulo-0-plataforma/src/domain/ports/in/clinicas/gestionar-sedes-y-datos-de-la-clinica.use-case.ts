// Feature M0-003
// Puerto de entrada: el administrador de la clínica actualiza los datos de SU clínica y gestiona
// sus sedes. La clínica sale siempre del token (NFR-001), nunca de la ruta ni del cuerpo.
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface ClinicaEditableVista {
  clinicaId: string;
  nombreComercial: string;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  zonaHoraria: string;
  /** Solo lectura: el plan lo cambia el superadministrador; la pantalla lo usa para mostrar el cupo. */
  plan: string;
  version: number;
  /** ISO 8601 con el offset de la zona horaria de la clínica. */
  actualizadoEn: string;
}

export interface ActualizarClinicaComando {
  nombreComercial: string;
  telefono?: string;
  direccion?: string;
  ciudad?: string;
  zonaHoraria: string;
  version: number;
}

export interface SedeVista {
  sedeId: string;
  nombre: string;
  direccion: string | null;
  ciudad: string | null;
  telefono: string | null;
  activa: boolean;
  version: number;
  /** ISO 8601 con el offset de la zona horaria de la clínica. */
  actualizadoEn: string;
}

export interface CrearSedeComando {
  nombre: string;
  direccion?: string;
  ciudad?: string;
  telefono?: string;
}

export interface EditarSedeComando extends CrearSedeComando {
  version: number;
}

export interface CambiarEstadoSedeComando {
  activa: boolean;
  version: number;
}

export interface GestionarSedesYDatosDeLaClinicaUseCase {
  obtenerClinica(actor: UsuarioAutenticado): Promise<ClinicaEditableVista>;
  actualizarClinica(
    actor: UsuarioAutenticado,
    comando: ActualizarClinicaComando,
  ): Promise<ClinicaEditableVista>;
  listarSedes(actor: UsuarioAutenticado): Promise<{ items: SedeVista[] }>;
  crearSede(actor: UsuarioAutenticado, comando: CrearSedeComando): Promise<SedeVista>;
  editarSede(
    actor: UsuarioAutenticado,
    sedeId: string,
    comando: EditarSedeComando,
  ): Promise<SedeVista>;
  cambiarEstadoSede(
    actor: UsuarioAutenticado,
    sedeId: string,
    comando: CambiarEstadoSedeComando,
  ): Promise<SedeVista>;
}

export const GESTIONAR_SEDES_Y_DATOS_DE_LA_CLINICA_USE_CASE = Symbol(
  'GESTIONAR_SEDES_Y_DATOS_DE_LA_CLINICA_USE_CASE',
);
