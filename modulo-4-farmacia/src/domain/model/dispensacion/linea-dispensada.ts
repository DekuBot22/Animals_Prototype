// Feature M4-009
// Línea dispensada: lo que se entregó de un ítem de la receta, de un lote, con el precio base y la
// categoría de impuesto vigentes del producto al entregar (FR-004). Los productos sin manejo de lote
// salen del lote técnico `SIN-LOTE` de la sede: el lote existe (se descuenta de él) pero en el aviso a
// M3 `loteId` y `codigoLote` van en `null` (decisión de diseño por confirmar, contrato de la raíz).
import { CATEGORIAS_DE_IMPUESTO, type CategoriaImpuesto } from '../catalogo/producto';
import { CODIGO_LOTE_TECNICO } from '../inventario/lote';
import {
  Decimales,
  esDecimalTexto,
  esImporteTexto,
  formatearDecimal,
} from '../shared/decimal-texto';
import { PATRON_UUID } from '../shared/sobre-evento';

/** Tope de `NUMERIC(10,2)` de la cantidad de la línea. */
export const CANTIDAD_MAXIMA_DE_LINEA = '99999999.99';

export interface DatosLineaDispensada {
  /** `lineaId` del aviso: clave de idempotencia de la línea en M3 y origen del movimiento del kardex. */
  id: string;
  clinicaId: string;
  dispensacionId: string;
  /** PK de `receta_item_por_dispensar` (no el `itemId` de M1). */
  itemId: string;
  productoId: string;
  /** Lote del que se descontó; para un producto sin manejo de lote es el técnico `SIN-LOTE`. */
  loteId: string;
  codigoLote: string;
  /** Texto decimal > 0, máximo 2 decimales. */
  cantidad: string;
  /** Precio unitario vigente del producto (texto decimal, 2 decimales). */
  precioBase: string;
  categoriaImpuesto: CategoriaImpuesto;
  /** Para el aviso (no se guarda en la tabla): nombre y unidad del producto al entregar. */
  nombre: string;
  unidad: string;
}

export class LineaDispensada {
  readonly id: string;
  readonly clinicaId: string;
  readonly dispensacionId: string;
  readonly itemId: string;
  readonly productoId: string;
  readonly loteId: string;
  readonly codigoLote: string;
  readonly cantidad: string;
  readonly precioBase: string;
  readonly categoriaImpuesto: CategoriaImpuesto;
  readonly nombre: string;
  readonly unidad: string;

  constructor(datos: DatosLineaDispensada) {
    for (const [campo, valor] of [
      ['id', datos.id],
      ['clinicaId', datos.clinicaId],
      ['dispensacionId', datos.dispensacionId],
      ['itemId', datos.itemId],
      ['productoId', datos.productoId],
      ['loteId', datos.loteId],
    ] as const) {
      if (!PATRON_UUID.test(valor)) throw new RangeError(`${campo} debe ser un uuid`);
    }
    if (datos.codigoLote.trim() === '') throw new RangeError('El código de lote es obligatorio');
    if (
      !esDecimalTexto(datos.cantidad, {
        maxDecimales: 2,
        permitirCero: false,
        maximo: CANTIDAD_MAXIMA_DE_LINEA,
      })
    ) {
      throw new RangeError('La cantidad debe ser un decimal > 0 con máximo 2 decimales');
    }
    if (!esImporteTexto(datos.precioBase)) {
      throw new RangeError('El precio base debe ser un importe >= 0 con máximo 2 decimales');
    }
    if (!(CATEGORIAS_DE_IMPUESTO as readonly string[]).includes(datos.categoriaImpuesto)) {
      throw new RangeError('La categoría de impuesto no es válida');
    }
    this.id = datos.id.toLowerCase();
    this.clinicaId = datos.clinicaId.toLowerCase();
    this.dispensacionId = datos.dispensacionId.toLowerCase();
    this.itemId = datos.itemId.toLowerCase();
    this.productoId = datos.productoId.toLowerCase();
    this.loteId = datos.loteId.toLowerCase();
    this.codigoLote = datos.codigoLote;
    this.cantidad = formatearDecimal(datos.cantidad, 2);
    this.precioBase = formatearDecimal(datos.precioBase, 2);
    this.categoriaImpuesto = datos.categoriaImpuesto;
    this.nombre = datos.nombre;
    this.unidad = datos.unidad;
  }

  /** Salió del lote técnico: el producto no maneja lote. */
  get esSinLote(): boolean {
    return this.codigoLote === CODIGO_LOTE_TECNICO;
  }

  /** La cantidad como la recibe `movimientos.mover` para una salida (negativa, 2 decimales). */
  get cantidadConSigno(): string {
    return formatearDecimal(new Decimales(this.cantidad).negated(), 2);
  }
}
