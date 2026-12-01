// Feature M0-002
// Feature M0-003
// Feature M0-004
// Contexto `clinicas`: conecta cada puerto con su adaptador (regla 4) y cada caso de uso con sus
// puertos. Usa el reloj, el hasheador y el generador de ids que exporta `IdentidadModule`.
import { Module } from '@nestjs/common';
import { ConsultarClinicasService } from '../../application/services/clinicas/consultar-clinicas.service';
import { GestionarSedesYDatosDeLaClinicaService } from '../../application/services/clinicas/gestionar-sedes-y-datos-de-la-clinica.service';
import { GestionarSuscripcionService } from '../../application/services/clinicas/gestionar-suscripcion.service';
import { RegistrarClinicaYSuscripcionService } from '../../application/services/clinicas/registrar-clinica-y-suscripcion.service';
import { CONSULTAR_CLINICAS_USE_CASE } from '../../domain/ports/in/clinicas/consultar-clinicas.use-case';
import { GESTIONAR_SEDES_Y_DATOS_DE_LA_CLINICA_USE_CASE } from '../../domain/ports/in/clinicas/gestionar-sedes-y-datos-de-la-clinica.use-case';
import { GESTIONAR_SUSCRIPCION_USE_CASE } from '../../domain/ports/in/clinicas/gestionar-suscripcion.use-case';
import { REGISTRAR_CLINICA_Y_SUSCRIPCION_USE_CASE } from '../../domain/ports/in/clinicas/registrar-clinica-y-suscripcion.use-case';
import { CLINICA_REPOSITORY_PORT } from '../../domain/ports/out/clinicas/clinica.repository.port';
import { SEDE_REPOSITORY_PORT } from '../../domain/ports/out/clinicas/sede.repository.port';
import { GENERADOR_CONTRASENA_TEMPORAL_PORT } from '../../domain/ports/out/clinicas/generador-contrasena-temporal.port';
import { GENERADOR_SECRETOS_PORT } from '../../domain/ports/out/identidad/generador-secretos.port';
import { HASHEADOR_CONTRASENA_PORT } from '../../domain/ports/out/identidad/hasheador-contrasena.port';
import { TRANSACCION_PORT } from '../../domain/ports/out/transaccion.port';
import { GestionarSedesYDatosDeLaClinicaController } from '../adapters/in/http/clinicas/gestionar-sedes-y-datos-de-la-clinica.controller';
import { RegistrarClinicaYSuscripcionController } from '../adapters/in/http/clinicas/registrar-clinica-y-suscripcion.controller';
import { PrismaClinicaRepository } from '../adapters/out/persistence/clinicas/prisma-clinica.repository';
import { PrismaSedeRepository } from '../adapters/out/persistence/clinicas/prisma-sede.repository';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { GeneradorContrasenaTemporalCrypto } from '../adapters/out/security/generador-contrasena-temporal-crypto';

@Module({
  controllers: [RegistrarClinicaYSuscripcionController, GestionarSedesYDatosDeLaClinicaController],
  providers: [
    // Puertos de salida
    {
      provide: CLINICA_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaClinicaRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: SEDE_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaSedeRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: GENERADOR_CONTRASENA_TEMPORAL_PORT,
      useFactory: () => new GeneradorContrasenaTemporalCrypto(),
    },

    // Casos de uso (puertos de entrada)
    {
      provide: REGISTRAR_CLINICA_Y_SUSCRIPCION_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof RegistrarClinicaYSuscripcionService>
      ) => new RegistrarClinicaYSuscripcionService(...dependencias),
      inject: [
        TRANSACCION_PORT,
        CLINICA_REPOSITORY_PORT,
        HASHEADOR_CONTRASENA_PORT,
        GENERADOR_SECRETOS_PORT,
        GENERADOR_CONTRASENA_TEMPORAL_PORT,
      ],
    },
    {
      provide: CONSULTAR_CLINICAS_USE_CASE,
      useFactory: (...dependencias: ConstructorParameters<typeof ConsultarClinicasService>) =>
        new ConsultarClinicasService(...dependencias),
      inject: [CLINICA_REPOSITORY_PORT],
    },
    {
      provide: GESTIONAR_SUSCRIPCION_USE_CASE,
      useFactory: (...dependencias: ConstructorParameters<typeof GestionarSuscripcionService>) =>
        new GestionarSuscripcionService(...dependencias),
      inject: [TRANSACCION_PORT, CLINICA_REPOSITORY_PORT],
    },
    {
      provide: GESTIONAR_SEDES_Y_DATOS_DE_LA_CLINICA_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof GestionarSedesYDatosDeLaClinicaService>
      ) => new GestionarSedesYDatosDeLaClinicaService(...dependencias),
      inject: [
        TRANSACCION_PORT,
        CLINICA_REPOSITORY_PORT,
        SEDE_REPOSITORY_PORT,
        GENERADOR_SECRETOS_PORT,
      ],
    },
  ],
  // M0-004: el contexto `usuarios` reutiliza el acceso a datos de clínicas y sedes y el generador.
  exports: [CLINICA_REPOSITORY_PORT, SEDE_REPOSITORY_PORT, GENERADOR_CONTRASENA_TEMPORAL_PORT],
})
export class ClinicasModule {}
