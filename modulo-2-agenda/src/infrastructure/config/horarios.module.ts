// Feature M2-001
// Feature M2-005
import { Module } from '@nestjs/common';
import { GestionarHorariosDeVeterinariosService } from '../../application/services/horarios/gestionar-horarios-de-veterinarios.service';
import { GESTIONAR_HORARIOS_USE_CASE } from '../../domain/ports/in/horarios/gestionar-horarios-de-veterinarios.use-case';
import {
  CONTEXTO_PETICION_PORT,
  type ContextoPeticionPort,
} from '../../domain/ports/out/contexto-peticion.port';
import {
  CITAS_EN_RANGO_PORT,
  type CitasEnRangoPort,
} from '../../domain/ports/out/horarios/citas-en-rango.port';
import {
  HORARIOS_REPOSITORY,
  type HorariosRepositoryPort,
} from '../../domain/ports/out/horarios/horarios.repository.port';
import { PLATAFORMA_PORT, type PlataformaPort } from '../../domain/ports/out/plataforma.port';
import { GestionarHorariosDeVeterinariosController } from '../adapters/in/http/horarios/gestionar-horarios-de-veterinarios.controller';
import { FabricaClientesHttp } from '../adapters/out/http/fabrica-clientes-http';
import { PlataformaHttpClient } from '../adapters/out/http/plataforma-http.client';
import { PrismaCitaRepository } from '../adapters/out/persistence/citas/prisma-cita.repository';
import { PrismaHorariosRepository } from '../adapters/out/persistence/horarios/prisma-horarios.repository';
import { NucleoModule } from './nucleo.module';

export const RELOJ_HORARIOS = Symbol('RELOJ_HORARIOS');

@Module({
  imports: [NucleoModule],
  controllers: [GestionarHorariosDeVeterinariosController],
  providers: [
    { provide: HORARIOS_REPOSITORY, useClass: PrismaHorariosRepository },
    PrismaCitaRepository,
    { provide: CITAS_EN_RANGO_PORT, useExisting: PrismaCitaRepository },
    { provide: RELOJ_HORARIOS, useValue: () => new Date() },
    {
      provide: PLATAFORMA_PORT,
      useFactory: (fabrica: FabricaClientesHttp) =>
        new PlataformaHttpClient(fabrica.para('PLATAFORMA')),
      inject: [FabricaClientesHttp],
    },
    {
      provide: GESTIONAR_HORARIOS_USE_CASE,
      useFactory: (
        contexto: ContextoPeticionPort,
        horarios: HorariosRepositoryPort,
        plataforma: PlataformaPort,
        citas: CitasEnRangoPort,
        ahora: () => Date,
      ) => new GestionarHorariosDeVeterinariosService(contexto, horarios, plataforma, citas, ahora),
      inject: [
        CONTEXTO_PETICION_PORT,
        HORARIOS_REPOSITORY,
        PLATAFORMA_PORT,
        CITAS_EN_RANGO_PORT,
        RELOJ_HORARIOS,
      ],
    },
  ],
  exports: [HORARIOS_REPOSITORY, PrismaCitaRepository, RELOJ_HORARIOS],
})
export class HorariosModule {}
