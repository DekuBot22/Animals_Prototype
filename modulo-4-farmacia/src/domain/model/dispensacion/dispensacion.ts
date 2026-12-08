// Feature M4-009
// Dispensación: entrega de productos de una receta (FR-003). Aquí viven la lectura y validación de lo que
// llega en la petición, las reglas sobre lo pendiente y el estado en que queda la receta:
//   - Una línea por ítem y lote; un ítem puede venir en varias líneas (varios lotes).
//   - Lo que se entrega de un ítem (la suma de sus líneas) no puede superar lo que tiene pendiente.
//   - La receta queda «Dispensada» cuando todos los ítems dispensables quedan en 0 pendiente; los
//     «se compra afuera» no cuentan. Si queda algo pendiente, «Parcial».
// Cantidades como texto decimal y cálculos con decimal.js (sin `number`).
import { CantidadExcedePendienteError } from '../../errors/cantidad-excede-pendiente.error';
import { CantidadInvalidaError } from '../../errors/cantidad-invalida.error';
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { Decimales, esDecimalTexto, formatearDecimal } from '../shared/decimal-texto';
import { PATRON_UUID } from '../shared/sobre-evento';
import type { EstadoDeReceta, RecetaDispensar } from './receta-dispensar';
import { CANTIDAD_MAXIMA_DE_LINEA, type LineaDispensada } from './linea-dispensada';

export const MAXIMO_DE_LINEAS = 200;

export interface DatosDispensacion {
  id: string;
  clinicaId: string;
  sedeId: string;
  recetaId: string;
  dispensadaEn: Date;
  /** Usuario (auxiliar de farmacia) que entregó. */
  dispensadaPor: string;
  lineas: readonly LineaDispensada[];
}

export class Dispensacion {
  readonly id: string;
  readonly clinicaId: string;
  readonly sedeId: string;
  readonly recetaId: string;
  readonly dispensadaEn: Date;
  readonly dispensadaPor: string;
  readonly lineas: readonly LineaDispensada[];

  constructor(datos: DatosDispensacion) {
    for (const [campo, valor] of [
      ['id', datos.id],
      ['clinicaId', datos.clinicaId],
      ['sedeId', datos.sedeId],
      ['recetaId', datos.recetaId],
      ['dispensadaPor', datos.dispensadaPor],
    ] as const) {
      if (!PATRON_UUID.test(valor)) throw new RangeError(`${campo} debe ser un uuid`);
    }
    if (datos.lineas.length === 0) throw new RangeError('La dispensación debe tener una línea');
    this.id = datos.id.toLowerCase();
    this.clinicaId = datos.clinicaId.toLowerCase();
    for (const linea of datos.lineas) {
      if (linea.dispensacionId !== this.id || linea.clinicaId !== this.clinicaId) {
        throw new RangeError('Las líneas deben ser de esta dispensación y de esta clínica');
      }
    }
    this.sedeId = datos.sedeId.toLowerCase();
    this.recetaId = datos.recetaId.toLowerCase();
    this.dispensadaEn = datos.dispensadaEn;
    this.dispensadaPor = datos.dispensadaPor;
    this.lineas = datos.lineas;
  }
}

/**
 * «Vencida» es `venceEn` anterior a `hoy` (día local de la clínica, `YYYY-MM-DD`): el mismo día del
 * vencimiento todavía se puede dispensar.
 */
export const recetaVencida = (receta: Pick<RecetaDispensar, 'venceEn'>, hoy: string): boolean =>
  receta.venceEn < hoy;

/** Una línea del pedido, ya leída: el `itemId` es el de M1 y el lote es nulo si no se indicó. */
export interface LineaPedida {
  itemId: string;
  loteId: string | null;
  /** Texto decimal con 2 decimales, > 0. */
  cantidad: string;
}

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Lee el cuerpo de la petición. Faltas de forma primero (`DATOS_INVALIDOS`, todas juntas con su campo);
 * después las cantidades (`CANTIDAD_INVALIDA`). Lo que depende de la receta, del producto o del lote se
 * revisa después, con ellos en la mano.
 */
