// Feature M2-016
// Feature M2-011
// Feature M2-017
// Feature M2-018
import { Module } from '@nestjs/common';
import { ActualizarContactoDelTutorService } from '../../application/services/recordatorios/actualizar-contacto-del-tutor.service';
import { ACTUALIZAR_CONTACTO_DEL_TUTOR } from '../../domain/ports/in/recordatorios/actualizar-contacto-del-tutor.use-case';
import {
  CONTACTO_COPIADO_REPOSITORY,
  type ContactoCopiadoRepositoryPort,
} from '../../domain/ports/out/recordatorios/contacto-copiado.repository.port';
import { TutorActualizadoConsumer } from '../adapters/in/messaging/recordatorios/tutor-actualizado.consumer';
import { PrismaContactoCopiadoRepository } from '../adapters/out/persistence/recordatorios/prisma-contacto-copiado.repository';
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
import { EnviarRecordatoriosService } from '../../application/services/recordatorios/enviar-recordatorios.service';
import {
  ENVIAR_RECORDATORIOS,
  type EnviarRecordatoriosUseCase,
} from '../../domain/ports/in/recordatorios/enviar-recordatorios.use-case';
import {
  CANAL_MENSAJERIA,
  type CanalMensajeria,
} from '../../domain/ports/out/recordatorios/canal-mensajeria.port';
import {
  ENVIO_RECORDATORIO_REPOSITORY,
  type EnvioRecordatorioRepositoryPort,
} from '../../domain/ports/out/recordatorios/envio-recordatorio.repository.port';
import { EnviarRecordatoriosJob } from '../adapters/in/scheduler/recordatorios/enviar-recordatorios.job';
import { SmtpCanalMensajeria } from '../adapters/out/correo/smtp-canal-mensajeria';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { PrismaEnvioRecordatorioRepository } from '../adapters/out/persistence/recordatorios/prisma-envio-recordatorio.repository';
import { configurarRecordatorios, type ConfiguracionRecordatorios } from './entorno';

const CONFIGURACION_RECORDATORIOS = Symbol('CONFIGURACION_RECORDATORIOS');

@Module({
  imports: [NucleoModule, HorariosModule],
  providers: [
    VacunaAplicadaConsumer,
    TutorActualizadoConsumer,
    { provide: CONTACTO_COPIADO_REPOSITORY, useClass: PrismaContactoCopiadoRepository },
    {
      provide: ACTUALIZAR_CONTACTO_DEL_TUTOR,
      useFactory: (copias: ContactoCopiadoRepositoryPort, reloj: () => Date) =>
        new ActualizarContactoDelTutorService(copias, reloj),
      inject: [CONTACTO_COPIADO_REPOSITORY, RELOJ_HORARIOS],
    },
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
    { provide: CONFIGURACION_RECORDATORIOS, useFactory: () => configurarRecordatorios() },
    {
      provide: ENVIO_RECORDATORIO_REPOSITORY,
      useFactory: (prisma: PrismaService) => new PrismaEnvioRecordatorioRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: CANAL_MENSAJERIA,
      useFactory: (config: ConfiguracionRecordatorios) => SmtpCanalMensajeria.con(config),
      inject: [CONFIGURACION_RECORDATORIOS],
    },
    {
      provide: ENVIAR_RECORDATORIOS,
      useFactory: (
        acceso: EnvioRecordatorioRepositoryPort,
        canal: CanalMensajeria,
        reloj: () => Date,
      ) => new EnviarRecordatoriosService(acceso, canal, reloj),
      inject: [ENVIO_RECORDATORIO_REPOSITORY, CANAL_MENSAJERIA, RELOJ_HORARIOS],
    },
    {
      provide: EnviarRecordatoriosJob,
      useFactory: (caso: EnviarRecordatoriosUseCase, config: ConfiguracionRecordatorios) =>
        config.activos ? new EnviarRecordatoriosJob(caso) : null,
      inject: [ENVIAR_RECORDATORIOS, CONFIGURACION_RECORDATORIOS],
    },
  ],
})
export class RecordatoriosModule {}
