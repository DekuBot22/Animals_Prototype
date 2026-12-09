// Feature BASE
// Mensajería: conexión RabbitMQ, publicador, relevo del outbox (cada segundo) e inbox. Las
// features de tipo evento agregan su consumidor (extiende ConsumidorBase) en su propio módulo.
import { Global, Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import {
  OPCIONES_RELEVO_POR_DEFECTO,
  RelevoOutboxService,
} from '../../application/services/relevo-outbox.service';
import { ProcesarEventoService } from '../../application/services/procesar-evento.service';
import { PROCESAR_EVENTO_USE_CASE } from '../../domain/ports/in/procesar-evento.use-case';
import { RELEVO_OUTBOX_USE_CASE } from '../../domain/ports/in/relevo-outbox.use-case';
import {
  EVENTO_PROCESADO_PORT,
  type EventoProcesadoPort,
} from '../../domain/ports/out/evento-procesado.port';
import { OUTBOX_PORT, type OutboxPort } from '../../domain/ports/out/outbox.port';
import { PUBLICADOR_EVENTOS_PORT } from '../../domain/ports/out/publicador-eventos.port';
import { TRANSACCION_PORT, type TransaccionPort } from '../../domain/ports/out/transaccion.port';
import { RelevoOutboxScheduler } from '../adapters/in/scheduler/relevo-outbox.scheduler';
import {
  ConexionRabbit,
  FABRICA_AMQP,
  fabricaAmqpReal,
} from '../adapters/out/messaging/conexion-rabbit';
import { FabricaSobres } from '../adapters/out/messaging/fabrica-sobres';
import { PublicadorRabbit } from '../adapters/out/messaging/publicador-rabbit';
import { esErrorPermanentePrisma } from '../adapters/out/persistence/clasificacion-errores-prisma';
import { NucleoModule } from './nucleo.module';
import { PersistenciaModule } from './persistencia.module';

@Global()
@Module({
  imports: [ScheduleModule.forRoot(), NucleoModule, PersistenciaModule],
  providers: [
    { provide: FABRICA_AMQP, useValue: fabricaAmqpReal },
    ConexionRabbit,
    PublicadorRabbit,
    { provide: PUBLICADOR_EVENTOS_PORT, useExisting: PublicadorRabbit },
    FabricaSobres,
    {
      provide: RELEVO_OUTBOX_USE_CASE,
      useFactory: (
        transaccion: TransaccionPort,
        outbox: OutboxPort,
        publicador: PublicadorRabbit,
      ) => new RelevoOutboxService(transaccion, outbox, publicador, OPCIONES_RELEVO_POR_DEFECTO),
      inject: [TRANSACCION_PORT, OUTBOX_PORT, PublicadorRabbit],
    },
    {
      provide: PROCESAR_EVENTO_USE_CASE,
      useFactory: (transaccion: TransaccionPort, eventos: EventoProcesadoPort) =>
        new ProcesarEventoService(transaccion, eventos, {
          esErrorPermanente: esErrorPermanentePrisma,
        }),
      inject: [TRANSACCION_PORT, EVENTO_PROCESADO_PORT],
    },
    RelevoOutboxScheduler,
  ],
  exports: [
    ConexionRabbit,
    FabricaSobres,
    PublicadorRabbit,
    PROCESAR_EVENTO_USE_CASE,
    PUBLICADOR_EVENTOS_PORT,
  ],
})
export class MensajeriaModule {}
