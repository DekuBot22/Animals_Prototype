// Feature M2-002
import { Module } from '@nestjs/common';
import { GestionarJaulasYTarifasDeEstanciaService } from '../../application/services/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.service';
import { GESTIONAR_JAULAS_USE_CASE } from '../../domain/ports/in/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.use-case';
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
import { OcupacionJaulasLibre } from '../adapters/out/persistence/hospitalizacion/ocupacion-jaulas-libre.adapter';
import { PrismaJaulaRepository } from '../adapters/out/persistence/hospitalizacion/prisma-jaula.repository';
import { PrismaJaulaTarifaHistorialRepository } from '../adapters/out/persistence/hospitalizacion/prisma-jaula-tarifa-historial.repository';
import { NucleoModule } from './nucleo.module';

@Module({
  imports: [NucleoModule],
  controllers: [GestionarJaulasYTarifasDeEstanciaController],
  providers: [
    { provide: JAULA_REPOSITORY, useClass: PrismaJaulaRepository },
    { provide: JAULA_TARIFA_HISTORIAL_REPOSITORY, useClass: PrismaJaulaTarifaHistorialRepository },
    { provide: OCUPACION_JAULAS_PORT, useClass: OcupacionJaulasLibre },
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
