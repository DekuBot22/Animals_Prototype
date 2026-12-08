// Feature M4-012
import {
  OrdenCompra,
  type DatosOrdenCompra,
  type ItemDeOrden,
} from '../../src/domain/model/compras/orden-compra';
import {
  calcularDesplazamiento,
  crearPagina,
  type ParametrosPaginacion,
} from '../../src/domain/model/shared/paginacion';
import type {
  CorreoProveedor,
  MensajeDeOrden,
} from '../../src/domain/ports/out/compras/correo-proveedor.port';
import type { OrdenCompraItemRepositoryPort } from '../../src/domain/ports/out/compras/orden-compra-item.repository.port';
import type {
  CambiosDeOrden,
  FiltroDeOrdenes,
  OrdenCompraRepositoryPort,
} from '../../src/domain/ports/out/compras/orden-compra.repository.port';
import type { ConsecutivoPort } from '../../src/domain/ports/out/consecutivo.port';
import type {
  ContextoTransaccion,
  OpcionesTransaccion,
} from '../../src/domain/ports/out/transaccion.port';
import { TransaccionMemoria } from './dobles';

export class TransaccionComprasMemoria extends TransaccionMemoria {
  private cola: Promise<void> = Promise.resolve();
  enCurso = false;

  override async ejecutar<T>(
    trabajo: (tx: ContextoTransaccion) => Promise<T>,
    opciones?: OpcionesTransaccion,
  ): Promise<T> {
    const previa = this.cola;
    let liberar!: () => void;
    this.cola = new Promise((resolver) => {
      liberar = resolver;
    });
    await previa;
    this.enCurso = true;
    try {
      return await super.ejecutar(trabajo, opciones);
    } finally {
      this.enCurso = false;
      liberar();
    }
  }
}

export class ComprasMemoria
  implements OrdenCompraRepositoryPort, OrdenCompraItemRepositoryPort, ConsecutivoPort
{
  private filas = new Map<string, OrdenCompra>();
  private consecutivos = new Map<string, number>();
  readonly solicitudesDeConsecutivo: string[] = [];
  fallarAcumulacion = false;

  instantanea(): () => void {
    const filas = new Map(this.filas);
    const consecutivos = new Map(this.consecutivos);
    return () => {
      this.filas = filas;
      this.consecutivos = consecutivos;
    };
  }

  leer(clinicaId: string, ordenId: string): OrdenCompra | undefined {
    return this.filas.get(`${clinicaId}:${ordenId}`);
  }

  async crear(datos: DatosOrdenCompra): Promise<void> {
    this.filas.set(`${datos.clinicaId}:${datos.id}`, new OrdenCompra(datos, []));
  }

  async bloquear(clinicaId: string, ordenId: string, sedes: string[]): Promise<OrdenCompra | null> {
    const fila = this.leer(clinicaId, ordenId);
    return fila && sedes.includes(fila.datos.sedeId) ? fila : null;
  }

  async guardar(clinicaId: string, ordenId: string, cambios: CambiosDeOrden): Promise<number> {
    const fila = this.leer(clinicaId, ordenId)!;
    const version = fila.datos.version + 1;
    this.filas.set(
      `${clinicaId}:${ordenId}`,
      new OrdenCompra({ ...fila.datos, ...cambios, version }, fila.items),
    );
    return version;
  }

  async cerrarIntentoDeCorreo(
    clinicaId: string,
    ordenId: string,
    intentoHasta: Date,
    entregado: boolean,
  ): Promise<void> {
    const fila = this.leer(clinicaId, ordenId);
    if (fila?.datos.correoIntentoHasta?.getTime() === intentoHasta.getTime()) {
      this.filas.set(
        `${clinicaId}:${ordenId}`,
        new OrdenCompra(
          {
            ...fila.datos,
            correoIntentoHasta: null,
            correoPendiente: !entregado,
          },
          fila.items,
        ),
      );
    }
  }

  async listar(clinicaId: string, filtro: FiltroDeOrdenes, paginacion: ParametrosPaginacion) {
    const todas = [...this.filas.values()]
      .filter(
        ({ datos: d }) =>
          d.clinicaId === clinicaId &&
          filtro.sedes.includes(d.sedeId) &&
          (!filtro.estado || d.estado === filtro.estado) &&
          (!filtro.proveedorId || d.proveedorId === filtro.proveedorId) &&
          (!filtro.desde || d.creadoEn >= filtro.desde) &&
          (!filtro.hasta || d.creadoEn < filtro.hasta),
      )
      .sort(
        (a, b) =>
          Number(b.datos.creadoEn) - Number(a.datos.creadoEn) ||
          b.datos.id.localeCompare(a.datos.id),
      );
    const desde = calcularDesplazamiento(paginacion);
    return crearPagina(
      todas.slice(desde, desde + paginacion.tamanoPagina),
      todas.length,
      paginacion,
    );
  }

  async reemplazar(
    clinicaId: string,
    ordenId: string,
    items: readonly ItemDeOrden[],
  ): Promise<void> {
    const fila = this.leer(clinicaId, ordenId)!;
    this.filas.set(`${clinicaId}:${ordenId}`, new OrdenCompra(fila.datos, items));
  }

  async acumular(
    clinicaId: string,
    ordenId: string,
    cantidades: ReadonlyMap<string, string>,
  ): Promise<void> {
    if (this.fallarAcumulacion) throw new Error('Error simulado al guardar las cantidades');
    const fila = this.leer(clinicaId, ordenId)!;
    const items = fila.items.map((item) => ({
      ...item,
      cantidadRecibida: cantidades.get(item.productoId) ?? item.cantidadRecibida,
    }));
    this.filas.set(`${clinicaId}:${ordenId}`, new OrdenCompra(fila.datos, items));
  }

  async siguiente(clinicaId: string, tipo: string): Promise<number> {
    this.solicitudesDeConsecutivo.push(clinicaId);
    const clave = `${clinicaId}:${tipo}`;
    const siguiente = (this.consecutivos.get(clave) ?? 0) + 1;
    this.consecutivos.set(clave, siguiente);
    return siguiente;
  }
}

export class CorreoProveedorMemoria implements CorreoProveedor {
  readonly intentos: MensajeDeOrden[] = [];
  fallosPendientes = 0;
  alEnviar?: (mensaje: MensajeDeOrden) => void | Promise<void>;

  async enviar(mensaje: MensajeDeOrden): Promise<void> {
    this.intentos.push(mensaje);
    await this.alEnviar?.(mensaje);
    if (this.fallosPendientes > 0) {
      this.fallosPendientes -= 1;
      throw new Error('SMTP no disponible');
    }
  }
}
