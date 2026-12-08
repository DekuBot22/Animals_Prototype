// Feature M1-009
// Líneas de una atención (entidad «Línea de servicio / insumo»): lo aplicado, cada una con un
// identificador propio y estable (`lineaId`, NFR-003) para que M3 y M4 no procesen dos veces la misma
// línea. Las agrega M1-010; esta feature las lee al finalizar, congela el precio de cada servicio
// (BR-002) y las informa en el aviso. Inmutables.
import type { CategoriaDeImpuesto, CategoriaDeServicio } from '../catalogos/servicio-clinico';
import { aDecimal } from '../shared/decimal-texto';

export interface DatosLineaServicio {
  /** `lineaId`: clave de idempotencia de la línea. */
  id: string;
  clinicaId: string;
  atencionId: string;
  servicioId: string;
  /** Copia del catálogo al agregar la línea. */
  codigo: string;
  nombre: string;
  categoriaServicio: CategoriaDeServicio;
  cantidad: number;
  /** Nulo en borrador; texto decimal con 2 decimales una vez congelado al finalizar. */
  precioBase: string | null;
  categoriaImpuesto: CategoriaDeImpuesto;
  requiereConsentimiento: boolean;
}

export class LineaServicio {
  readonly id: string;
  readonly clinicaId: string;
  readonly atencionId: string;
  readonly servicioId: string;
  readonly codigo: string;
  readonly nombre: string;
  readonly categoriaServicio: CategoriaDeServicio;
  readonly cantidad: number;
  readonly precioBase: string | null;
  readonly categoriaImpuesto: CategoriaDeImpuesto;
  readonly requiereConsentimiento: boolean;

  constructor(datos: DatosLineaServicio) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.atencionId = datos.atencionId;
    this.servicioId = datos.servicioId;
    this.codigo = datos.codigo;
    this.nombre = datos.nombre;
    this.categoriaServicio = datos.categoriaServicio;
    this.cantidad = datos.cantidad;
    this.precioBase = datos.precioBase;
    this.categoriaImpuesto = datos.categoriaImpuesto;
    this.requiereConsentimiento = datos.requiereConsentimiento;
  }

  /** BR-002: el precio se congela al finalizar, no al agregar. */
  conPrecioCongelado(precioBase: string): LineaServicio {
    return new LineaServicio({ ...this, precioBase });
  }
}

export interface DatosLineaInsumo {
  /** `lineaId`: clave de idempotencia de la línea. */
  id: string;
  clinicaId: string;
  atencionId: string;
  productoId: string;
  /** Nulos si el producto no maneja lote (decisión de diseño por confirmar, ver contratos). */
  loteId: string | null;
  codigoLote: string | null;
  nombre: string;
  categoriaProducto: string;
  unidad: string;
  /** Texto decimal mayor que 0 (hasta 2 decimales). */
  cantidad: string;
  facturable: boolean;
  /** Texto decimal con 2 decimales: el precio unitario de M4 al registrar el insumo. */
  precioBase: string;
  categoriaImpuesto: CategoriaDeImpuesto;
  /** Solo vacunas (M1-010). */
  dosisCodigo: string | null;
  /** `YYYY-MM-DD`. Solo vacunas (M1-010). */
  proximaDosisFecha: string | null;
}

export class LineaInsumo {
  readonly id: string;
  readonly clinicaId: string;
  readonly atencionId: string;
  readonly productoId: string;
  readonly loteId: string | null;
  readonly codigoLote: string | null;
  readonly nombre: string;
  readonly categoriaProducto: string;
  readonly unidad: string;
  readonly cantidad: string;
  readonly facturable: boolean;
  readonly precioBase: string;
  readonly categoriaImpuesto: CategoriaDeImpuesto;
  readonly dosisCodigo: string | null;
  readonly proximaDosisFecha: string | null;

  constructor(datos: DatosLineaInsumo) {
    this.id = datos.id;
    this.clinicaId = datos.clinicaId;
    this.atencionId = datos.atencionId;
    this.productoId = datos.productoId;
    this.loteId = datos.loteId;
    this.codigoLote = datos.codigoLote;
    this.nombre = datos.nombre;
    this.categoriaProducto = datos.categoriaProducto;
    this.unidad = datos.unidad;
    this.cantidad = datos.cantidad;
    this.facturable = datos.facturable;
    this.precioBase = datos.precioBase;
    this.categoriaImpuesto = datos.categoriaImpuesto;
    this.dosisCodigo = datos.dosisCodigo;
    this.proximaDosisFecha = datos.proximaDosisFecha;
  }

  /** La cantidad como la espera el contrato: sin ceros de más (`"1"`, `"1.5"`). */
  get cantidadParaEvento(): string {
    return aDecimal(this.cantidad).toFixed();
  }
}
