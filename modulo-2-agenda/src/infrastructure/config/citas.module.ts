// Feature M2-003
// Feature M2-007
// Feature M2-006
// Feature M2-005
// Feature M2-004
// Feature M2-008
// Feature M2-009
// Feature M2-010
// Feature M2-011
import { Module } from '@nestjs/common';
import { MarcarCitaComoAtendidaService } from '../../application/services/citas/marcar-cita-como-atendida.service';
import { MARCAR_CITA_COMO_ATENDIDA } from '../../domain/ports/in/citas/marcar-cita-como-atendida.use-case';
import { ConsultarSalaDeEsperaService } from '../../application/services/citas/consultar-sala-de-espera.service';
import { CONSULTAR_SALA_DE_ESPERA } from '../../domain/ports/in/citas/consultar-sala-de-espera.use-case';
import {
  SALA_ESPERA_REPOSITORY,
  type SalaEsperaRepositoryPort,
} from '../../domain/ports/out/citas/sala-espera.repository.port';
import { ConsultarSalaDeEsperaController } from '../adapters/in/http/citas/consultar-sala-de-espera.controller';
import { PrismaSalaEsperaRepository } from '../adapters/out/persistence/citas/prisma-sala-espera.repository';
import { configurarPacientesFrontUrl } from './entorno';
import { RegistrarLlegadaDelPacienteService } from '../../application/services/citas/registrar-llegada-del-paciente.service';
import { REGISTRAR_LLEGADA_DEL_PACIENTE } from '../../domain/ports/in/citas/registrar-llegada-del-paciente.use-case';
import { RegistrarLlegadaDelPacienteController } from '../adapters/in/http/citas/registrar-llegada-del-paciente.controller';
import { ReprogramarOCancelarCitaService } from '../../application/services/citas/reprogramar-o-cancelar-cita.service';
import { REPROGRAMAR_O_CANCELAR_CITA } from '../../domain/ports/in/citas/reprogramar-o-cancelar-cita.use-case';
import {
  CITA_CAMBIO_REPOSITORY,
  type CitaCambioRepositoryPort,
} from '../../domain/ports/out/citas/cita-cambio.repository.port';
import { ReprogramarOCancelarCitaController } from '../adapters/in/http/citas/reprogramar-o-cancelar-cita.controller';
import { PrismaCitaCambioRepository } from '../adapters/out/persistence/citas/prisma-cita-cambio.repository';
import { AgendarCitaService } from '../../application/services/citas/agendar-cita.service';
import { ConsultarAgendaService } from '../../application/services/citas/consultar-agenda.service';
import { CONSULTAR_AGENDA } from '../../domain/ports/in/citas/consultar-agenda.use-case';
import { ConsultarAgendaController } from '../adapters/in/http/citas/consultar-agenda.controller';
import { AGENDAR_CITA } from '../../domain/ports/in/citas/agendar-cita.use-case';
import {
  CITA_REPOSITORY,
  type CitaRepositoryPort,
} from '../../domain/ports/out/citas/cita.repository.port';
import {
  CONTEXTO_PETICION_PORT,
  type ContextoPeticionPort,
} from '../../domain/ports/out/contexto-peticion.port';
import {
  HORARIOS_REPOSITORY,
  type HorariosRepositoryPort,
} from '../../domain/ports/out/horarios/horarios.repository.port';
import { TRANSACCION_PORT, type TransaccionPort } from '../../domain/ports/out/transaccion.port';
import { AgendarCitaController } from '../adapters/in/http/citas/agendar-cita.controller';
import { PrismaCitaRepository } from '../adapters/out/persistence/citas/prisma-cita.repository';
import { HorariosModule, RELOJ_HORARIOS } from './horarios.module';
import { NucleoModule } from './nucleo.module';
import { ConsultarCatalogoDeServiciosM1Service } from '../../application/services/citas/consultar-catalogo-de-servicios-m1.service';
import { ConsultarPacienteYTutorM1Service } from '../../application/services/citas/consultar-paciente-y-tutor-m1.service';
import { CONSULTAR_CATALOGO_DE_SERVICIOS_M1 } from '../../domain/ports/in/citas/consultar-catalogo-de-servicios-m1.use-case';
import { CONSULTAR_PACIENTE_Y_TUTOR_M1 } from '../../domain/ports/in/citas/consultar-paciente-y-tutor-m1.use-case';
import { PACIENTES_PORT, type PacientesPort } from '../../domain/ports/out/pacientes.port';
import { ConsultarCatalogoDeServiciosM1Controller } from '../adapters/in/http/citas/consultar-catalogo-de-servicios-m1.controller';
import { ConsultarPacienteYTutorM1Controller } from '../adapters/in/http/citas/consultar-paciente-y-tutor-m1.controller';
import { FabricaClientesHttp } from '../adapters/out/http/fabrica-clientes-http';
import { PacientesHttpClient } from '../adapters/out/http/pacientes-http.client';

