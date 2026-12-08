// Feature M4-003
// Feature M4-012
// Entrada de mercancía: recepción de un proveedor en una sede, con sus ítems (FR-001). Aquí viven la
// validación de los datos que llegan, las reglas del lote por producto (BR-001, FR-003) y el cálculo
// de importes con decimal.js. Una entrada no se edita: un error se corrige con un ajuste (M4-005).
import { CantidadInvalidaError } from '../../errors/cantidad-invalida.error';
import { LoteObligatorioError } from '../../errors/lote-obligatorio.error';
import { LoteVencidoError } from '../../errors/lote-vencido.error';
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import type { Producto } from '../catalogo/producto';
import { Decimales, esDecimalTexto, formatearDecimal } from '../shared/decimal-texto';
import { esFechaYmd } from '../shared/fechas';
import { PATRON_UUID } from '../shared/sobre-evento';
import { CODIGO_LOTE_TECNICO, normalizarCodigoLote } from './lote';

export const MAXIMO_DE_ITEMS = 200;
export const LARGO_MAXIMO_DOCUMENTO = 60;
export const LARGO_MAXIMO_OBSERVACIONES = 500;
/** Tope de `NUMERIC(12,2)`. */
export const IMPORTE_MAXIMO = '9999999999.99';

export interface ComandoDeItem {
  productoId?: unknown;
  codigoLote?: unknown;
  fechaVencimiento?: unknown;
  cantidad?: unknown;
  costoUnitario?: unknown;
}

export interface ComandoDeEntrada {
  proveedorId?: unknown;
  documentoProveedor?: unknown;
  items?: unknown;
  observaciones?: unknown;
}

/** Ítem con los datos ya validados (el lote todavía no se ha cruzado con el producto). */
export interface ItemValidado {
  productoId: string;
  codigoLote: string | null;
  fechaVencimiento: string | null;
  /** Texto decimal con 2 decimales, > 0. */
  cantidad: string;
  /** Texto decimal con 2 decimales, >= 0. */
  costoUnitario: string;
}

export interface EntradaValidada {
  proveedorId: string;
  documentoProveedor: string;
  observaciones: string | null;
  items: ItemValidado[];
}

const vacio = (v: unknown) =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/**
 * Valida la forma y los valores. Faltas de datos primero (`DATOS_INVALIDOS`, todas juntas con su
 * campo); después las cantidades (`CANTIDAD_INVALIDA`). Reglas que dependen del producto y del
 * proveedor se revisan después, con ellos en la mano.
 */
export function validarEntrada(comando: ComandoDeEntrada): EntradaValidada {
  const problemas: DetalleError[] = [];
  const malas: DetalleError[] = [];

  const proveedorId = comando.proveedorId;
  if (typeof proveedorId !== 'string' || !PATRON_UUID.test(proveedorId)) {
    problemas.push({ campo: 'proveedorId', problema: 'Debe ser el identificador de un proveedor' });
  }

  let documento = '';
  if (typeof comando.documentoProveedor !== 'string' || comando.documentoProveedor.trim() === '') {
    problemas.push({
      campo: 'documentoProveedor',
      problema: 'El documento del proveedor (factura o remisión) es obligatorio',
    });
  } else {
    documento = comando.documentoProveedor.trim();
    if (documento.length > LARGO_MAXIMO_DOCUMENTO) {
      problemas.push({
        campo: 'documentoProveedor',
        problema: `Máximo ${LARGO_MAXIMO_DOCUMENTO} caracteres`,
      });
    }
  }

  let observaciones: string | null = null;
  if (!vacio(comando.observaciones)) {
    if (typeof comando.observaciones !== 'string') {
      problemas.push({ campo: 'observaciones', problema: 'Debe ser un texto' });
    } else {
      observaciones = comando.observaciones.trim();
      if (observaciones.length > LARGO_MAXIMO_OBSERVACIONES) {
        problemas.push({
          campo: 'observaciones',
          problema: `Máximo ${LARGO_MAXIMO_OBSERVACIONES} caracteres`,
        });
      }
    }
  }

  const items: ItemValidado[] = [];
  if (!Array.isArray(comando.items) || comando.items.length === 0) {
    problemas.push({ campo: 'items', problema: 'Debe traer al menos un ítem' });
  } else if (comando.items.length > MAXIMO_DE_ITEMS) {
    problemas.push({ campo: 'items', problema: `Máximo ${MAXIMO_DE_ITEMS} ítems` });
  } else {
    comando.items.forEach((crudo: unknown, i) => {
      const p = `items[${i}]`;
      if (typeof crudo !== 'object' || crudo === null || Array.isArray(crudo)) {
        problemas.push({ campo: p, problema: 'Debe ser un ítem' });
        return;
      }
      const item = crudo as ComandoDeItem;
      let ok = true;
      if (typeof item.productoId !== 'string' || !PATRON_UUID.test(item.productoId)) {
        problemas.push({
          campo: `${p}.productoId`,
          problema: 'Debe ser el identificador de un producto',
        });
        ok = false;
      }
      let codigoLote: string | null = null;
      if (!vacio(item.codigoLote)) {
        codigoLote = normalizarCodigoLote(item.codigoLote);
        if (codigoLote === null) {
          problemas.push({
            campo: `${p}.codigoLote`,
            problema: 'Hasta 40 caracteres: letras, números, punto, guion, guion bajo y barra',
          });
          ok = false;
        } else if (codigoLote === CODIGO_LOTE_TECNICO) {
          problemas.push({
            campo: `${p}.codigoLote`,
            problema: 'SIN-LOTE es un código reservado por el sistema',
          });
          ok = false;
        }
      }
      let fecha: string | null = null;
      if (!vacio(item.fechaVencimiento)) {
        if (
          typeof item.fechaVencimiento !== 'string' ||
          !esFechaYmd(item.fechaVencimiento.trim())
        ) {
          problemas.push({
            campo: `${p}.fechaVencimiento`,
            problema: 'Debe ser una fecha AAAA-MM-DD',
          });
          ok = false;
        } else fecha = item.fechaVencimiento.trim();
      }
      if (
        !esDecimalTexto(item.costoUnitario, { maxDecimales: 2, maximo: IMPORTE_MAXIMO }) ||
        typeof item.costoUnitario !== 'string'
      ) {
        problemas.push({
          campo: `${p}.costoUnitario`,
          problema: 'Debe ser un importe como texto decimal >= 0 con máximo 2 decimales',
        });
        ok = false;
      }
      if (
        !esDecimalTexto(item.cantidad, {
          maxDecimales: 2,
          permitirCero: false,
          maximo: IMPORTE_MAXIMO,
        })
      ) {
        malas.push({
          campo: `${p}.cantidad`,
          problema: 'Debe ser un texto decimal mayor que 0 con máximo 2 decimales',
        });
        ok = false;
      }
      if (ok) {
        items.push({
          productoId: (item.productoId as string).toLowerCase(),
          codigoLote,
          fechaVencimiento: fecha,
          cantidad: formatearDecimal(item.cantidad as string, 2),
          costoUnitario: formatearDecimal(item.costoUnitario as string, 2),
        });
      }
    });
  }

  if (problemas.length > 0) throw new DatosInvalidosError(problemas);
  if (malas.length > 0) throw new CantidadInvalidaError(malas);
  return {
    proveedorId: proveedorId as string,
    documentoProveedor: documento,
    observaciones: observaciones === '' ? null : observaciones,
    items,
  };
}

