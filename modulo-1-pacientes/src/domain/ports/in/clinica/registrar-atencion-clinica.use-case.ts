// Feature M1-009
// Feature M2-012
// Puerto de entrada de «Registrar atención clínica»: iniciar, ver, guardar el borrador, finalizar,
// descartar y listar «Mis borradores». La clínica, la sede activa y el veterinario salen siempre del
// token y de la cabecera `X-Sede-Id`, nunca del cuerpo.
import type { UsuarioAutenticado } from '../../../model/shared/claims-token';

export interface IniciarAtencionComando {
  mascotaId: unknown;
  tipo: unknown;
  citaId?: unknown;
  hospitalizacionId?: unknown;
  motivo?: unknown;
}

export interface AtencionIniciada {
  atencionId: string;
  estado: 'BORRADOR';
  /** ISO 8601 con el offset de la zona de la clínica. */
  iniciadaEn: string;
  version: number;
}

export interface GuardarBorradorComando {
  motivo?: unknown;
  anamnesis?: unknown;
  diagnosticoPresuntivo?: unknown;
  diagnosticoDefinitivo?: unknown;
  planTratamiento?: unknown;
  observaciones?: unknown;
  examenFisico?: unknown;
  version: number;
}

export interface BorradorGuardado {
  atencionId: string;
  estado: 'BORRADOR';
  version: number;
}

export interface AtencionFinalizadaRespuesta {
  estado: 'FINALIZADA';
  finalizadaEn: string;
}

export interface ExamenFisicoVista {
  pesoKg: string | null;
  temperaturaC: string | null;
  frecuenciaCardiaca: number | null;
  frecuenciaRespiratoria: number | null;
  mucosas: string | null;
  tllcSeg: string | null;
  condicionCorporal: number | null;
  hidratacionPct: number | null;
  estadoMental: string | null;
}

export interface LineaDeServicioVista {
  lineaId: string;
  servicioId: string;
  codigo: string;
  nombre: string;
  categoriaServicio: string;
  cantidad: number;
  /** Nulo mientras la atención es un borrador; se congela al finalizar. */
  precioBase: string | null;
  categoriaImpuesto: string;
  requiereConsentimiento: boolean;
}

export interface LineaDeInsumoVista {
  lineaId: string;
  productoId: string;
  /** Nulos si el producto no maneja lote. */
  loteId: string | null;
  codigoLote: string | null;
  nombre: string;
  categoriaProducto: string;
  unidad: string;
  cantidad: string;
  facturable: boolean;
  precioBase: string;
  categoriaImpuesto: string;
  dosisCodigo: string | null;
  proximaDosisFecha: string | null;
}

export interface AtencionVista {
  atencionId: string;
  urlIngresoHospitalizacion: string;
  tipo: string;
  estado: 'BORRADOR' | 'FINALIZADA';
  sedeId: string;
  citaId: string | null;
  hospitalizacionId: string | null;
  mascota: { mascotaId: string; nombre: string; numeroHistoria: string };
  veterinario: { usuarioId: string; nombre: string };
  iniciadaEn: string;
  finalizadaEn: string | null;
  motivo: string | null;
  anamnesis: string | null;
  diagnosticoPresuntivo: string | null;
  diagnosticoDefinitivo: string | null;
  planTratamiento: string | null;
  observaciones: string | null;
  examenFisico: ExamenFisicoVista | null;
  servicios: LineaDeServicioVista[];
  insumos: LineaDeInsumoVista[];
  version: number;
}

export interface BorradorResumen {
  atencionId: string;
  tipo: string;
  sedeId: string;
  citaId: string | null;
  hospitalizacionId: string | null;
  mascota: { mascotaId: string; nombre: string };
  motivo: string | null;
  iniciadaEn: string;
  version: number;
}

export interface RegistrarAtencionClinicaUseCase {
  iniciar(
    actor: UsuarioAutenticado,
    sedeId: string,
    comando: IniciarAtencionComando,
  ): Promise<AtencionIniciada>;
  obtener(actor: UsuarioAutenticado, atencionId: string): Promise<AtencionVista>;
  guardarBorrador(
    actor: UsuarioAutenticado,
    atencionId: string,
    comando: GuardarBorradorComando,
  ): Promise<BorradorGuardado>;
  finalizar(
    actor: UsuarioAutenticado,
    atencionId: string,
    version: number,
  ): Promise<AtencionFinalizadaRespuesta>;
  descartar(actor: UsuarioAutenticado, atencionId: string): Promise<void>;
  listarBorradores(actor: UsuarioAutenticado): Promise<BorradorResumen[]>;
}

export const REGISTRAR_ATENCION_CLINICA_USE_CASE = Symbol('REGISTRAR_ATENCION_CLINICA_USE_CASE');
