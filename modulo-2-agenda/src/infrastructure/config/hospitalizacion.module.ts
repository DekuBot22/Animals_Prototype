// Feature M2-002
// Feature M2-012
// Feature M2-013
// Feature M2-014
// Feature M2-015
import { RegistrarAltaHospitalariaService } from '../../application/services/hospitalizacion/registrar-alta-hospitalaria.service';
import { REGISTRAR_ALTA_HOSPITALARIA } from '../../domain/ports/in/hospitalizacion/registrar-alta-hospitalaria.use-case';
import {
  ALTA_REPOSITORY,
  type AltaRepositoryPort,
} from '../../domain/ports/out/hospitalizacion/alta.repository.port';
import { OUTBOX_PORT, type OutboxPort } from '../../domain/ports/out/outbox.port';
import { RegistrarAltaHospitalariaController } from '../adapters/in/http/hospitalizacion/registrar-alta-hospitalaria.controller';
import { PrismaAltaRepository } from '../adapters/out/persistence/hospitalizacion/prisma-alta.repository';
import { TrasladarDeJaulaService } from '../../application/services/hospitalizacion/trasladar-de-jaula.service';
import { TRASLADAR_DE_JAULA } from '../../domain/ports/in/hospitalizacion/trasladar-de-jaula.use-case';
import {
  TRASLADO_REPOSITORY,
  type TrasladoRepositoryPort,
} from '../../domain/ports/out/hospitalizacion/traslado.repository.port';
import { TrasladarDeJaulaController } from '../adapters/in/http/hospitalizacion/trasladar-de-jaula.controller';
import { PrismaTrasladoRepository } from '../adapters/out/persistence/hospitalizacion/prisma-traslado.repository';
import { Module } from '@nestjs/common';
import { ConsultarTableroDeHospitalizacionService } from '../../application/services/hospitalizacion/consultar-tablero-de-hospitalizacion.service';
import { CONSULTAR_TABLERO_DE_HOSPITALIZACION } from '../../domain/ports/in/hospitalizacion/consultar-tablero-de-hospitalizacion.use-case';
import {
  CONSULTA_HOSPITALIZACION_REPOSITORY,
  type ConsultaHospitalizacionRepositoryPort,
} from '../../domain/ports/out/hospitalizacion/consulta-hospitalizacion.repository.port';
import { ConsultarTableroDeHospitalizacionController } from '../adapters/in/http/hospitalizacion/consultar-tablero-de-hospitalizacion.controller';
import { PrismaConsultaHospitalizacionRepository } from '../adapters/out/persistence/hospitalizacion/prisma-consulta-hospitalizacion.repository';
import { configurarPacientesFrontUrl } from './entorno';
import { GestionarJaulasYTarifasDeEstanciaService } from '../../application/services/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.service';
import { RegistrarIngresoAHospitalizacionService } from '../../application/services/hospitalizacion/registrar-ingreso-a-hospitalizacion.service';
import { GESTIONAR_JAULAS_USE_CASE } from '../../domain/ports/in/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.use-case';
import { REGISTRAR_INGRESO_A_HOSPITALIZACION } from '../../domain/ports/in/hospitalizacion/registrar-ingreso-a-hospitalizacion.use-case';
import {
  HOSPITALIZACION_REPOSITORY,
  type HospitalizacionRepositoryPort,
} from '../../domain/ports/out/hospitalizacion/hospitalizacion.repository.port';
import {
  TRAMO_HOSPITALIZACION_REPOSITORY,
  type TramoHospitalizacionRepositoryPort,
} from '../../domain/ports/out/hospitalizacion/tramo-hospitalizacion.repository.port';
import { PACIENTES_PORT, type PacientesPort } from '../../domain/ports/out/pacientes.port';
import {
  CONTEXTO_PETICION_PORT,
  type ContextoPeticionPort,
} from '../../domain/ports/out/contexto-peticion.port';
import {
  JAULA_REPOSITORY,
  type JaulaRepositoryPort,
} from '../../domain/ports/out/hospitalizacion/jaula.repository.port';
import {
  JAULA_TARIFA_HISTORIAL_REPOSITORY,
  type JaulaTarifaHistorialRepositoryPort,
} from '../../domain/ports/out/hospitalizacion/jaula-tarifa-historial.repository.port';
import {
  OCUPACION_JAULAS_PORT,
  type OcupacionJaulasPort,
} from '../../domain/ports/out/hospitalizacion/ocupacion-jaulas.port';
import { TRANSACCION_PORT, type TransaccionPort } from '../../domain/ports/out/transaccion.port';
import { GestionarJaulasYTarifasDeEstanciaController } from '../adapters/in/http/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.controller';
import { RegistrarIngresoAHospitalizacionController } from '../adapters/in/http/hospitalizacion/registrar-ingreso-a-hospitalizacion.controller';
import { PrismaHospitalizacionRepository } from '../adapters/out/persistence/hospitalizacion/prisma-hospitalizacion.repository';
import { PrismaOcupacionJaulas } from '../adapters/out/persistence/hospitalizacion/prisma-ocupacion-jaulas.adapter';
import { PrismaTramoHospitalizacionRepository } from '../adapters/out/persistence/hospitalizacion/prisma-tramo-hospitalizacion.repository';
import { PrismaJaulaRepository } from '../adapters/out/persistence/hospitalizacion/prisma-jaula.repository';
import { PrismaJaulaTarifaHistorialRepository } from '../adapters/out/persistence/hospitalizacion/prisma-jaula-tarifa-historial.repository';
import { NucleoModule } from './nucleo.module';
import { CitasModule } from './citas.module';
import { HorariosModule, RELOJ_HORARIOS } from './horarios.module';

