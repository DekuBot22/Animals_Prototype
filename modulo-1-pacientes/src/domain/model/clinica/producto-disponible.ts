// Feature M1-008
// Producto disponible: los datos de Farmacia (M4, servicio S-M4-01) que una línea de insumo
// necesita. M1 NO guarda copia del catálogo de M4 (caso límite de la spec): este modelo vive solo
// lo que dura la consulta, y la línea que se registre después copia lo que necesite.
// `productoDisponibleDesde` valida la respuesta de M4 al pie de la letra del contrato y NUNCA
// sustituye un dato que falta o viene mal por un valor supuesto (FR-004): si algo no cumple,
// lanza `RespuestaDeFarmaciaInvalidaError` y el cliente lo trata como «Farmacia no disponible».
import { esFechaYmd } from '../shared/fechas';
import { esDecimalTexto, esImporteTexto } from '../shared/decimal-texto';
import { CATEGORIAS_DE_IMPUESTO, type CategoriaDeImpuesto } from '../catalogos/servicio-clinico';

/** Las cinco categorías que M4 puede devolver (S-M4-01). */
export const CATEGORIAS_DE_PRODUCTO = [
  'MEDICAMENTO',
  'VACUNA',
  'INSUMO',
  'ALIMENTO',
  'ACCESORIO',
] as const;
export type CategoriaDeProducto = (typeof CATEGORIAS_DE_PRODUCTO)[number];

/** Las que la atención clínica puede buscar (filtro `categoria` del endpoint de M1). */
export const CATEGORIAS_BUSCABLES = ['MEDICAMENTO', 'VACUNA', 'INSUMO'] as const;
export type CategoriaBuscable = (typeof CATEGORIAS_BUSCABLES)[number];

export interface LoteDisponible {
  loteId: string;
  codigoLote: string;
  /** `YYYY-MM-DD`. */
  fechaVencimiento: string;
  /** Texto decimal; puede ser 0 o negativo (hecho físico que se registra con advertencia). */
  cantidadDisponible: string;
}

export interface ProductoDisponible {
  productoId: string;
  codigo: string;
  nombre: string;
  presentacion: string;
  categoria: CategoriaDeProducto;
  unidad: string;
  requiereReceta: boolean;
  facturableEnAtencion: boolean;
  manejaLote: boolean;
  /** Importe como texto decimal con hasta 2 decimales (M4 es el dueño del precio, BR-001). */
  precioBase: string;
  categoriaImpuesto: CategoriaDeImpuesto;
  /** Texto decimal de la sede; puede ser negativo. */
  existenciaSede: string;
  /** De la sede, en el orden FEFO en que los entrega M4 (no se reordenan). */
  lotes: LoteDisponible[];
}

export class RespuestaDeFarmaciaInvalidaError extends Error {
  constructor(motivo: string) {
    super(`Respuesta de Farmacia fuera del contrato: ${motivo}`);
    this.name = 'RespuestaDeFarmaciaInvalidaError';
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CANTIDAD = { maxDecimales: 2, permitirNegativo: true } as const;

function objeto(valor: unknown, donde: string): Record<string, unknown> {
  if (valor === null || typeof valor !== 'object' || Array.isArray(valor))
    throw new RespuestaDeFarmaciaInvalidaError(`${donde} no es un objeto`);
  return valor as Record<string, unknown>;
}

function textoNoVacio(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || valor.trim() === '')
    throw new RespuestaDeFarmaciaInvalidaError(`${campo} no es un texto`);
  return valor;
}

function logico(valor: unknown, campo: string): boolean {
  if (typeof valor !== 'boolean')
    throw new RespuestaDeFarmaciaInvalidaError(`${campo} no es booleano`);
  return valor;
}

function uuid(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || !UUID.test(valor))
    throw new RespuestaDeFarmaciaInvalidaError(`${campo} no es un uuid`);
  return valor;
}

