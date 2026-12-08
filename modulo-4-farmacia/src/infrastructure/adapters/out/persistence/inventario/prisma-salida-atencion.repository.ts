// Feature M4-007
// Acceso a datos de las salidas por atención con Prisma Client tipado, siempre con `clinicaId`. Solo
// lee: la salida se escribe con `mover` (M4-003). La clave natural de la idempotencia por línea es
// `uq_movimiento_origen_linea` (clinica_id, origen_tipo, origen_linea_id, lote_id).
import { Prisma, type PrismaClient } from '@prisma/client';
import { CODIGO_LOTE_TECNICO, type Lote } from '../../../../../domain/model/inventario/lote';
import type { SalidaAtencionRepositoryPort } from '../../../../../domain/ports/out/inventario/salida-atencion.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { clienteDe } from '../transaccion-prisma.adapter';
import { loteDeFila } from './prisma-lote.repository';

export class PrismaSalidaAtencionRepository implements SalidaAtencionRepositoryPort {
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
        where: { clinicaId, origenTipo: 'ATENCION', origenLineaId: lineaId },
        select: { id: true },
      });
      return fila !== null;
    } catch (error) {
      throw errorSinDatos(error, 'movimientos de inventario');
    }
  }

  async buscarLoteTecnico(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    tx?: ContextoTransaccion,
  ): Promise<Lote | null> {
    try {
      const fila = await this.db(tx).lote.findFirst({
        where: { clinicaId, sedeId, productoId, esTecnico: true, codigoLote: CODIGO_LOTE_TECNICO },
      });
      return fila ? loteDeFila(fila) : null;
    } catch (error) {
      throw errorSinDatos(error, 'lotes');
    }
  }
}
