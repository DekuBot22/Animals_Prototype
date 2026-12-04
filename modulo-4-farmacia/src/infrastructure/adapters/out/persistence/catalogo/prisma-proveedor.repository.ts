// Feature M4-001
// Acceso a datos de los proveedores. Todo filtra por `clinicaId` (aislamiento por clínica). Nada se
// borra: no hay ningún `delete`. Prisma Client tipado, sin SQL crudo. El cambio y el control de
// versión van en una sola sentencia (`updateMany` con `version` en el `where`).
import { Prisma, type PrismaClient } from '@prisma/client';
import { ProveedorDuplicadoError } from '../../../../../domain/errors/proveedor-duplicado.error';
import { Nit, normalizarNit } from '../../../../../domain/model/catalogo/nit';
import { Proveedor } from '../../../../../domain/model/catalogo/proveedor';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type {
  FiltroDeProveedores,
  ProveedorRepositoryPort,
} from '../../../../../domain/ports/out/catalogo/proveedor.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaProveedor = Prisma.ProveedorGetPayload<object>;

export function proveedorDeFila(fila: FilaProveedor): Proveedor {
  return new Proveedor({
    id: fila.id,
    clinicaId: fila.clinicaId,
    nit: Nit.desdeGuardado(fila.nit, fila.digitoVerificacion),
    razonSocial: fila.razonSocial,
    contacto: fila.contacto,
    email: fila.email,
    telefono: fila.telefono,
    direccion: fila.direccion,
    ciudad: fila.ciudad,
    diasEntrega: fila.diasEntrega,
    activo: fila.activo,
    version: fila.version,
    actualizadoEn: fila.actualizadoEn,
  });
}

export class PrismaProveedorRepository implements ProveedorRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  /** `q` busca en la razón social, el contacto y el NIT (este también sin puntos ni espacios). */
  private condicion(clinicaId: string, filtro: FiltroDeProveedores): Prisma.ProveedorWhereInput {
    const donde: Prisma.ProveedorWhereInput = { clinicaId };
    if (filtro.activo !== undefined) donde.activo = filtro.activo;
    if (filtro.q) {
      const nit = normalizarNit(filtro.q);
      donde.OR = [
        { razonSocial: { contains: filtro.q, mode: 'insensitive' } },
        { contacto: { contains: filtro.q, mode: 'insensitive' } },
        ...(nit === '' ? [] : [{ nit: { contains: nit } }]),
      ];
    }
    return donde;
  }

  async listar(
    clinicaId: string,
    filtro: FiltroDeProveedores,
    paginacion: ParametrosPaginacion,
    tx?: ContextoTransaccion,
  ): Promise<Pagina<Proveedor>> {
    const where = this.condicion(clinicaId, filtro);
    const [filas, total] = await this.ejecutar(() =>
      Promise.all([
        this.db(tx).proveedor.findMany({
          where,
          orderBy: [{ razonSocial: 'asc' }, { id: 'asc' }],
          skip: calcularDesplazamiento(paginacion),
          take: paginacion.tamanoPagina,
        }),
        this.db(tx).proveedor.count({ where }),
      ]),
    );
    return crearPagina(filas.map(proveedorDeFila), total, paginacion);
  }

  async buscar(
    clinicaId: string,
    proveedorId: string,
    tx?: ContextoTransaccion,
  ): Promise<Proveedor | null> {
    const fila = await this.ejecutar(() =>
      this.db(tx).proveedor.findFirst({ where: { id: proveedorId, clinicaId } }),
    );
    return fila ? proveedorDeFila(fila) : null;
  }

  async crear(proveedor: Proveedor, creadoPor: string, tx?: ContextoTransaccion): Promise<void> {
    await this.ejecutar(() =>
      this.db(tx).proveedor.create({
        data: {
          id: proveedor.id,
          clinicaId: proveedor.clinicaId,
          nit: proveedor.nit.numero,
          digitoVerificacion: proveedor.nit.digitoVerificacion,
          razonSocial: proveedor.razonSocial,
          contacto: proveedor.contacto,
          email: proveedor.email,
          telefono: proveedor.telefono,
          direccion: proveedor.direccion,
          ciudad: proveedor.ciudad,
          diasEntrega: proveedor.diasEntrega,
          activo: proveedor.activo,
          creadoPor,
          actualizadoPor: creadoPor,
          ...(proveedor.actualizadoEn
            ? { creadoEn: proveedor.actualizadoEn, actualizadoEn: proveedor.actualizadoEn }
            : {}),
        },
      }),
    );
  }

  async guardar(
    proveedor: Proveedor,
    actualizadoPor: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean> {
    const resultado = await this.ejecutar(() =>
      this.db(tx).proveedor.updateMany({
        where: { id: proveedor.id, clinicaId: proveedor.clinicaId, version: proveedor.version },
        data: {
          nit: proveedor.nit.numero,
          digitoVerificacion: proveedor.nit.digitoVerificacion,
          razonSocial: proveedor.razonSocial,
          contacto: proveedor.contacto,
          email: proveedor.email,
          telefono: proveedor.telefono,
          direccion: proveedor.direccion,
          ciudad: proveedor.ciudad,
          diasEntrega: proveedor.diasEntrega,
          activo: proveedor.activo,
          actualizadoPor,
          ...(proveedor.actualizadoEn ? { actualizadoEn: proveedor.actualizadoEn } : {}),
          version: { increment: 1 },
        },
      }),
    );
    return resultado.count === 1;
  }

  private async ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (error) {
      throw this.traducir(error);
    }
  }

  /**
   * Un NIT repetido (también en una carrera) llega como violación del índice único. Cualquier otro
   * fallo se reemplaza por uno sin el mensaje original: el de Prisma trae los datos de la consulta
   * y el filtro global lo escribiría en el log.
   */
  private traducir(error: unknown): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new ProveedorDuplicadoError();
    }
    const motivo =
      error instanceof Prisma.PrismaClientKnownRequestError
        ? error.code
        : error instanceof Error
          ? error.name
          : 'desconocido';
    return new Error(`Falló el acceso a datos de proveedores (${motivo})`);
  }
}
