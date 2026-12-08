// Feature M4-012
import { DatosInvalidosError, VersionEnConflictoError } from '../../errors/error-dominio';
import { OrdenNoEditableError } from '../../errors/orden-no-editable.error';
import { OrdenSinItemsError } from '../../errors/orden-sin-items.error';
import { ProductoNoEstaEnLaOrdenError } from '../../errors/producto-no-esta-en-la-orden.error';
import { IMPORTE_MAXIMO, type ItemValidado } from '../inventario/entrada-mercancia';
import { Decimales, esDecimalTexto } from '../shared/decimal-texto';

export const ESTADOS_DE_ORDEN = [
  'BORRADOR',
  'ENVIADA',
  'RECIBIDA_PARCIAL',
  'RECIBIDA',
  'CANCELADA',
] as const;

export type EstadoDeOrden = (typeof ESTADOS_DE_ORDEN)[number];

export interface ItemDeBorrador {
  productoId: string;
  cantidad: string;
  costoEstimado?: string | null;
}

export interface BorradorDeOrden {
  sedeId: string;
  proveedorId: string;
  direccionEntrega: string;
  observaciones?: string | null;
  items: ItemDeBorrador[];
}

export interface ItemDeOrden extends ItemDeBorrador {
  id: string;
  cantidadRecibida: string;
  costoEstimado: string | null;
  productoNombre: string;
  manejaLote: boolean;
}

export interface DatosOrdenCompra {
  id: string;
  clinicaId: string;
  sedeId: string;
  proveedorId: string;
  proveedor: string;
  direccionEntrega: string;
  observaciones: string | null;
  estado: EstadoDeOrden;
  numero: string | null;
  enviadaEn: Date | null;
  enviadaPor: string | null;
  motivoCancelacion: string | null;
  correoPendiente: boolean;
  correoIntentoHasta: Date | null;
  version: number;
  creadoEn: Date;
  creadoPor: string;
  actualizadoEn: Date;
  actualizadoPor: string;
}

export interface AdvertenciaDeRecepcion {
  codigo: 'CANTIDAD_SUPERA_PEDIDO';
  productoId: string;
  mensaje: string;
}

export function normalizarItems(items: ItemDeBorrador[]): ItemDeBorrador[] {
  if (items.length === 0) throw new OrdenSinItemsError();
  const productos = new Set<string>();
  return items.map((item, indice) => {
    const productoId = item.productoId.toLowerCase();
    if (productos.has(productoId)) {
      throw new DatosInvalidosError([
        { campo: `items[${indice}].productoId`, problema: 'El producto está repetido' },
      ]);
    }
    productos.add(productoId);
    const costo = item.costoEstimado;
    if (
      !esDecimalTexto(item.cantidad, {
        maxDecimales: 2,
        permitirCero: false,
        maximo: IMPORTE_MAXIMO,
      })
    ) {
      throw new DatosInvalidosError([
        {
          campo: `items[${indice}].cantidad`,
          problema: 'Ingrese una cantidad válida mayor que cero con hasta dos decimales',
        },
      ]);
    }
    if (costo != null && !esDecimalTexto(costo, { maxDecimales: 2, maximo: IMPORTE_MAXIMO })) {
      throw new DatosInvalidosError([
        {
          campo: `items[${indice}].costoEstimado`,
          problema: 'Ingrese un costo válido con hasta dos decimales',
        },
      ]);
    }
    return {
      productoId,
      cantidad: new Decimales(item.cantidad).toFixed(2),
      costoEstimado: costo == null ? null : new Decimales(costo).toFixed(2),
    };
  });
}

export function cantidadSugerida(minimo: string, existencia: string): string {
  return new Decimales(minimo).mul(2).minus(existencia).toFixed(2, Decimales.ROUND_UP);
}

export class OrdenCompra {
  constructor(
    readonly datos: DatosOrdenCompra,
    readonly items: readonly ItemDeOrden[],
  ) {}

  exigirBorrador(version: number): void {
    if (this.datos.estado !== 'BORRADOR') throw new OrdenNoEditableError();
    this.exigirVersion(version);
  }

  cancelar(
    motivo: string,
    version: number,
  ): Pick<
    DatosOrdenCompra,
    'estado' | 'motivoCancelacion' | 'correoPendiente' | 'correoIntentoHasta'
  > {
    if (this.datos.estado !== 'BORRADOR' && this.datos.estado !== 'ENVIADA') {
      throw new OrdenNoEditableError();
    }
    this.exigirVersion(version);
    if (!motivo.trim()) {
      throw new DatosInvalidosError([
        { campo: 'motivo', problema: 'Escriba el motivo de cancelación' },
      ]);
    }
    return {
      estado: 'CANCELADA',
      motivoCancelacion: motivo.trim(),
      correoPendiente: false,
      correoIntentoHasta: null,
    };
  }

  exigirReenvio(version: number, ahora: Date): void {
    if (!this.datos.numero || this.datos.estado === 'CANCELADA' || !this.datos.correoPendiente) {
      throw new OrdenNoEditableError();
    }
    this.exigirVersion(version);
    if (this.datos.correoIntentoHasta && this.datos.correoIntentoHasta > ahora) {
      throw new VersionEnConflictoError();
    }
  }

  recibir(recibidos: readonly Pick<ItemValidado, 'productoId' | 'cantidad'>[]): {
    estado: EstadoDeOrden;
    cantidades: Map<string, string>;
    advertencias: AdvertenciaDeRecepcion[];
  } {
    if (this.datos.estado !== 'ENVIADA' && this.datos.estado !== 'RECIBIDA_PARCIAL') {
      throw new OrdenNoEditableError();
    }
    const porProducto = new Map(this.items.map((item) => [item.productoId, item]));
    const cantidades = new Map<string, string>();
    for (const recibido of recibidos) {
      const productoId = recibido.productoId.toLowerCase();
      const item = porProducto.get(productoId);
      if (!item) throw new ProductoNoEstaEnLaOrdenError();
      const acumulada = new Decimales(cantidades.get(productoId) ?? item.cantidadRecibida).plus(
        recibido.cantidad,
      );
      if (acumulada.gt(IMPORTE_MAXIMO)) {
        throw new DatosInvalidosError([
          { campo: 'items', problema: 'La cantidad recibida supera el máximo registrable' },
        ]);
      }
      cantidades.set(productoId, acumulada.toFixed(2));
    }
    const advertencias: AdvertenciaDeRecepcion[] = [];
    for (const [productoId, cantidad] of cantidades) {
      const item = porProducto.get(productoId)!;
      if (new Decimales(cantidad).gt(item.cantidad)) {
        advertencias.push({
          codigo: 'CANTIDAD_SUPERA_PEDIDO',
          productoId,
          mensaje: `La cantidad recibida de ${item.productoNombre} supera la cantidad pedida.`,
        });
      }
    }
    const completa = this.items.every((item) =>
      new Decimales(cantidades.get(item.productoId) ?? item.cantidadRecibida).gte(item.cantidad),
    );
    return { estado: completa ? 'RECIBIDA' : 'RECIBIDA_PARCIAL', cantidades, advertencias };
  }

  private exigirVersion(version: number): void {
    if (this.datos.version !== version) throw new VersionEnConflictoError();
  }
}
