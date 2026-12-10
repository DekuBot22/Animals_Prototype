// Feature M2-002
import type { CategoriaImpuesto, Jaula } from './jaula';

export interface CambioTarifa {
  clinicaId: string;
  jaulaId: string;
  tarifaAnterior: string;
  tarifaNueva: string;
  categoriaAnterior: CategoriaImpuesto;
  categoriaNueva: CategoriaImpuesto;
  cambiadoPor: string;
}

export interface EntradaHistorialTarifa extends CambioTarifa {
  historialId: string;
  cambiadoEn: Date;
}

export class HistorialTarifa {
  static registrar(antes: Jaula, despues: Jaula, cambiadoPor: string): CambioTarifa | null {
    const { tarifaNoche: tarifaAnterior, categoriaImpuesto: categoriaAnterior } = antes.datos;
    const { tarifaNoche: tarifaNueva, categoriaImpuesto: categoriaNueva } = despues.datos;
    if (tarifaAnterior === tarifaNueva && categoriaAnterior === categoriaNueva) return null;
    return {
      clinicaId: antes.datos.clinicaId,
      jaulaId: antes.datos.jaulaId,
      tarifaAnterior,
      tarifaNueva,
      categoriaAnterior,
      categoriaNueva,
      cambiadoPor,
    };
  }
}
