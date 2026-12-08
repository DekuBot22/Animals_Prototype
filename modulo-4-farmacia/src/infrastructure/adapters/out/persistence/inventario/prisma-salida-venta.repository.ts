// Feature M4-010
// Acceso a datos de las salidas por venta de mostrador con Prisma Client tipado, siempre con
// `clinicaId`. Solo lee: la salida se escribe con `mover` (M4-003). La clave natural de la idempotencia
// por línea es `origen_tipo = VENTA_MOSTRADOR` y `origen_linea_id`; la red de seguridad es
// `uq_movimiento_origen_linea` (clinica_id, origen_tipo, origen_linea_id, lote_id), que admite varios
// lotes por la misma línea.
import { Prisma, type PrismaClient } from '@prisma/client';
import type { Lote } from '../../../../../domain/model/inventario/lote';
import type { SalidaVentaRepositoryPort } from '../../../../../domain/ports/out/inventario/salida-venta.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { clienteDe } from '../transaccion-prisma.adapter';
import { loteDeFila } from './prisma-lote.repository';

export class PrismaSalidaVentaRepository implements SalidaVentaRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async existeSalidaDeLinea(
    clinicaId: string,
    lineaId: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean> {
    try {
      const fila = await this.db(tx).movimientoInventario.findFirst({
        where: { clinicaId, origenTipo: 'VENTA_MOSTRADOR', origenLineaId: lineaId },
        select: { id: true },
      });
      return fila !== null;
    } catch (error) {
      throw errorSinDatos(error, 'movimientos de inventario');
    }
  }

  async listarLotesVigentesConExistencia(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    hoy: string,
    tx?: ContextoTransaccion,
  ): Promise<Lote[]> {
    try {
      const filas = await this.db(tx).lote.findMany({
        where: {
          clinicaId,
          sedeId,
          productoId,
          esTecnico: false,
          cantidadDisponible: { gt: 0 },
          // El día de vencimiento todavía cuenta: vigente = vence hoy o después.
          fechaVencimiento: { gte: new Date(`${hoy}T00:00:00.000Z`) },
        },
        orderBy: [{ fechaVencimiento: 'asc' }, { codigoLote: 'asc' }],
      });
      return filas.map(loteDeFila);
    } catch (error) {
      throw errorSinDatos(error, 'lotes');
    }
  }
}
