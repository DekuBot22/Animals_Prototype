// Feature BASE
// Helper de transacción: ejecuta el trabajo dentro de `$transaction` interactivo de Prisma.
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  ContextoTransaccion,
  OpcionesTransaccion,
  TransaccionPort,
} from '../../../../domain/ports/out/transaccion.port';
import { PrismaService } from './prisma.service';

/** Los adaptadores de persistencia recuperan el cliente transaccional de la manija opaca. */
export function clienteDe(tx: ContextoTransaccion): Prisma.TransactionClient {
  return tx as unknown as Prisma.TransactionClient;
}

export const TIMEOUT_TRANSACCION_POR_DEFECTO_MS = 10_000;

@Injectable()
export class TransaccionPrisma implements TransaccionPort {
  constructor(private readonly prisma: Pick<PrismaService, '$transaction'>) {}

  ejecutar<T>(
    trabajo: (tx: ContextoTransaccion) => Promise<T>,
    opciones: OpcionesTransaccion = {},
  ): Promise<T> {
    const timeout = opciones.timeoutMs ?? TIMEOUT_TRANSACCION_POR_DEFECTO_MS;
    return this.prisma.$transaction(
      (cliente) => trabajo(cliente as unknown as ContextoTransaccion),
      {
        maxWait: 5_000,
        timeout,
      },
    );
  }
}
