// Feature M4-003
// Feature M4-012
// Acceso a datos de las entradas de mercancía. Siempre con `clinicaId`. No hay `update` ni `delete`:
// una entrada no se edita.
import { Prisma, type PrismaClient } from '@prisma/client';
import { EntradaMercancia } from '../../../../../domain/model/inventario/entrada-mercancia';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type {
  EntradaMercanciaRepositoryPort,
  FiltroDeEntradas,
} from '../../../../../domain/ports/out/inventario/entrada-mercancia.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { clienteDe } from '../transaccion-prisma.adapter';

const aEntrada = (f: Prisma.EntradaMercanciaGetPayload<object>) =>
  new EntradaMercancia({
    id: f.id,
    clinicaId: f.clinicaId,
    sedeId: f.sedeId,
    proveedorId: f.proveedorId,
    documentoProveedor: f.documentoProveedor,
    observaciones: f.observaciones,
    recibidaEn: f.recibidaEn,
    recibidaPor: f.recibidaPor,
    ordenCompraId: f.ordenCompraId,
  });

export class PrismaEntradaMercanciaRepository implements EntradaMercanciaRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async crear(entrada: EntradaMercancia, tx?: ContextoTransaccion): Promise<void> {
    try {
      await this.db(tx).entradaMercancia.create({
        data: {
          id: entrada.id,
          clinicaId: entrada.clinicaId,
          sedeId: entrada.sedeId,
          proveedorId: entrada.proveedorId,
          documentoProveedor: entrada.documentoProveedor,
          observaciones: entrada.observaciones,
          recibidaEn: entrada.recibidaEn,
          recibidaPor: entrada.recibidaPor,
          ...(entrada.ordenCompraId ? { ordenCompraId: entrada.ordenCompraId } : {}),
        },
      });
    } catch (error) {
      throw errorSinDatos(error, 'entradas de mercancía');
    }
  }

  async listar(
    clinicaId: string,
    sedeId: string,
    filtro: FiltroDeEntradas,
    paginacion: ParametrosPaginacion,
    tx?: ContextoTransaccion,
  ): Promise<Pagina<EntradaMercancia>> {
    const donde: Prisma.EntradaMercanciaWhereInput = {
      clinicaId,
      sedeId,
      ...(filtro.proveedorId ? { proveedorId: filtro.proveedorId } : {}),
      ...(filtro.desde || filtro.hasta
        ? {
            recibidaEn: {
              ...(filtro.desde ? { gte: filtro.desde } : {}),
              ...(filtro.hasta ? { lt: filtro.hasta } : {}),
            },
          }
        : {}),
    };
    try {
      const [filas, total] = await Promise.all([
        this.db(tx).entradaMercancia.findMany({
          where: donde,
          orderBy: [{ recibidaEn: 'desc' }, { id: 'desc' }],
          skip: calcularDesplazamiento(paginacion),
          take: paginacion.tamanoPagina,
        }),
        this.db(tx).entradaMercancia.count({ where: donde }),
      ]);
      return crearPagina(filas.map(aEntrada), total, paginacion);
    } catch (error) {
      throw errorSinDatos(error, 'entradas de mercancía');
    }
  }

  async buscar(
    clinicaId: string,
    entradaId: string,
    tx?: ContextoTransaccion,
  ): Promise<EntradaMercancia | null> {
    try {
      const fila = await this.db(tx).entradaMercancia.findFirst({
        where: { id: entradaId, clinicaId },
      });
      return fila ? aEntrada(fila) : null;
    } catch (error) {
      throw errorSinDatos(error, 'entradas de mercancía');
    }
  }
}
