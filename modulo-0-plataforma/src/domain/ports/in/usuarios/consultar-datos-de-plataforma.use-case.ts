// Feature M0-005
// Puerto de entrada del servicio S-M0-01 (solo lectura, BR-001): usuarios por rol, sedes y datos
// básicos de la clínica. La clínica sale siempre del token (NFR-002), nunca de un parámetro.
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface FiltroUsuariosDePlataforma {
  /** Obligatorio: sin rol la consulta se rechaza (caso límite de la spec). */
  rol?: string;
  sedeId?: string;
  /** Por defecto `true`: los inactivos solo salen si se piden expresamente. */
  activo?: boolean;
}

export interface UsuarioDePlataforma {
  usuarioId: string;
  nombre: string;
  email: string;
  roles: string[];
  sedes: string[];
  tarjetaProfesional: string | null;
  activo: boolean;
}

export interface SedeDePlataforma {
  sedeId: string;
  nombre: string;
  ciudad: string;
  direccion: string;
  telefono: string | null;
  activa: boolean;
}

export interface ClinicaDePlataforma {
  clinicaId: string;
  nombreComercial: string;
  razonSocial: string;
  nit: string;
  zonaHoraria: string;
  plan: string;
}

export interface ConsultarDatosDePlataformaUseCase {
  consultarUsuarios(
    actor: UsuarioAutenticado,
    filtro: FiltroUsuariosDePlataforma,
  ): Promise<{ items: UsuarioDePlataforma[] }>;
  consultarSedes(
    actor: UsuarioAutenticado,
    filtro: { activa?: boolean },
  ): Promise<{ items: SedeDePlataforma[] }>;
  consultarClinica(actor: UsuarioAutenticado): Promise<ClinicaDePlataforma>;
}

export const CONSULTAR_DATOS_DE_PLATAFORMA_USE_CASE = Symbol(
  'CONSULTAR_DATOS_DE_PLATAFORMA_USE_CASE',
);
