// Feature M1-011
// Ítem de receta (entidad «Ítem de receta»): un medicamento con su cantidad, unidad e indicaciones.
// El producto del catálogo de M4 es opcional: sin él es un medicamento externo (se compra afuera y
// Farmacia no lo dispensa, BR-002). Inmutable: la receta se reemplaza completa mientras es borrador.
// Cantidad como texto decimal con hasta 2 decimales, mayor que 0 (nunca `number`).
import { DatosInvalidosError, type DetalleError } from '../../errors/error-dominio';
import { esDecimalTexto } from '../shared/decimal-texto';
import { PATRON_UUID } from '../shared/sobre-evento';

/** Lo que cabe en `receta_item.cantidad` (numeric(10,2)). */
const MAXIMO_CANTIDAD = '99999999.99';
export const LARGO_MAXIMO_DESCRIPCION = 200;
export const LARGO_MAXIMO_UNIDAD = 30;
export const LARGO_MAXIMO_INDICACIONES = 1000;

export interface DatosItemReceta {
  /** `itemId` del aviso. */
  id: string;
  clinicaId: string;
  recetaId: string;
  /** Nulo si el medicamento no está en el catálogo de M4 (se compra afuera). */
  productoId: string | null;
  descripcion: string;
  /** Texto decimal mayor que 0, hasta 2 decimales. */
  cantidad: string;
  unidad: string;
  indicaciones: string;
}

export class ItemReceta {
  readonly id: string;
  readonly clinicaId: string;
  readonly recetaId: string;
  readonly productoId: string | null;
  readonly descripcion: string;
  readonly cantidad: string;
  readonly unidad: string;
  readonly indicaciones: string;

  constructor(datos: DatosItemReceta) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.recetaId = datos.recetaId;
    this.productoId = datos.productoId;
    this.descripcion = datos.descripcion;
    this.cantidad = datos.cantidad;
    this.unidad = datos.unidad;
    this.indicaciones = datos.indicaciones;
  }

  /** La cantidad como la espera el contrato: sin ceros de más (`"14"`, `"1.5"`). */
  get cantidadParaEvento(): string {
    return normalizarCantidad(this.cantidad);
  }

  /** Un medicamento del catálogo de M4 es el único que Farmacia puede dispensar (BR-002). */
  get esDelCatalogo(): boolean {
    return this.productoId !== null;
  }
}

/** `"14.00"` -> `"14"`, `"1.50"` -> `"1.5"`. */
export function normalizarCantidad(cantidad: string): string {
  return cantidad.includes('.') ? cantidad.replace(/0+$/, '').replace(/\.$/, '') : cantidad;
}

/** Un ítem tal como llega en el cuerpo de la petición (sin validar). */
export interface ItemRecetaPedido {
  productoId?: unknown;
  descripcion?: unknown;
  cantidad?: unknown;
  unidad?: unknown;
  indicaciones?: unknown;
}

/** Un ítem ya validado, listo para guardar. */
export interface ItemRecetaValido {
  productoId: string | null;
  descripcion: string;
  cantidad: string;
  unidad: string;
  indicaciones: string;
}

function textoObligatorio(
  valor: unknown,
  campo: string,
  maximo: number,
  problemas: DetalleError[],
): string {
  if (typeof valor !== 'string' || valor.trim() === '') {
    problemas.push({ campo, problema: 'Es obligatorio' });
    return '';
  }
  if (valor.trim().length > maximo) {
    problemas.push({ campo, problema: `Debe tener máximo ${maximo} caracteres` });
  }
  return valor.trim();
}

/**
 * FR-001: descripción, cantidad mayor que 0, unidad e indicaciones obligatorias; producto del
 * catálogo opcional. Reúne todos los problemas de todos los ítems antes de rechazar (`items[2].unidad`).
 */
export function validarItemsDeReceta(items: readonly ItemRecetaPedido[]): ItemRecetaValido[] {
  const problemas: DetalleError[] = [];
  const validos = items.map((entrada, i) => {
    const propios: DetalleError[] = [];
    const item = typeof entrada === 'object' && entrada !== null ? entrada : {};
    let productoId: string | null = null;
    if (item.productoId !== undefined && item.productoId !== null) {
      if (typeof item.productoId === 'string' && PATRON_UUID.test(item.productoId)) {
        productoId = item.productoId;
      } else {
        propios.push({ campo: 'productoId', problema: 'Debe ser un identificador válido' });
      }
    }
    const descripcion = textoObligatorio(
      item.descripcion,
      'descripcion',
      LARGO_MAXIMO_DESCRIPCION,
      propios,
    );
    if (
      !esDecimalTexto(item.cantidad, {
        maxDecimales: 2,
        permitirCero: false,
        maximo: MAXIMO_CANTIDAD,
      })
    ) {
      propios.push({
        campo: 'cantidad',
        problema: 'Debe ser un texto decimal mayor que 0, con hasta 2 decimales',
      });
    }
    const unidad = textoObligatorio(item.unidad, 'unidad', LARGO_MAXIMO_UNIDAD, propios);
    const indicaciones = textoObligatorio(
      item.indicaciones,
      'indicaciones',
      LARGO_MAXIMO_INDICACIONES,
      propios,
    );
    for (const p of propios)
      problemas.push({ campo: `items[${i}].${p.campo}`, problema: p.problema });
    return { productoId, descripcion, cantidad: item.cantidad as string, unidad, indicaciones };
  });
  if (problemas.length > 0) throw new DatosInvalidosError(problemas);
  return validos;
}
