// Feature M4-010
// Salida por venta de mostrador: lo que se vendió en caja y debe salir del inventario (FR-001 a FR-003,
// BR-001). Aquí vive la lectura y validación de `items[]` de `VENTA_MOSTRADOR_REGISTRADA` (contrato de
// la raíz) y el reparto FEFO de una línea entre los lotes ya bloqueados: se reutiliza `AsignadorFefo`
// (M4-009), que solo ofrece lotes vigentes (el día de vencimiento todavía cuenta), con existencia y
// que no son el técnico. Lo que no cubren esos lotes (también si solo hay vencidos) es el faltante, que
// sale del lote técnico `SIN-LOTE` y puede dejarlo negativo (BR-001: los hechos no se rechazan).
// Cantidades como texto decimal, sumas con decimal.js (sin `number`).
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { Decimales, formatearDecimal } from '../shared/decimal-texto';
import { parsearFechaHoraConOffset } from '../shared/fechas';
import { PATRON_UUID } from '../shared/sobre-evento';
import { AsignadorFefo } from './asignador-fefo';
import type { Lote } from './lote';
import { esCantidadDeSalida } from './salida-atencion';

/** Texto del kardex para la salida. */
export const REFERENCIA_DE_SALIDA_POR_VENTA = 'Venta de mostrador';

export interface DatosSalidaVenta {
  ventaId: string;
  sedeId: string;
  /** Identifica la línea de la venta: clave de idempotencia. */
  lineaId: string;
  productoId: string;
  /** Texto decimal > 0, máximo 2 decimales. */
  cantidad: string;
  unidad: string;
  /** Cuándo se registró la venta (el hecho). */
  ocurridoEn: Date;
}

export class SalidaVenta {
  readonly ventaId: string;
  readonly sedeId: string;
  readonly lineaId: string;
  readonly productoId: string;
  readonly cantidad: string;
  readonly unidad: string;
  readonly ocurridoEn: Date;

  constructor(datos: DatosSalidaVenta) {
    for (const [campo, valor] of [
      ['ventaId', datos.ventaId],
      ['sedeId', datos.sedeId],
      ['lineaId', datos.lineaId],
      ['productoId', datos.productoId],
    ] as const) {
      if (!PATRON_UUID.test(valor)) throw new RangeError(`${campo} debe ser un uuid`);
    }
    if (!esCantidadDeSalida(datos.cantidad)) {
      throw new RangeError(
        'La cantidad de la salida debe ser un decimal > 0 con máximo 2 decimales',
      );
    }
    if (datos.unidad.trim() === '') throw new RangeError('La unidad no puede estar vacía');
    this.ventaId = datos.ventaId;
    this.sedeId = datos.sedeId;
    this.lineaId = datos.lineaId;
    this.productoId = datos.productoId;
    this.cantidad = formatearDecimal(datos.cantidad, 2);
    this.unidad = datos.unidad;
    this.ocurridoEn = datos.ocurridoEn;
  }
}

/** Cantidad con signo negativo (la salida resta) de una parte de la línea. */
export const cantidadDeSalidaConSigno = (cantidad: string): string =>
  formatearDecimal(new Decimales(cantidad).negated(), 2);

export interface ParteDeVenta {
  loteId: string;
  /** Texto decimal, 2 decimales, > 0. */
  cantidad: string;
}

export interface RepartoDeVenta {
  /** De los lotes vigentes, en orden FEFO. */
  deLotes: ParteDeVenta[];
  /** Lo que ningún lote vigente cubre: sale del lote técnico (texto decimal, `0.00` si no falta nada). */
  faltante: string;
}

/**
 * Reparte `cantidad` entre los lotes dados (con las existencias ya bloqueadas) en orden FEFO. `hoy` es
 * el día local de la clínica (`AAAA-MM-DD`): un lote vence después de ese día, no el mismo día.
 */
export function repartirVenta(
  lotesBloqueados: readonly Lote[],
  cantidad: string,
  hoy: string,
): RepartoDeVenta {
  const { sugeridos, sinCubrir } = AsignadorFefo.asignar(lotesBloqueados, cantidad, hoy);
  return {
    deLotes: sugeridos.map((s) => ({ loteId: s.loteId, cantidad: s.cantidad })),
    faltante: sinCubrir,
  };
}

export interface VentaConItems {
  ventaId: string;
  sedeId: string;
  registradaEn: Date;
  salidas: SalidaVenta[];
}

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Lee los `datos` de `VENTA_MOSTRADOR_REGISTRADA` y devuelve una salida por cada línea (al menos una).
 * Lo que no cumple el contrato lanza `DATOS_INVALIDOS` con todos los campos juntos.
 */
export function leerVentaMostrador(datos: unknown): VentaConItems {
  const problemas: DetalleError[] = [];
  const mal = (campo: string, problema: string) => problemas.push({ campo, problema });
  if (!esObjeto(datos)) {
    throw new DatosInvalidosError([{ campo: 'datos', problema: 'Debe ser un objeto' }]);
  }
  const uuid = (valor: unknown, campo: string): string | null => {
    if (typeof valor === 'string' && PATRON_UUID.test(valor)) return valor.toLowerCase();
    mal(campo, 'Debe ser un identificador (uuid)');
    return null;
  };

  const ventaId = uuid(datos.ventaId, 'ventaId');
  const sedeId = uuid(datos.sedeId, 'sedeId');
  const registradaEn = parsearFechaHoraConOffset(datos.registradaEn);
  if (registradaEn === null) mal('registradaEn', 'Debe ser una fecha-hora ISO 8601 con offset');
  if (!Array.isArray(datos.items) || datos.items.length === 0) {
    mal('items', 'Debe ser una lista con al menos un producto');
  }

  const lineas = Array.isArray(datos.items) ? datos.items : [];
  const vistas = new Set<string>();
  const filas = lineas.map((item: unknown, i) => {
    const ruta = `items[${i}]`;
    if (!esObjeto(item)) {
      mal(ruta, 'Debe ser un objeto');
      return null;
    }
    const lineaId = uuid(item.lineaId, `${ruta}.lineaId`);
    // Una misma línea dos veces en el aviso es un sobre mal armado: no se salta en silencio.
    if (lineaId !== null) {
      if (vistas.has(lineaId)) mal(`${ruta}.lineaId`, 'La línea está repetida en el aviso');
      vistas.add(lineaId);
    }
    const productoId = uuid(item.productoId, `${ruta}.productoId`);
    if (!esCantidadDeSalida(item.cantidad)) {
      mal(`${ruta}.cantidad`, 'Debe ser un decimal > 0 con máximo 2 decimales, como texto');
    }
    if (typeof item.unidad !== 'string' || item.unidad.trim() === '') {
      mal(`${ruta}.unidad`, 'Debe ser un texto no vacío');
    }
    return { lineaId, productoId, cantidad: item.cantidad, unidad: item.unidad };
  });
  if (problemas.length > 0) throw new DatosInvalidosError(problemas);

  return {
    ventaId: ventaId!,
    sedeId: sedeId!,
    registradaEn: registradaEn!,
    salidas: filas.map(
      (f) =>
        new SalidaVenta({
          ventaId: ventaId!,
          sedeId: sedeId!,
          lineaId: f!.lineaId!,
          productoId: f!.productoId!,
          cantidad: f!.cantidad as string,
          unidad: f!.unidad as string,
          ocurridoEn: registradaEn!,
        }),
    ),
  };
}
