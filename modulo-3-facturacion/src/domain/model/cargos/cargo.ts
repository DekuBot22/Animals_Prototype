// Feature M3-004
// Feature M3-006
import { SobreEventoInvalidoError } from '../../errors/error-dominio';
import type { Recargo } from '../configuracion/calculadora-recargo';
import type { CategoriaServicio, TipoRecargo } from '../configuracion/regla-recargo';
import type { CategoriaImpuesto } from '../configuracion/tarifa-impuesto';
import { aDecimal, Decimales } from '../shared/decimal-texto';

export interface LineaDeCobro {
  lineaId: string;
  nombre: string;
  cantidad: string;
  precioBase: string;
  categoriaImpuesto: CategoriaImpuesto;
}
interface Servicio extends LineaDeCobro {
  codigo: string;
  categoriaServicio: CategoriaServicio;
}
interface Insumo extends LineaDeCobro {
  facturable: boolean;
}

export interface AtencionParaCobro {
  clinicaId: string;
  zonaHoraria: string;
  atencionId: string;
  sedeId: string;
  hospitalizacionId: string | null;
  iniciadaEn: Date;
  mascota: { mascotaId: string; nombre: string };
  tutor: { tutorId: string; nombre: string; tipoDocumento: string; numeroDocumento: string };
  servicios: Servicio[];
  insumos: Insumo[];
}

export interface Cargo {
  clinicaId: string;
  sedeId: string;
  origen: 'ATENCION' | 'DISPENSACION';
  origenId: string;
  origenLinea: string;
  tipo: 'SERVICIO' | 'PRODUCTO';
  hospitalizacionId: string | null;
  tutorId: string;
  tutorNombre: string;
  tutorTipoDocumento: string;
  tutorNumeroDocumento: string;
  mascotaId: string;
  mascotaNombre: string;
  codigo: string | null;
  descripcion: string;
  cantidad: string;
  precioUnitario: string;
  categoriaServicio: CategoriaServicio | null;
  categoriaImpuesto: CategoriaImpuesto;
  recargoTipo: TipoRecargo | null;
  recargoPorcentaje: string | null;
  recargoValor: string | null;
  fechaServicio: Date;
  estado: 'PENDIENTE';
}

/** Importe máximo de una línea: lo que cabe en `numeric(12,2)` de `cargo`. */
export const IMPORTE_MAXIMO_DE_LINEA = '9999999999.99';

/** Rechaza la línea cuyo total (precio base × cantidad + recargo) no cabe en `numeric(12,2)`. */
export function exigirImporteDeLinea(
  linea: Pick<LineaDeCobro, 'lineaId' | 'cantidad' | 'precioBase'>,
  recargo: string | null,
): void {
  const total = aDecimal(linea.precioBase)
    .times(linea.cantidad)
    .plus(recargo ?? 0);
  if (total.gt(IMPORTE_MAXIMO_DE_LINEA)) {
    throw new SobreEventoInvalidoError(
      `La línea ${linea.lineaId} excede el importe máximo permitido.`,
    );
  }
}

export function cargosDeAtencion(
  atencion: AtencionParaCobro,
  recargos: ReadonlyMap<CategoriaServicio, Recargo | null>,
): Cargo[] {
  const { tutor, mascota, servicios, insumos } = atencion;
  const lineas = [...servicios, ...insumos.filter((i) => i.facturable)];
  return lineas.map((linea): Cargo => {
    const servicio = 'categoriaServicio' in linea ? linea : null;
    const recargo = servicio ? recargos.get(servicio.categoriaServicio) : null;
    // El importe se redondea una sola vez sobre la línea completa.
    const valor = recargo
      ? aDecimal(linea.precioBase)
          .times(linea.cantidad)
          .times(recargo.porcentaje)
          .div(100)
          .toFixed(2, Decimales.ROUND_HALF_UP)
      : null;
    exigirImporteDeLinea(linea, valor);
    return {
      clinicaId: atencion.clinicaId,
      sedeId: atencion.sedeId,
      origen: 'ATENCION',
      origenId: atencion.atencionId,
      origenLinea: linea.lineaId,
      tipo: servicio ? 'SERVICIO' : 'PRODUCTO',
      hospitalizacionId: atencion.hospitalizacionId,
      tutorId: tutor.tutorId,
      tutorNombre: tutor.nombre,
      tutorTipoDocumento: tutor.tipoDocumento,
      tutorNumeroDocumento: tutor.numeroDocumento,
      mascotaId: mascota.mascotaId,
      mascotaNombre: mascota.nombre,
      codigo: servicio?.codigo ?? null,
      descripcion: linea.nombre,
      cantidad: linea.cantidad,
      precioUnitario: linea.precioBase,
      categoriaServicio: servicio?.categoriaServicio ?? null,
      categoriaImpuesto: linea.categoriaImpuesto,
      recargoTipo: recargo?.tipo ?? null,
      recargoPorcentaje: recargo?.porcentaje.toFixed(2) ?? null,
      recargoValor: valor,
      fechaServicio: atencion.iniciadaEn,
      estado: 'PENDIENTE',
    };
  });
}