@Module({
  imports: [NucleoModule, CitasModule, HorariosModule],
  controllers: [
    GestionarJaulasYTarifasDeEstanciaController,
    RegistrarIngresoAHospitalizacionController,
    ConsultarTableroDeHospitalizacionController,
    TrasladarDeJaulaController,
    RegistrarAltaHospitalariaController,
  ],
  providers: [
    { provide: ALTA_REPOSITORY, useClass: PrismaAltaRepository },
    {
      provide: REGISTRAR_ALTA_HOSPITALARIA,
      useFactory: (
        contexto: ContextoPeticionPort,
        altas: AltaRepositoryPort,
        traslados: TrasladoRepositoryPort,
        consultas: ConsultaHospitalizacionRepositoryPort,
        outbox: OutboxPort,
        transaccion: TransaccionPort,
        ahora: () => Date,
      ) =>
        new RegistrarAltaHospitalariaService(
          contexto,
          altas,
          traslados,
          consultas,
          outbox,
          transaccion,
          ahora,
        ),
      inject: [
        CONTEXTO_PETICION_PORT,
        ALTA_REPOSITORY,
        TRASLADO_REPOSITORY,
        CONSULTA_HOSPITALIZACION_REPOSITORY,
        OUTBOX_PORT,
        TRANSACCION_PORT,
        RELOJ_HORARIOS,
      ],
    },
    { provide: TRASLADO_REPOSITORY, useClass: PrismaTrasladoRepository },
    {
      provide: TRASLADAR_DE_JAULA,
      useFactory: (
        contexto: ContextoPeticionPort,
        pacientes: PacientesPort,
        jaulas: JaulaRepositoryPort,
        traslados: TrasladoRepositoryPort,
        tramos: TramoHospitalizacionRepositoryPort,
        ocupacion: OcupacionJaulasPort,
        transaccion: TransaccionPort,
        ahora: () => Date,
      ) =>
        new TrasladarDeJaulaService(
          contexto,
          pacientes,
          jaulas,
          traslados,
          tramos,
          ocupacion,
          transaccion,
          ahora,
        ),
      inject: [
        CONTEXTO_PETICION_PORT,
        PACIENTES_PORT,
        JAULA_REPOSITORY,
        TRASLADO_REPOSITORY,
        TRAMO_HOSPITALIZACION_REPOSITORY,
        OCUPACION_JAULAS_PORT,
        TRANSACCION_PORT,
        RELOJ_HORARIOS,
      ],
    },
    {
      provide: CONSULTA_HOSPITALIZACION_REPOSITORY,
      useClass: PrismaConsultaHospitalizacionRepository,
    },
    {
      provide: CONSULTAR_TABLERO_DE_HOSPITALIZACION,
      useFactory: (
        contexto: ContextoPeticionPort,
        consultas: ConsultaHospitalizacionRepositoryPort,
        ahora: () => Date,
      ) =>
        new ConsultarTableroDeHospitalizacionService(
          contexto,
          consultas,
          ahora,
          configurarPacientesFrontUrl(),
        ),
      inject: [CONTEXTO_PETICION_PORT, CONSULTA_HOSPITALIZACION_REPOSITORY, RELOJ_HORARIOS],
    },
    { provide: JAULA_REPOSITORY, useClass: PrismaJaulaRepository },
    { provide: JAULA_TARIFA_HISTORIAL_REPOSITORY, useClass: PrismaJaulaTarifaHistorialRepository },
    { provide: OCUPACION_JAULAS_PORT, useClass: PrismaOcupacionJaulas },
    { provide: HOSPITALIZACION_REPOSITORY, useClass: PrismaHospitalizacionRepository },
    { provide: TRAMO_HOSPITALIZACION_REPOSITORY, useClass: PrismaTramoHospitalizacionRepository },
    {
      provide: REGISTRAR_INGRESO_A_HOSPITALIZACION,
      useFactory: (
        contexto: ContextoPeticionPort,
        pacientes: PacientesPort,
        jaulas: JaulaRepositoryPort,
        hospitalizaciones: HospitalizacionRepositoryPort,
        tramos: TramoHospitalizacionRepositoryPort,
        ocupacion: OcupacionJaulasPort,
        transaccion: TransaccionPort,
        ahora: () => Date,
      ) =>
        new RegistrarIngresoAHospitalizacionService(
          contexto,
          pacientes,
          jaulas,
          hospitalizaciones,
          tramos,
          ocupacion,
          transaccion,
          ahora,
        ),
      inject: [
        CONTEXTO_PETICION_PORT,
        PACIENTES_PORT,
        JAULA_REPOSITORY,
        HOSPITALIZACION_REPOSITORY,
        TRAMO_HOSPITALIZACION_REPOSITORY,
        OCUPACION_JAULAS_PORT,
        TRANSACCION_PORT,
        RELOJ_HORARIOS,
      ],
    },
    {
      provide: GESTIONAR_JAULAS_USE_CASE,
      useFactory: (
        contexto: ContextoPeticionPort,
        jaulas: JaulaRepositoryPort,
        historial: JaulaTarifaHistorialRepositoryPort,
        ocupacion: OcupacionJaulasPort,
        transaccion: TransaccionPort,
      ) =>
        new GestionarJaulasYTarifasDeEstanciaService(
          contexto,
          jaulas,
          historial,
          ocupacion,
          transaccion,
        ),
      inject: [
        CONTEXTO_PETICION_PORT,
        JAULA_REPOSITORY,
        JAULA_TARIFA_HISTORIAL_REPOSITORY,
        OCUPACION_JAULAS_PORT,
        TRANSACCION_PORT,
      ],
    },
  ],
  exports: [JAULA_REPOSITORY, OCUPACION_JAULAS_PORT],
})
export class HospitalizacionModule {}
