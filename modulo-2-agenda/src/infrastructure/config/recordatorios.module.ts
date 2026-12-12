// Feature M2-016
// Feature M2-011
import { Module } from '@nestjs/common';
import {
  BLOQUEOS_AGENDA,
  type BloqueosAgendaPort,
} from '../../domain/ports/out/citas/bloqueos-agenda.port';
import {
  MASCOTA_INACTIVADA_REPOSITORY,
  type MascotaInactivadaRepositoryPort,
} from '../../domain/ports/out/citas/mascota-inactivada.repository.port';
import { bloqueosAgendaPrisma } from '../adapters/out/persistence/citas/prisma-bloqueos-agenda';
import { PrismaMascotaInactivadaRepository } from '../adapters/out/persistence/citas/prisma-mascota-inactivada.repository';
import { ProgramarAvisoDeProximaVacunaService } from '../../application/services/recordatorios/programar-aviso-de-proxima-vacuna.service';
import { PROGRAMAR_AVISO_DE_PROXIMA_VACUNA } from '../../domain/ports/in/recordatorios/programar-aviso-de-proxima-vacuna.use-case';
import {
  AVISO_VACUNA_REPOSITORY,
  type AvisoVacunaRepositoryPort,
} from '../../domain/ports/out/recordatorios/aviso-vacuna.repository.port';
import { VacunaAplicadaConsumer } from '../adapters/in/messaging/recordatorios/vacuna-aplicada.consumer';
import { PrismaAvisoVacunaRepository } from '../adapters/out/persistence/recordatorios/prisma-aviso-vacuna.repository';
import { HorariosModule, RELOJ_HORARIOS } from './horarios.module';
import { NucleoModule } from './nucleo.module';

@Module({
  imports: [NucleoModule, HorariosModule],
  providers: [
    VacunaAplicadaConsumer,
    { provide: BLOQUEOS_AGENDA, useValue: bloqueosAgendaPrisma },
    { provide: MASCOTA_INACTIVADA_REPOSITORY, useClass: PrismaMascotaInactivadaRepository },
    { provide: AVISO_VACUNA_REPOSITORY, useClass: PrismaAvisoVacunaRepository },
    {
      provide: PROGRAMAR_AVISO_DE_PROXIMA_VACUNA,
      useFactory: (
        avisos: AvisoVacunaRepositoryPort,
        reloj: () => Date,
        bloqueos: BloqueosAgendaPort,
        inactivaciones: MascotaInactivadaRepositoryPort,
      ) => new ProgramarAvisoDeProximaVacunaService(avisos, reloj, bloqueos, inactivaciones),
      inject: [
        AVISO_VACUNA_REPOSITORY,
        RELOJ_HORARIOS,
        BLOQUEOS_AGENDA,
        MASCOTA_INACTIVADA_REPOSITORY,
      ],
    },
  ],
})
export class RecordatoriosModule {}
