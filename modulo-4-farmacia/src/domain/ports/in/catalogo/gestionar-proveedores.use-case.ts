// Feature M4-001
// Puerto de entrada de «Gestionar proveedores»: lo que el controller puede pedirle al caso de uso.
// La clínica sale del actor (token), nunca de la ruta.
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';
import type { Pagina } from '../../../model/shared/paginacion';

export interface ProveedorVista {
  proveedorId: string;
  /** Sin puntos ni guion; el dígito de verificación va aparte. */
  nit: string;
  digitoVerificacion: string;
  razonSocial: string;
  contacto: string | null;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  diasEntrega: number | null;
  activo: boolean;
  version: number;
  /** ISO 8601 con el offset de la zona de la clínica. */
  actualizadoEn: string | null;
}

export interface ConsultaDeProveedores {
  q?: unknown;
  activo?: unknown;
  pagina?: unknown;
  tamanoPagina?: unknown;
}

export interface CrearProveedorComando {
  nit: unknown;
  digitoVerificacion: unknown;
  razonSocial: unknown;
  contacto?: unknown;
  email?: unknown;
  telefono?: unknown;
  direccion?: unknown;
  ciudad?: unknown;
  diasEntrega?: unknown;
}

export type EditarProveedorComando = CrearProveedorComando & { activo: unknown; version: number };

export interface ProveedorCreado {
  proveedorId: string;
  version: number;
}

export interface GestionarProveedoresUseCase {
  listar(
    actor: UsuarioAutenticado,
    consulta: ConsultaDeProveedores,
  ): Promise<Pagina<ProveedorVista>>;
  crear(actor: UsuarioAutenticado, comando: CrearProveedorComando): Promise<ProveedorCreado>;
  editar(
    actor: UsuarioAutenticado,
    proveedorId: string,
    comando: EditarProveedorComando,
  ): Promise<ProveedorVista>;
}

export const GESTIONAR_PROVEEDORES_USE_CASE = Symbol('GESTIONAR_PROVEEDORES_USE_CASE');
