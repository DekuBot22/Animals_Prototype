// Feature M4-003
// Adaptador real de `MovimientosProductoPort` (reemplaza al provisional de M4-002): ¿hay algún
// movimiento de kardex del producto en la clínica? Con movimientos no se cambia el manejo de lote ni
// la unidad (caso límite 2 de M4-002). Siempre con `clinicaId`.
import { Prisma, type PrismaClient } from '@prisma/client';
import type { MovimientosProductoPort } from '../../../../../domain/ports/out/catalogo/movimientos-producto.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { clienteDe } from '../transaccion-prisma.adapter';

export class PrismaMovimientosProductoAdapter implements MovimientosProductoPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async tieneMovimientos(
    clinicaId: string,
    productoId: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean> {
    try {
      const fila = await this.db(tx).movimientoInventario.findFirst({
        where: { clinicaId, productoId },
        select: { id: true },
      });
      return fila !== null;
    } catch (error) {
      throw errorSinDatos(error, 'movimientos de inventario');
    }
  }
}