function loteDesde(valor: unknown, indice: number): LoteDisponible {
  const donde = `lotes[${indice}]`;
  const lote = objeto(valor, donde);
  if (!esFechaYmd(lote.fechaVencimiento))
    throw new RespuestaDeFarmaciaInvalidaError(`${donde}.fechaVencimiento no es YYYY-MM-DD`);
  if (!esDecimalTexto(lote.cantidadDisponible, CANTIDAD))
    throw new RespuestaDeFarmaciaInvalidaError(
      `${donde}.cantidadDisponible no es un decimal como texto`,
    );
  return {
    loteId: uuid(lote.loteId, `${donde}.loteId`),
    codigoLote: textoNoVacio(lote.codigoLote, `${donde}.codigoLote`),
    fechaVencimiento: lote.fechaVencimiento,
    cantidadDisponible: lote.cantidadDisponible,
  };
}

/** Valida un producto de M4 y devuelve solo los campos del contrato. */
export function productoDisponibleDesde(valor: unknown): ProductoDisponible {
  const p = objeto(valor, 'producto');
  if (!(CATEGORIAS_DE_PRODUCTO as readonly unknown[]).includes(p.categoria))
    throw new RespuestaDeFarmaciaInvalidaError('categoria desconocida');
  if (!esImporteTexto(p.precioBase))
    throw new RespuestaDeFarmaciaInvalidaError(
      'precioBase no es un importe decimal como texto (hasta 2 decimales)',
    );
  if (!(CATEGORIAS_DE_IMPUESTO as readonly unknown[]).includes(p.categoriaImpuesto))
    throw new RespuestaDeFarmaciaInvalidaError('categoriaImpuesto desconocida');
  if (!esDecimalTexto(p.existenciaSede, CANTIDAD))
    throw new RespuestaDeFarmaciaInvalidaError('existenciaSede no es un decimal como texto');
  if (typeof p.presentacion !== 'string')
    throw new RespuestaDeFarmaciaInvalidaError('presentacion no es un texto');
  if (!Array.isArray(p.lotes)) throw new RespuestaDeFarmaciaInvalidaError('lotes no es una lista');

  return {
    productoId: uuid(p.productoId, 'productoId'),
    codigo: textoNoVacio(p.codigo, 'codigo'),
    nombre: textoNoVacio(p.nombre, 'nombre'),
    presentacion: p.presentacion,
    categoria: p.categoria as CategoriaDeProducto,
    unidad: textoNoVacio(p.unidad, 'unidad'),
    requiereReceta: logico(p.requiereReceta, 'requiereReceta'),
    facturableEnAtencion: logico(p.facturableEnAtencion, 'facturableEnAtencion'),
    manejaLote: logico(p.manejaLote, 'manejaLote'),
    precioBase: p.precioBase,
    categoriaImpuesto: p.categoriaImpuesto as CategoriaDeImpuesto,
    existenciaSede: p.existenciaSede,
    lotes: p.lotes.map(loteDesde),
  };
}

export interface ResultadoDeBusquedaDeProductos {
  items: ProductoDisponible[];
  pagina: number;
  tamanoPagina: number;
  /** Solo si M4 lo informa; M1 no lo calcula ni lo supone. */
  total?: number;
}

/** Valida la respuesta de la búsqueda de M4: `items` es obligatorio; `total`, si viene, entero. */
export function resultadoDeBusquedaDesde(
  valor: unknown,
  pagina: number,
  tamanoPagina: number,
): ResultadoDeBusquedaDeProductos {
  const cuerpo = objeto(valor, 'respuesta');
  if (!Array.isArray(cuerpo.items))
    throw new RespuestaDeFarmaciaInvalidaError('items no es una lista');
  const resultado: ResultadoDeBusquedaDeProductos = {
    items: cuerpo.items.map(productoDisponibleDesde),
    pagina,
    tamanoPagina,
  };
  if (cuerpo.total !== undefined) {
    if (!Number.isInteger(cuerpo.total) || (cuerpo.total as number) < 0)
      throw new RespuestaDeFarmaciaInvalidaError('total no es un entero');
    resultado.total = cuerpo.total as number;
  }
  return resultado;
}