export function leerPedidoDeDispensacion(cuerpo: unknown): LineaPedida[] {
  const problemas: DetalleError[] = [];
  const malas: DetalleError[] = [];
  const items = esObjeto(cuerpo) ? cuerpo.items : undefined;
  const lineas: LineaPedida[] = [];
  if (!Array.isArray(items) || items.length === 0) {
    problemas.push({ campo: 'items', problema: 'Debe traer al menos un ítem' });
  } else if (items.length > MAXIMO_DE_LINEAS) {
    problemas.push({ campo: 'items', problema: `Máximo ${MAXIMO_DE_LINEAS} líneas` });
  } else {
    items.forEach((crudo: unknown, i) => {
      const p = `items[${i}]`;
      if (!esObjeto(crudo)) {
        problemas.push({ campo: p, problema: 'Debe ser una línea con itemId, loteId y cantidad' });
        return;
      }
      let ok = true;
      if (typeof crudo.itemId !== 'string' || !PATRON_UUID.test(crudo.itemId)) {
        problemas.push({ campo: `${p}.itemId`, problema: 'Debe ser el identificador de un ítem' });
        ok = false;
      }
      let loteId: string | null = null;
      const l = crudo.loteId;
      if (l !== undefined && l !== null && !(typeof l === 'string' && l.trim() === '')) {
        if (typeof l !== 'string' || !PATRON_UUID.test(l.trim())) {
          problemas.push({
            campo: `${p}.loteId`,
            problema: 'Debe ser el identificador de un lote',
          });
          ok = false;
        } else loteId = l.trim().toLowerCase();
      }
      if (
        !esDecimalTexto(crudo.cantidad, {
          maxDecimales: 2,
          permitirCero: false,
          maximo: CANTIDAD_MAXIMA_DE_LINEA,
        })
      ) {
        malas.push({
          campo: `${p}.cantidad`,
          problema: 'Debe ser un texto decimal mayor que 0 con máximo 2 decimales',
        });
        ok = false;
      }
      if (ok) {
        lineas.push({
          itemId: (crudo.itemId as string).toLowerCase(),
          loteId,
          cantidad: formatearDecimal(crudo.cantidad as string, 2),
        });
      }
    });
  }
  if (problemas.length > 0) throw new DatosInvalidosError(problemas);
  if (malas.length > 0) throw new CantidadInvalidaError(malas);
  return lineas;
}

/** Lo que se entrega de cada ítem (suma de sus líneas), por `itemId` de M1; texto decimal con 2 decimales. */
export function totalesPorItem(lineas: readonly LineaPedida[]): Map<string, string> {
  const sumas = new Map<string, InstanceType<typeof Decimales>>();
  for (const l of lineas) {
    sumas.set(l.itemId, (sumas.get(l.itemId) ?? new Decimales(0)).plus(l.cantidad));
  }
  return new Map([...sumas].map(([itemId, suma]) => [itemId, formatearDecimal(suma, 2)]));
}

/**
 * FR-003: lo que se entrega de un ítem no puede superar lo que tiene pendiente. Revisa la suma de todas
 * sus líneas; lanza `CANTIDAD_EXCEDE_PENDIENTE`.
 */
export function exigirDentroDePendiente(
  receta: RecetaDispensar,
  totales: ReadonlyMap<string, string>,
): void {
  for (const [itemId, total] of totales) {
    const item = receta.items.find((i) => i.itemId === itemId);
    if (item && new Decimales(total).gt(item.cantidadPendiente)) {
      throw new CantidadExcedePendienteError();
    }
  }
}

/**
 * Estado en que queda la receta después de entregar `totales` (por `itemId` de M1): «Dispensada» si
 * todos los ítems dispensables quedan en 0 pendiente; si no, «Parcial». Los ítems «se compra afuera» no
 * cuentan. Una receta sin ítems dispensables no cambia de estado (no se puede entregar nada de ella).
 */
export function estadoTrasEntrega(
  receta: RecetaDispensar,
  totales: ReadonlyMap<string, string>,
): EstadoDeReceta {
  const dispensables = receta.itemsDispensables;
  if (dispensables.length === 0) return receta.estado;
  const todoEntregado = dispensables.every((i) =>
    new Decimales(i.cantidadPendiente).minus(totales.get(i.itemId) ?? '0').lte(0),
  );
  return todoEntregado ? 'DISPENSADA' : 'PARCIAL';
}
