// Feature M1-003
// Feature M1-004
// Feature M1-005
// Feature M1-006
// Contexto `registro`: conecta cada puerto con su adaptador (regla 4) y cada caso de uso con sus
// puertos. Las features siguientes del contexto (M1-005, M1-006) agregan aquí su cableado. M1-004
// (mascotas) usa las especies y razas de `catalogos` (M1-001), por eso importa `CatalogosModule`. El outbox, la transacción y la fábrica de sobres vienen de los módulos globales de la
// base (Persistencia y Mensajería).
import { Module } from '@nestjs/common';
import { ConsultarPacienteYTutorService } from '../../application/services/registro/consultar-paciente-y-tutor.service';
import { GestionarMascotasService } from '../../application/services/registro/gestionar-mascotas.service';
import { GestionarTutoresService } from '../../application/services/registro/gestionar-tutores.service';
import { RegistrarFallecimientoService } from '../../application/services/registro/registrar-fallecimiento.service';
import { CONSULTAR_PACIENTE_Y_TUTOR_USE_CASE } from '../../domain/ports/in/registro/consultar-paciente-y-tutor.use-case';
import { GESTIONAR_MASCOTAS_USE_CASE } from '../../domain/ports/in/registro/gestionar-mascotas.use-case';
import { GESTIONAR_TUTORES_USE_CASE } from '../../domain/ports/in/registro/gestionar-tutores.use-case';
import { REGISTRAR_FALLECIMIENTO_USE_CASE } from '../../domain/ports/in/registro/registrar-fallecimiento.use-case';
import { ESPECIE_REPOSITORY_PORT } from '../../domain/ports/out/catalogos/especie.repository.port';
import { RAZA_REPOSITORY_PORT } from '../../domain/ports/out/catalogos/raza.repository.port';
import { CONSECUTIVO_PORT } from '../../domain/ports/out/consecutivo.port';
import { GENERADOR_ID_PORT } from '../../domain/ports/out/generador-id.port';
import { PACIENTE_BUSQUEDA_PORT } from '../../domain/ports/out/registro/paciente-busqueda.port';
import { MASCOTA_TUTOR_HISTORIAL_REPOSITORY_PORT } from '../../domain/ports/out/registro/mascota-tutor-historial.repository.port';
import { MASCOTA_EVENTOS_PORT } from '../../domain/ports/out/registro/mascota-eventos.port';
import { MASCOTA_REPOSITORY_PORT } from '../../domain/ports/out/registro/mascota.repository.port';
import { TUTOR_EVENTOS_PORT } from '../../domain/ports/out/registro/tutor-eventos.port';
import { TUTOR_REPOSITORY_PORT } from '../../domain/ports/out/registro/tutor.repository.port';
import { TRANSACCION_PORT } from '../../domain/ports/out/transaccion.port';
import { ConsultarPacienteYTutorController } from '../adapters/in/http/registro/consultar-paciente-y-tutor.controller';
import { GestionarMascotasController } from '../adapters/in/http/registro/gestionar-mascotas.controller';
import { GestionarTutoresController } from '../adapters/in/http/registro/gestionar-tutores.controller';
import { RegistrarFallecimientoController } from '../adapters/in/http/registro/registrar-fallecimiento.controller';
import { MascotaEventosOutbox } from '../adapters/out/messaging/mascota-eventos.outbox';
import { TutorEventosOutbox } from '../adapters/out/messaging/tutor-eventos.outbox';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { PrismaMascotaTutorHistorialRepository } from '../adapters/out/persistence/registro/prisma-mascota-tutor-historial.repository';
import { PrismaPacienteBusquedaRepository } from '../adapters/out/persistence/registro/prisma-paciente-busqueda.repository';
import { PrismaMascotaRepository } from '../adapters/out/persistence/registro/prisma-mascota.repository';
import { PrismaTutorRepository } from '../adapters/out/persistence/registro/prisma-tutor.repository';
import { GeneradorIdCrypto } from '../adapters/out/sistema/generador-id-crypto';
import { CatalogosModule } from './catalogos.module';

@Module({
  imports: [CatalogosModule],
  controllers: [
    GestionarTutoresController,
    GestionarMascotasController,
    RegistrarFallecimientoController,
    ConsultarPacienteYTutorController,
  ],
  providers: [
    // Puertos de salida
    { provide: GENERADOR_ID_PORT, useFactory: () => new GeneradorIdCrypto() },
    {
      provide: TUTOR_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaTutorRepository(prisma),
      inject: [PrismaService],
    },
    { provide: TUTOR_EVENTOS_PORT, useClass: TutorEventosOutbox },
    { provide: MASCOTA_EVENTOS_PORT, useClass: MascotaEventosOutbox },
    {
      provide: MASCOTA_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaMascotaRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: MASCOTA_TUTOR_HISTORIAL_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaMascotaTutorHistorialRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: PACIENTE_BUSQUEDA_PORT,
      useFactory: (prisma: PrismaService) => new PrismaPacienteBusquedaRepository(prisma),
      inject: [PrismaService],
    },

    // Casos de uso (puertos de entrada)
    {
      provide: GESTIONAR_TUTORES_USE_CASE,
      useFactory: (...dependencias: ConstructorParameters<typeof GestionarTutoresService>) =>
        new GestionarTutoresService(...dependencias),
      inject: [
        TRANSACCION_PORT,
        TUTOR_REPOSITORY_PORT,
        TUTOR_EVENTOS_PORT,
        GENERADOR_ID_PORT,
        MASCOTA_REPOSITORY_PORT,
      ],
    },
    {
      provide: GESTIONAR_MASCOTAS_USE_CASE,
      useFactory: (...dependencias: ConstructorParameters<typeof GestionarMascotasService>) =>
        new GestionarMascotasService(...dependencias),
      inject: [
        TRANSACCION_PORT,
        MASCOTA_REPOSITORY_PORT,
        MASCOTA_TUTOR_HISTORIAL_REPOSITORY_PORT,
        TUTOR_REPOSITORY_PORT,
        ESPECIE_REPOSITORY_PORT,
        RAZA_REPOSITORY_PORT,
        CONSECUTIVO_PORT,
        TUTOR_EVENTOS_PORT,
        GENERADOR_ID_PORT,
      ],
    },
    {
      provide: REGISTRAR_FALLECIMIENTO_USE_CASE,
      useFactory: (...dependencias: ConstructorParameters<typeof RegistrarFallecimientoService>) =>
        new RegistrarFallecimientoService(...dependencias),
      inject: [TRANSACCION_PORT, MASCOTA_REPOSITORY_PORT, MASCOTA_EVENTOS_PORT],
    },
    {
      provide: CONSULTAR_PACIENTE_Y_TUTOR_USE_CASE,
      useFactory: (...dependencias: ConstructorParameters<typeof ConsultarPacienteYTutorService>) =>
        new ConsultarPacienteYTutorService(...dependencias),
      inject: [
        PACIENTE_BUSQUEDA_PORT,
        MASCOTA_REPOSITORY_PORT,
        TUTOR_REPOSITORY_PORT,
        ESPECIE_REPOSITORY_PORT,
        RAZA_REPOSITORY_PORT,
      ],
    },
  ],
  // M1-004 (mascotas) y M1-006 (consultar paciente y tutor) leen los tutores; M1-005 (fallecimiento)
  // y M1-006 leen las mascotas.
  exports: [TUTOR_REPOSITORY_PORT, MASCOTA_REPOSITORY_PORT],
})
export class RegistroModule {}
