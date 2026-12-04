// Feature M4-004
// Kardex de un producto en una sede: filtros válidos (producto, rango de fechas de como máximo un año
// y lote opcional) y la línea que se muestra. Sin NestJS ni Prisma.
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { esFechaYmd } from '../shared/fechas';
import { PATRON_UUID } from '../shared/sobre-evento';
import type { MovimientoInventario } from './movimiento-inventario';

/** Un rango de kardex abarca como máximo 365 días de diferencia entre `desde` y `hasta`. */
export const DIAS_MAXIMOS_DE_KARDEX = 365;

export interface ConsultaDeKardexValida {
  productoId: string;
  /** Día local, incluido. */
  desde: string;
  /** Día local, incluido. */
  hasta: string;
  loteId?: string;
}

/** Línea del kardex: el movimiento y el código del lote que movió. */
export interface LineaDeKardex {
  movimiento: MovimientoInventario;
  codigoLote: string;
}

const MILISEGUNDOS_POR_DIA = 86_400_000;

function aUtc(fecha: string): number {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  return Date.UTC(anio, mes - 1, dia);
}

/** Días entre dos fechas `AAAA-MM-DD` (calendario, sin zona). */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aUtc(hasta) - aUtc(desde)) / MILISEGUNDOS_POR_DIA);
}

/** El día siguiente de `AAAA-MM-DD` (calendario, sin zona). */
export function diaSiguiente(fecha: string): string {
  return new Date(aUtc(fecha) + MILISEGUNDOS_POR_DIA).toISOString().slice(0, 10);
}

const vacio = (v: unknown) =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/** Valida el filtro; junta todas las faltas en un `DATOS_INVALIDOS`. */
export function validarConsultaDeKardex(entrada: {
  productoId?: unknown;
  desde?: unknown;
  hasta?: unknown;
  loteId?: unknown;
}): ConsultaDeKardexValida {
  const problemas: DetalleError[] = [];
  const uuid = (valor: unknown, campo: string, texto: string): string | undefined => {
    if (typeof valor === 'string' && PATRON_UUID.test(valor.trim())) return valor.trim();
    problemas.push({ campo, problema: texto });
    return undefined;
  };
  const fecha = (valor: unknown, campo: string): string | undefined => {
    if (typeof valor === 'string' && esFechaYmd(valor.trim())) return valor.trim();
    problemas.push({
      campo,
      problema: vacio(valor) ? 'Es obligatoria' : 'Debe ser una fecha AAAA-MM-DD',
    });
    return undefined;
  };
  const productoId = uuid(
    entrada.productoId,
    'productoId',
    'Debe ser el identificador de un producto',
  );
  const desde = fecha(entrada.desde, 'desde');
  const hasta = fecha(entrada.hasta, 'hasta');
  let loteId: string | undefined;
  if (!vacio(entrada.loteId)) {
    loteId = uuid(entrada.loteId, 'loteId', 'Debe ser el identificador de un lote');
  }
  if (desde && hasta) {
    if (desde > hasta) {
      problemas.push({ campo: 'hasta', problema: 'No puede ser anterior a la fecha desde' });
    } else if (diasEntre(desde, hasta) > DIAS_MAXIMOS_DE_KARDEX) {
      problemas.push({ campo: 'hasta', problema: 'El rango del kardex no puede pasar de un año' });
    }
  }
  if (problemas.length > 0 || !productoId || !desde || !hasta) {
    throw new DatosInvalidosError(problemas);
  }
  return { productoId, desde, hasta, ...(loteId ? { loteId } : {}) };
}
