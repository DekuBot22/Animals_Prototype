// Feature M2-010
import { Module } from '@nestjs/common';
import {
  EVENTO_PROCESADO_PORT,
  type EventoProcesadoPort,
} from '../../domain/ports/out/evento-procesado.port';
import { TRANSACCION_PORT, type TransaccionPort } from '../../domain/ports/out/transaccion.port';
import { AtencionFinalizadaConsumer } from '../adapters/in/messaging/citas/atencion-finalizada.consumer';
import {
  PROCESAR_ATENCION_FINALIZADA,
  ProcesadorConRevisionManual,
} from '../adapters/in/messaging/procesador-con-revision-manual';
import { esErrorPermanentePrisma } from '../adapters/out/persistence/clasificacion-errores-prisma';
import { CitasModule } from './citas.module';
import { NucleoModule } from './nucleo.module';

@Module({
  imports: [NucleoModule, CitasModule],
  providers: [
    AtencionFinalizadaConsumer,
    {
      provide: PROCESAR_ATENCION_FINALIZADA,
      inject: [TRANSACCION_PORT, EVENTO_PROCESADO_PORT],
      useFactory: (transaccion: TransaccionPort, eventos: EventoProcesadoPort) =>
        new ProcesadorConRevisionManual(transaccion, eventos, esErrorPermanentePrisma),
    },
  ],
})
export class CitasEventosModule {}
