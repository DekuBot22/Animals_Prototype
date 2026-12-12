// Feature M2-010
// Feature M2-011
import { Module } from '@nestjs/common';
import { CancelarCitasDeMascotaInactivaService } from '../../application/services/citas/cancelar-citas-de-mascota-inactiva.service';
import { CANCELAR_CITAS_DE_MASCOTA_INACTIVA } from '../../domain/ports/in/citas/cancelar-citas-de-mascota-inactiva.use-case';
import {
  BLOQUEOS_AGENDA,
  type BloqueosAgendaPort,
} from '../../domain/ports/out/citas/bloqueos-agenda.port';
import {
  CITA_CAMBIO_REPOSITORY,
  type CitaCambioRepositoryPort,
} from '../../domain/ports/out/citas/cita-cambio.repository.port';
import {
  MASCOTA_INACTIVADA_REPOSITORY,
  type MascotaInactivadaRepositoryPort,
} from '../../domain/ports/out/citas/mascota-inactivada.repository.port';
import { MascotaInactivadaConsumer } from '../adapters/in/messaging/citas/mascota-inactivada.consumer';
import { bloqueosAgendaPrisma } from '../adapters/out/persistence/citas/prisma-bloqueos-agenda';
import { PrismaMascotaInactivadaRepository } from '../adapters/out/persistence/citas/prisma-mascota-inactivada.repository';
import { HorariosModule, RELOJ_HORARIOS } from './horarios.module';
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
  imports: [NucleoModule, CitasModule, HorariosModule],
  providers: [
    AtencionFinalizadaConsumer,
    MascotaInactivadaConsumer,
    { provide: BLOQUEOS_AGENDA, useValue: bloqueosAgendaPrisma },
    { provide: MASCOTA_INACTIVADA_REPOSITORY, useClass: PrismaMascotaInactivadaRepository },
    {
      provide: CANCELAR_CITAS_DE_MASCOTA_INACTIVA,
      inject: [
        MASCOTA_INACTIVADA_REPOSITORY,
        CITA_CAMBIO_REPOSITORY,
        BLOQUEOS_AGENDA,
        RELOJ_HORARIOS,
      ],
      useFactory: (
        inactivaciones: MascotaInactivadaRepositoryPort,
        citas: CitaCambioRepositoryPort,
        bloqueos: BloqueosAgendaPort,
        reloj: () => Date,
      ) => new CancelarCitasDeMascotaInactivaService(inactivaciones, citas, bloqueos, reloj),
    },
    {
      provide: PROCESAR_ATENCION_FINALIZADA,
      inject: [TRANSACCION_PORT, EVENTO_PROCESADO_PORT],
      useFactory: (transaccion: TransaccionPort, eventos: EventoProcesadoPort) =>
        new ProcesadorConRevisionManual(transaccion, eventos, esErrorPermanentePrisma),
    },
  ],
})
export class CitasEventosModule {}