/** El lote donde cae un ítem. */
export interface LoteDeItem {
  codigoLote: string;
  fechaVencimiento: string | null;
  esTecnico: boolean;
}

/**
 * Qué lote le toca al ítem según su producto (BR-001, FR-003). Un producto que no maneja lote va al
 * lote técnico `SIN-LOTE` de la sede (el código y la fecha que lleguen se ignoran). Uno que sí lo
 * maneja exige código y fecha (`LOTE_OBLIGATORIO`) y la fecha no puede haber pasado (`LOTE_VENCIDO`).
 * `hoy` es el día local de la clínica (`YYYY-MM-DD`).
 */
export function loteDeItem(producto: Producto, item: ItemValidado, hoy: string): LoteDeItem {
  if (!producto.manejaLote) {
    return { codigoLote: CODIGO_LOTE_TECNICO, fechaVencimiento: null, esTecnico: true };
  }
  if (item.codigoLote === null || item.fechaVencimiento === null) throw new LoteObligatorioError();
  if (item.fechaVencimiento < hoy) throw new LoteVencidoError();
  return { codigoLote: item.codigoLote, fechaVencimiento: item.fechaVencimiento, esTecnico: false };
}

/** `cantidad × costo` con 2 decimales (half-up), exacto con decimal.js. */
export function subtotalDeItem(cantidad: string, costoUnitario: string): string {
  return formatearDecimal(new Decimales(cantidad).mul(costoUnitario), 2);
}

/** Suma de subtotales ya redondeados, con 2 decimales. */
export function valorTotal(subtotales: string[]): string {
  return formatearDecimal(
    subtotales.reduce((suma, s) => suma.plus(s), new Decimales(0)),
    2,
  );
}

export interface DatosEntrada {
  id: string;
  clinicaId: string;
  sedeId: string;
  proveedorId: string;
  documentoProveedor: string;
  observaciones: string | null;
  recibidaEn: Date;
  recibidaPor: string;
  ordenCompraId?: string | null;
}

export class EntradaMercancia {
  readonly id: string;
  readonly clinicaId: string;
  readonly sedeId: string;
  readonly proveedorId: string;
  readonly documentoProveedor: string;
  readonly observaciones: string | null;
  readonly recibidaEn: Date;
  readonly recibidaPor: string;
  readonly ordenCompraId: string | null;

  constructor(datos: DatosEntrada) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.sedeId = datos.sedeId;
    this.proveedorId = datos.proveedorId;
    this.documentoProveedor = datos.documentoProveedor;
    this.observaciones = datos.observaciones;
    this.recibidaEn = datos.recibidaEn;
    this.recibidaPor = datos.recibidaPor;
    this.ordenCompraId = datos.ordenCompraId ?? null;
  }
}

export interface DatosItemDeEntrada {
  id: string;
  clinicaId: string;
  entradaId: string;
  /** Posición del ítem en la entrada, desde 1. */
  orden: number;
  productoId: string;
  loteId: string;
  cantidad: string;
  costoUnitario: string;
}

/** Ítem recibido; su `id` es el `origenLineaId` de su movimiento de kardex. */
export type EntradaItem = DatosItemDeEntrada;

/** Ítem tal como se lee: con el lote al que sumó. */
export interface ItemDeEntradaLeido extends EntradaItem {
  codigoLote: string;
  fechaVencimiento: string | null;
}
