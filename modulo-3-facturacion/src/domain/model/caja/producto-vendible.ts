// Feature M3-007
// Feature M3-008
import { invalido, logico, objeto, opcion, texto, uuid } from '../shared/campos-contrato';
import { esDecimalTexto, esImporteTexto } from '../shared/decimal-texto';
import { esFechaYmd } from '../shared/fechas';
import { TAMANO_PAGINA_MAXIMO, type Pagina } from '../shared/paginacion';

const categorias = ['MEDICAMENTO', 'VACUNA', 'INSUMO', 'ALIMENTO', 'ACCESORIO'] as const;
const impuestos = ['GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO'] as const;
export interface LoteDisponible {
  loteId: string;
  codigoLote: string;
  fechaVencimiento: string;
  cantidadDisponible: string;
}
export interface ProductoVendible {
  productoId: string;
  codigo: string;
  nombre: string;
  presentacion: string;
  categoria: (typeof categorias)[number];
  unidad: string;
  requiereReceta: boolean;
  facturableEnAtencion: boolean;
  manejaLote: boolean;
  precioBase: string;
  categoriaImpuesto: (typeof impuestos)[number];
  existenciaSede: string;
  lotes: LoteDisponible[];
}

function cantidad(valor: unknown, campo: string): string {
  return esDecimalTexto(valor, { maxDecimales: 2, permitirNegativo: true })
    ? valor
    : invalido(campo);
}
function loteDesde(valor: unknown): LoteDisponible {
  const l = objeto(valor, 'lote');
  if (!esFechaYmd(l.fechaVencimiento)) invalido('fechaVencimiento');
  if (l.codigoLote === 'SIN-LOTE') invalido('codigoLote');
  return {
    loteId: uuid(l.loteId, 'loteId'),
    codigoLote: texto(l.codigoLote, 'codigoLote'),
    fechaVencimiento: l.fechaVencimiento,
    cantidadDisponible: cantidad(l.cantidadDisponible, 'cantidadDisponible'),
  };
}
export function productoVendibleDesde(valor: unknown): ProductoVendible {
  const p = objeto(valor, 'producto');
  if (!esImporteTexto(p.precioBase)) invalido('precioBase');
  const unidad = texto(p.unidad, 'unidad');
  if (!unidad.trim()) invalido('unidad');
  const manejaLote = logico(p.manejaLote, 'manejaLote');
  if (!Array.isArray(p.lotes) || (!manejaLote && p.lotes.length > 0)) invalido('lotes');
  return {
    productoId: uuid(p.productoId, 'productoId'),
    codigo: texto(p.codigo, 'codigo'),
    nombre: texto(p.nombre, 'nombre'),
    presentacion: texto(p.presentacion, 'presentacion'),
    categoria: opcion(p.categoria, categorias, 'categoria'),
    unidad,
    requiereReceta: logico(p.requiereReceta, 'requiereReceta'),
    facturableEnAtencion: logico(p.facturableEnAtencion, 'facturableEnAtencion'),
    manejaLote,
    precioBase: p.precioBase,
    categoriaImpuesto: opcion(p.categoriaImpuesto, impuestos, 'categoriaImpuesto'),
    existenciaSede: cantidad(p.existenciaSede, 'existenciaSede'),
    lotes: p.lotes.map(loteDesde),
  };
}

function entero(valor: unknown, minimo: number, campo: string): number {
  return typeof valor === 'number' && Number.isSafeInteger(valor) && valor >= minimo
    ? valor
    : invalido(campo);
}
export function paginaProductosDesde(valor: unknown): Pagina<ProductoVendible> {
  const p = objeto(valor, 'página');
  if (!Array.isArray(p.items)) invalido('items');
  const pagina = entero(p.pagina, 1, 'pagina');
  const tamanoPagina = entero(p.tamanoPagina, 1, 'tamanoPagina');
  const total = entero(p.total, 0, 'total');
  if (
    tamanoPagina > TAMANO_PAGINA_MAXIMO ||
    p.items.length > tamanoPagina ||
    p.items.length > total
  )
    invalido('paginación');
  return { items: p.items.map(productoVendibleDesde), pagina, tamanoPagina, total };
}
