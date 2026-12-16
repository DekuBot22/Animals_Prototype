// Feature M3-008
import { randomUUID } from 'node:crypto';
import { DatosInvalidosError } from '../../errors/error-dominio';
import { ProductoRequiereRecetaError } from '../../errors/producto-requiere-receta.error';
import { VentaSinItemsError } from '../../errors/venta-sin-items.error';
import {
  adquirienteOtro,
  CONSUMIDOR_FINAL,
  leerSolicitudAdquiriente,
} from '../facturas/adquiriente-factura';
import type { CargoDeCuenta } from '../facturas/cuenta';
import { Decimales, esDecimalTexto } from '../shared/decimal-texto';
import { PATRON_UUID } from '../shared/sobre-evento';
import type { ProductoVendible } from './producto-vendible';

interface ItemVenta {
  productoId: string;
  cantidad: string;
}
export interface VentaMostradorRegistradaDatos {
  ventaId: string;
  sedeId: string;
  registradaEn: string;
  items: (ItemVenta & { lineaId: string; unidad: string })[];
}
export interface VentaMostrador {
  ventaId: string;
  clinicaId: string;
  sedeId: string;
  sesionCajaId: string;
  facturaId: string;
  registradaPor: string;
}
export type CargoVenta = Omit<CargoDeCuenta, 'fechaServicio'> & {
  codigo: string;
  origenLinea: string;
};
export interface AdvertenciaVenta {
  productoId: string;
  codigo: 'EXISTENCIA_INSUFICIENTE';
}

function invalido(campo: string, problema: string): never {
  throw new DatosInvalidosError([{ campo, problema }]);
}

export function leerItems(items: unknown): ItemVenta[] {
  if (!Array.isArray(items)) invalido('items', 'Indique la lista de productos.');
  if (!items.length) throw new VentaSinItemsError();
  if (items.length > 100) invalido('items', 'Agregue hasta 100 productos.');
  const vistos = new Set<string>();
  return items.map((item: unknown, i) => {
    const campo = `items[${i}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item))
      invalido(campo, 'Indique un producto y su cantidad.');
    const { productoId, cantidad } = item as Record<string, unknown>;
    if (typeof productoId !== 'string' || !PATRON_UUID.test(productoId))
      invalido(campo + '.productoId', 'Seleccione un producto válido.');
    const id = productoId.toLowerCase();
    if (vistos.has(id)) invalido(campo + '.productoId', 'El producto ya está en la venta.');
    vistos.add(id);
    if (!esDecimalTexto(cantidad, { maxDecimales: 2, permitirCero: false, maximo: '99999999.99' }))
      invalido(
        campo + '.cantidad',
        'Indique una cantidad positiva de hasta 99999999.99 con máximo dos decimales.',
      );
    return { productoId: id, cantidad };
  });
}

export function adquirienteVenta(valor: unknown) {
  if (
    valor &&
    typeof valor === 'object' &&
    !Array.isArray(valor) &&
    (!('tipo' in valor) || (valor.tipo !== 'CONSUMIDOR_FINAL' && valor.tipo !== 'OTRO'))
  )
    invalido('adquiriente.tipo', 'Seleccione Consumidor final u Otro.');
  const solicitud = leerSolicitudAdquiriente(valor ?? { tipo: 'CONSUMIDOR_FINAL' });
  return solicitud.tipo === 'OTRO' ? adquirienteOtro(solicitud) : CONSUMIDOR_FINAL;
}

export function prepararLinea(
  ventaId: string,
  sedeId: string,
  item: ItemVenta,
  producto: ProductoVendible,
) {
  if (producto.requiereReceta) throw new ProductoRequiereRecetaError();
  const lineaId = randomUUID();
  const cargo: CargoVenta = {
    cargoId: randomUUID(),
    sedeId,
    origen: 'VENTA_MOSTRADOR',
    origenId: ventaId,
    origenLinea: lineaId,
    tipo: 'PRODUCTO',
    codigo: producto.codigo,
    descripcion: producto.nombre,
    cantidad: item.cantidad,
    precioUnitario: producto.precioBase,
    categoriaImpuesto: producto.categoriaImpuesto,
    tutorId: null,
    tutorNombre: null,
    tutorTipoDocumento: null,
    tutorNumeroDocumento: null,
    mascotaId: null,
    mascotaNombre: null,
    hospitalizacionId: null,
    recargoTipo: null,
    recargoPorcentaje: null,
    recargoValor: null,
    estado: 'PENDIENTE',
  };
  const aviso: AdvertenciaVenta | null = new Decimales(producto.existenciaSede).lt(item.cantidad)
    ? { productoId: item.productoId, codigo: 'EXISTENCIA_INSUFICIENTE' }
    : null;
  return { cargo, aviso, detalle: { ...item, lineaId, unidad: producto.unidad } };
}
