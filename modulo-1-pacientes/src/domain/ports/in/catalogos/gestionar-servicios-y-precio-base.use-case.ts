// Feature M1-002
// Puerto de entrada de «Gestionar servicios y precio base»: lo que el controller puede pedirle al
// caso de uso. Los importes viajan como texto decimal ("60000.00"). La clínica sale del actor.
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';
import type { Pagina } from '../../../model/shared/paginacion';

export interface ServicioVista {
  servicioId: string;
  codigo: string;
  nombre: string;
  categoria: string;
  duracionMin: number;
  agendable: boolean;
  requiereConsentimiento: boolean;
  precioBase: string;
  preciosPorTamano: Partial<Record<'PEQUENO' | 'MEDIANO' | 'GRANDE' | 'GIGANTE', string>>;
  categoriaImpuesto: string;
  activo: boolean;
  /** ISO 8601 con el offset de la zona de la clínica; nulo si no está archivado. */
  archivadoEn: string | null;
  version: number;
  /** ISO 8601 con el offset de la zona de la clínica. */
  actualizadoEn: string | null;
}

export interface HistorialPrecioVista {
  historialId: string;
  precioAnterior: string;
  precioNuevo: string;
  preciosPorTamanoAnterior: ServicioVista['preciosPorTamano'];
  preciosPorTamanoNuevo: ServicioVista['preciosPorTamano'];
  cambiadoPor: string;
  cambiadoPorNombre: string;
  /** ISO 8601 con el offset de la zona de la clínica. */
  cambiadoEn: string | null;
}

export interface ConsultaDeServicios {
  q?: string;
  categoria?: string;
  incluirArchivados?: boolean;
  pagina?: unknown;
  tamanoPagina?: unknown;
}

export interface CrearServicioComando {
  codigo: string;
  nombre: string;
  categoria: string;
  duracionMin: number;
  agendable: boolean;
  requiereConsentimiento?: boolean;
  precioBase: unknown;
  preciosPorTamano?: unknown;
  categoriaImpuesto: string;
}

export type EditarServicioComando = Omit<CrearServicioComando, 'codigo'> & { version: number };

export interface GestionarServiciosYPrecioBaseUseCase {
  listar(actor: UsuarioAutenticado, consulta: ConsultaDeServicios): Promise<Pagina<ServicioVista>>;
  crear(actor: UsuarioAutenticado, comando: CrearServicioComando): Promise<ServicioVista>;
  editar(
    actor: UsuarioAutenticado,
    servicioId: string,
    comando: EditarServicioComando,
  ): Promise<ServicioVista>;
  archivar(actor: UsuarioAutenticado, servicioId: string, version: number): Promise<ServicioVista>;
  historialDePrecios(
    actor: UsuarioAutenticado,
    servicioId: string,
  ): Promise<{ items: HistorialPrecioVista[] }>;
}

export const GESTIONAR_SERVICIOS_Y_PRECIO_BASE_USE_CASE = Symbol(
  'GESTIONAR_SERVICIOS_Y_PRECIO_BASE_USE_CASE',
);
