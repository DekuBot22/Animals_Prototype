// Feature BASE
// Persistencia: Prisma, transacciones, outbox, inbox y consecutivos (binding por token).
import { Global, Module } from '@nestjs/common';
import { CONSECUTIVO_PORT } from '../../domain/ports/out/consecutivo.port';
import { EVENTO_PROCESADO_PORT } from '../../domain/ports/out/evento-procesado.port';
import { OUTBOX_PORT } from '../../domain/ports/out/outbox.port';
import { TRANSACCION_PORT } from '../../domain/ports/out/transaccion.port';
import { OutboxRepository } from '../adapters/out/messaging/outbox.repository';
import { ConsecutivoService } from '../adapters/out/persistence/consecutivo.service';
import { EventoProcesadoRepository } from '../adapters/out/persistence/evento-procesado.repository';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { TransaccionPrisma } from '../adapters/out/persistence/transaccion-prisma.adapter';

@Global()
@Module({
  providers: [
    PrismaService,
    {
      provide: TRANSACCION_PORT,
      useFactory: (prisma: PrismaService) => new TransaccionPrisma(prisma),
      inject: [PrismaService],
    },
    {
      provide: EVENTO_PROCESADO_PORT,
      useFactory: (prisma: PrismaService) => new EventoProcesadoRepository(prisma),
      inject: [PrismaService],
    },
    OutboxRepository,
    { provide: OUTBOX_PORT, useExisting: OutboxRepository },
    ConsecutivoService,
    { provide: CONSECUTIVO_PORT, useExisting: ConsecutivoService },
  ],
  exports: [
    PrismaService,
    TRANSACCION_PORT,
    EVENTO_PROCESADO_PORT,
    OUTBOX_PORT,
    OutboxRepository,
    CONSECUTIVO_PORT,
    ConsecutivoService,
  ],
})
export class PersistenciaModule {}
