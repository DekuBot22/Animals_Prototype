// Feature M1-002
// Entrada del historial de precios (FR-003, NFR-001): el valor anterior y el nuevo del precio base
// y de los precios por tamaño, quién lo cambió y cuándo. Solo se agrega; nunca se edita ni se borra.
import { PrecioBase } from './precio-base';
import { PreciosPorTamano } from './precios-por-tamano';
import type { ServicioClinico } from './servicio-clinico';

export interface DatosHistorialPrecio {
  id: string;
  clinicaId: string;
  servicioId: string;
  precioAnterior: PrecioBase;
  precioNuevo: PrecioBase;
  preciosPorTamanoAnterior: PreciosPorTamano;
  preciosPorTamanoNuevo: PreciosPorTamano;
  cambiadoPor: string;
  cambiadoPorNombre: string;
  /** Nulo mientras no se ha guardado (lo pone la base con `now()`). */
  cambiadoEn: Date | null;
}

export class HistorialPrecio {
  readonly id: string;
  readonly clinicaId: string;
  readonly servicioId: string;
  readonly precioAnterior: PrecioBase;
  readonly precioNuevo: PrecioBase;
  readonly preciosPorTamanoAnterior: PreciosPorTamano;
  readonly preciosPorTamanoNuevo: PreciosPorTamano;
  readonly cambiadoPor: string;
  readonly cambiadoPorNombre: string;
  readonly cambiadoEn: Date | null;

  constructor(datos: DatosHistorialPrecio) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.servicioId = datos.servicioId;
    this.precioAnterior = datos.precioAnterior;
    this.precioNuevo = datos.precioNuevo;
    this.preciosPorTamanoAnterior = datos.preciosPorTamanoAnterior;
    this.preciosPorTamanoNuevo = datos.preciosPorTamanoNuevo;
    this.cambiadoPor = datos.cambiadoPor;
    this.cambiadoPorNombre = datos.cambiadoPorNombre;
    this.cambiadoEn = datos.cambiadoEn;
  }

  /** La entrada de un cambio de precio de `antes` a `despues`. */
  static registrar(params: {
    id: string;
    antes: ServicioClinico;
    despues: ServicioClinico;
    cambiadoPor: string;
    cambiadoPorNombre: string;
  }): HistorialPrecio {
    return new HistorialPrecio({
      id: params.id,
      clinicaId: params.despues.clinicaId,
      servicioId: params.despues.id,
      precioAnterior: params.antes.precioBase,
      precioNuevo: params.despues.precioBase,
      preciosPorTamanoAnterior: params.antes.preciosPorTamano,
      preciosPorTamanoNuevo: params.despues.preciosPorTamano,
      cambiadoPor: params.cambiadoPor,
      cambiadoPorNombre: params.cambiadoPorNombre,
      cambiadoEn: null,
    });
  }
}
