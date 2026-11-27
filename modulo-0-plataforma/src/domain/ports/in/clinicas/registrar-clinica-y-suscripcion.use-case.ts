// Feature M0-002
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface RegistrarClinicaComando {
  razonSocial: string;
  nombreComercial: string;
  nit: string;
  zonaHoraria?: string;
  plan: string;
  primeraSede: {
    nombre: string;
    direccion?: string;
    ciudad?: string;
    telefono?: string;
  };
  administrador: { nombre: string; email: string };
}

export interface ClinicaRegistrada {
  clinicaId: string;
  sedeId: string;
  administrador: { usuarioId: string; email: string; contrasenaTemporal: string };
}

export interface RegistrarClinicaYSuscripcionUseCase {
  ejecutar(actor: UsuarioAutenticado, comando: RegistrarClinicaComando): Promise<ClinicaRegistrada>;
}

export const REGISTRAR_CLINICA_Y_SUSCRIPCION_USE_CASE = Symbol(
  'REGISTRAR_CLINICA_Y_SUSCRIPCION_USE_CASE',
);