@Module({
  imports: [NucleoModule, HorariosModule],
  controllers: [
    ConsultarPacienteYTutorM1Controller,
    ConsultarCatalogoDeServiciosM1Controller,
    AgendarCitaController,
    ConsultarAgendaController,
    ReprogramarOCancelarCitaController,
    RegistrarLlegadaDelPacienteController,
    ConsultarSalaDeEsperaController,
  ],
  providers: [
    { provide: CITA_REPOSITORY, useExisting: PrismaCitaRepository },
    { provide: CITA_CAMBIO_REPOSITORY, useClass: PrismaCitaCambioRepository },
    { provide: SALA_ESPERA_REPOSITORY, useClass: PrismaSalaEsperaRepository },
    {
      provide: MARCAR_CITA_COMO_ATENDIDA,
      inject: [CITA_CAMBIO_REPOSITORY, RELOJ_HORARIOS],
      useFactory: (citas: CitaCambioRepositoryPort, ahora: () => Date) =>
        new MarcarCitaComoAtendidaService(citas, ahora),
    },
    {
      provide: CONSULTAR_SALA_DE_ESPERA,
      inject: [
        CONTEXTO_PETICION_PORT,
        SALA_ESPERA_REPOSITORY,
        CITA_CAMBIO_REPOSITORY,
        TRANSACCION_PORT,
        RELOJ_HORARIOS,
      ],
      useFactory: (
        contexto: ContextoPeticionPort,
        sala: SalaEsperaRepositoryPort,
        cambios: CitaCambioRepositoryPort,
        transaccion: TransaccionPort,
        ahora: () => Date,
      ) =>
        new ConsultarSalaDeEsperaService(
          contexto,
          sala,
          cambios,
          transaccion,
          ahora,
          configurarPacientesFrontUrl(),
        ),
    },
    {
      provide: REGISTRAR_LLEGADA_DEL_PACIENTE,
      inject: [CONTEXTO_PETICION_PORT, CITA_CAMBIO_REPOSITORY, TRANSACCION_PORT, RELOJ_HORARIOS],
      useFactory: (
        contexto: ContextoPeticionPort,
        cambios: CitaCambioRepositoryPort,
        transaccion: TransaccionPort,
        ahora: () => Date,
      ) => new RegistrarLlegadaDelPacienteService(contexto, cambios, transaccion, ahora),
    },
    {
      provide: REPROGRAMAR_O_CANCELAR_CITA,
      inject: [
        CONTEXTO_PETICION_PORT,
        CITA_REPOSITORY,
        CITA_CAMBIO_REPOSITORY,
        HORARIOS_REPOSITORY,
        TRANSACCION_PORT,
        RELOJ_HORARIOS,
      ],
      useFactory: (
        contexto: ContextoPeticionPort,
        citas: CitaRepositoryPort,
        historial: CitaCambioRepositoryPort,
        horarios: HorariosRepositoryPort,
        transaccion: TransaccionPort,
        ahora: () => Date,
      ) =>
        new ReprogramarOCancelarCitaService(
          contexto,
          citas,
          historial,
          horarios,
          transaccion,
          ahora,
        ),
    },
    {
      provide: CONSULTAR_AGENDA,
      inject: [CONTEXTO_PETICION_PORT, CITA_REPOSITORY, HORARIOS_REPOSITORY],
      useFactory: (
        contexto: ContextoPeticionPort,
        citas: CitaRepositoryPort,
        horarios: HorariosRepositoryPort,
      ) => new ConsultarAgendaService(contexto, citas, horarios),
    },
    {
      provide: AGENDAR_CITA,
      inject: [
        CONTEXTO_PETICION_PORT,
        PACIENTES_PORT,
        HORARIOS_REPOSITORY,
        CITA_REPOSITORY,
        TRANSACCION_PORT,
        RELOJ_HORARIOS,
      ],
      useFactory: (
        contexto: ContextoPeticionPort,
        pacientes: PacientesPort,
        horarios: HorariosRepositoryPort,
        citas: CitaRepositoryPort,
        transaccion: TransaccionPort,
        ahora: () => Date,
      ) => new AgendarCitaService(contexto, pacientes, horarios, citas, transaccion, ahora),
    },
    {
      provide: PACIENTES_PORT,
      inject: [FabricaClientesHttp],
      useFactory: (fabrica: FabricaClientesHttp) =>
        new PacientesHttpClient(fabrica.para('PACIENTES')),
    },
    {
      provide: CONSULTAR_PACIENTE_Y_TUTOR_M1,
      inject: [PACIENTES_PORT],
      useFactory: (pacientes: PacientesPort) => new ConsultarPacienteYTutorM1Service(pacientes),
    },
    {
      provide: CONSULTAR_CATALOGO_DE_SERVICIOS_M1,
      inject: [PACIENTES_PORT],
      useFactory: (pacientes: PacientesPort) =>
        new ConsultarCatalogoDeServiciosM1Service(pacientes),
    },
  ],
  exports: [PACIENTES_PORT, MARCAR_CITA_COMO_ATENDIDA, CITA_CAMBIO_REPOSITORY],
})
export class CitasModule {}
