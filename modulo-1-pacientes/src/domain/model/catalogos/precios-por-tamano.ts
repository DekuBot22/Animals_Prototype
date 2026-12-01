// Feature M1-002
// Precios opcionales por tamaño de la mascota (FR-001, FR-005). Solo los tamaños con precio propio
// aparecen; para los demás vale el precio base. Inmutable.
import { DatosInvalidosError } from '../../errors/error-dominio';
import { PrecioBase } from './precio-base';

export const TAMANOS_CON_PRECIO = ['PEQUENO', 'MEDIANO', 'GRANDE', 'GIGANTE'] as const;
export type TamanoConPrecio = (typeof TAMANOS_CON_PRECIO)[number];
export type PreciosPorTamanoTexto = Partial<Record<TamanoConPrecio, string>>;

export class PreciosPorTamano {
  private constructor(private readonly precios: ReadonlyMap<TamanoConPrecio, PrecioBase>) {}

  static vacio(): PreciosPorTamano {
    return new PreciosPorTamano(new Map());
  }

  /** `null`/`undefined` = sin precios por tamaño. Un tamaño desconocido es `DATOS_INVALIDOS`; un importe malo, `PRECIO_INVALIDO`. */
  static de(entrada: unknown): PreciosPorTamano {
    if (entrada === undefined || entrada === null) return PreciosPorTamano.vacio();
    if (typeof entrada !== 'object' || Array.isArray(entrada)) {
      throw new DatosInvalidosError([
        {
          campo: 'preciosPorTamano',
          problema: 'Debe ser un objeto con los tamaños que tienen precio',
        },
      ]);
    }
    const crudo = entrada as Record<string, unknown>;
    const desconocidos = Object.keys(crudo).filter(
      (clave) => !(TAMANOS_CON_PRECIO as readonly string[]).includes(clave),
    );
    if (desconocidos.length > 0) {
      throw new DatosInvalidosError(
        desconocidos.map((clave) => ({
          campo: `preciosPorTamano.${clave}`,
          problema: `Tamaño desconocido; use ${TAMANOS_CON_PRECIO.join(', ')}`,
        })),
      );
    }
    const precios = new Map<TamanoConPrecio, PrecioBase>();
    for (const tamano of TAMANOS_CON_PRECIO) {
      if (crudo[tamano] === undefined) continue;
      precios.set(tamano, PrecioBase.de(crudo[tamano], `preciosPorTamano.${tamano}`));
    }
    return new PreciosPorTamano(precios);
  }

  /**
   * FR-005: el precio del tamaño si tiene uno propio; si no (o si la mascota no tiene tamaño, por
   * ejemplo `NO_APLICA`), el precio base. Es la regla que usa M1-010 al finalizar una atención.
   */
  resolverPrecio(base: PrecioBase, tamano?: string | null): PrecioBase {
    const propio = tamano ? this.precios.get(tamano as TamanoConPrecio) : undefined;
    return propio ?? base;
  }

  igual(otro: PreciosPorTamano): boolean {
    if (this.precios.size !== otro.precios.size) return false;
    for (const [tamano, precio] of this.precios) {
      const del = otro.precios.get(tamano);
      if (!del || !del.igual(precio)) return false;
    }
    return true;
  }

  /** Para persistir y responder: solo los tamaños con precio, en el orden de `TAMANOS_CON_PRECIO`. */
  aObjeto(): PreciosPorTamanoTexto {
    const salida: PreciosPorTamanoTexto = {};
    for (const tamano of TAMANOS_CON_PRECIO) {
      const precio = this.precios.get(tamano);
      if (precio) salida[tamano] = precio.valor;
    }
    return salida;
  }
}
