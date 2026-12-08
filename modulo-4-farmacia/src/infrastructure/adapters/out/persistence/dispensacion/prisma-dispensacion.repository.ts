// Feature M4-009
// Acceso a datos de `dispensacion` con Prisma Client tipado, siempre con `clinicaId`. Solo inserta: una
// dispensación no se edita ni se borra (la migración lo impide con un disparador).
import { Prisma, type PrismaClient } from '@prisma/client';
import type { Dispensacion } from '../../../../../domain/model/dispensacion/dispensacion';
import type { DispensacionRepositoryPort } from '../../../../../domain/ports/out/dispensacion/dispensacion.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import { clienteDe } from '../transaccion-prisma.adapter';

export class PrismaDispensacionRepository implements DispensacionRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async crear(dispensacion: Dispensacion, tx: ContextoTransaccion): Promise<void> {
    try {
      await this.db(tx).dispensacion.create({
        data: {
          id: dispensacion.id,
          clinicaId: dispensacion.clinicaId,
          sedeId: dispensacion.sedeId,
          recetaId: dispensacion.recetaId,
          dispensadaEn: dispensacion.dispensadaEn,
          dispensadaPor: dispensacion.dispensadaPor,
        },
      });
    } catch (error) {
      throw errorSinDatos(error, 'dispensaciones');
    }
  }
}
