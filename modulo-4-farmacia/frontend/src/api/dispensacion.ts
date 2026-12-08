// Feature M4-009
// Cliente de «Recetas por dispensar»: listado, detalle con lotes sugeridos (FEFO) y entrega. Las
// operaciones de una sede llevan `X-Sede-Id` (la sede activa). Las cantidades van y vienen como texto
// decimal, nunca como número.
import { leerSedeActiva } from '../auth/sedeActiva';
import { peticion } from './http';

export type EstadoDeReceta = 'PENDIENTE' | 'PARCIAL' | 'DISPENSADA';

export interface RecetaPendienteApi {
  recetaId: string;
  codigo: string;
  estado: EstadoDeReceta;
  mascotaNombre: string;
  tutorNombre: string;
  tutorTipoDocumento: string;
  tutorNumeroDocumento: string;
  /** ISO 8601 con el offset de la zona de la clínica. */
  emitidaEn: string;
  /** `AAAA-MM-DD`. */
  venceEn: string;
  itemsPorDispensar: number;
  itemsCompraAfuera: number;
}

export interface Pagina<T> {
  items: T[];
  pagina: number;
  tamanoPagina: number;
  total: number;
}

export interface LoteSugeridoApi {
  loteId: string;
  codigoLote: string;
  /** `AAAA-MM-DD`. */
  fechaVencimiento: string;
  cantidad: string;
  existencia: string;
}

export interface LoteSinExistenciaApi {
  loteId: string;
  codigoLote: string;
  /** `AAAA-MM-DD`. */
  fechaVencimiento: string;
  /** 0.00 o negativa. */
  existencia: string;
}

export interface ItemDeRecetaApi {
  itemId: string;
  descripcion: string;
  unidad: string;
  indicaciones: string;
  cantidadPrescrita: string;
  cantidadDispensada: string;
  pendiente: string;
  dispensable: boolean;
  seCompraAfuera: boolean;
  productoId: string | null;
  /** Nulo si el ítem no es dispensable; `false`: se entrega sin elegir lote. */
  manejaLote: boolean | null;
  lotesSugeridos: LoteSugeridoApi[];
  /** Lotes vigentes con existencia 0 o negativa: se entrega de ellos con advertencia. */
  lotesSinExistencia: LoteSinExistenciaApi[];
  sinCubrir: string;
}

export interface RecetaDetalleApi {
  receta: {
    recetaId: string;
    codigo: string;
    estado: EstadoDeReceta;
    emitidaEn: string;
    venceEn: string;
    vencida: boolean;
    mascota: { mascotaId: string; nombre: string; especieCodigo: string };
    tutor: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };
    veterinario: { nombre: string; tarjetaProfesional: string };
  };
  items: ItemDeRecetaApi[];
}

export interface LineaDeEntrega {
  itemId: string;
  /** Ausente en un producto que no maneja lote. */
  loteId?: string;
  cantidad: string;
}

export interface EntregaRegistradaApi {
  dispensacionId: string;
  estadoReceta: EstadoDeReceta;
  advertencias: Array<{ itemId: string; loteId: string | null; codigo: string }>;
}

export interface ConsultaDeRecetas {
  q?: string;
  estado?: 'PENDIENTE' | 'PARCIAL' | '';
  pagina?: number;
  tamanoPagina?: number;
}

export const listarRecetasPorDispensar = (consulta: ConsultaDeRecetas) =>
  peticion<Pagina<RecetaPendienteApi>>('/api/recetas-por-dispensar', {
    sedeId: leerSedeActiva() ?? undefined,
    consulta: { ...consulta },
  });

export const detalleDeReceta = (recetaId: string) =>
  peticion<RecetaDetalleApi>(`/api/recetas-por-dispensar/${recetaId}`, {
    sedeId: leerSedeActiva() ?? undefined,
  });

export const dispensarReceta = (recetaId: string, items: LineaDeEntrega[]) =>
  peticion<EntregaRegistradaApi>(`/api/recetas-por-dispensar/${recetaId}/dispensaciones`, {
    method: 'POST',
    sedeId: leerSedeActiva() ?? undefined,
    body: { items },
  });
