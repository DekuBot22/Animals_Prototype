// Feature M0-004
// Feature M0-005
// Contexto `usuarios`: conecta cada puerto con su adaptador (regla 4) y el caso de uso con sus
// puertos. Reutiliza lo que exportan `IdentidadModule` (hasheador, generador de ids) y
// `ClinicasModule` (acceso a datos de clínicas y sedes, generador de contraseña temporal).
import { Module } from '@nestjs/common';
import { ConsultarDatosDePlataformaService } from '../../application/services/usuarios/consultar-datos-de-plataforma.service';
import { GestionarUsuariosYRolesService } from '../../application/services/usuarios/gestionar-usuarios-y-roles.service';
import { CONSULTAR_DATOS_DE_PLATAFORMA_USE_CASE } from '../../domain/ports/in/usuarios/consultar-datos-de-plataforma.use-case';
import { GESTIONAR_USUARIOS_Y_ROLES_USE_CASE } from '../../domain/ports/in/usuarios/gestionar-usuarios-y-roles.use-case';
import { CLINICA_REPOSITORY_PORT } from '../../domain/ports/out/clinicas/clinica.repository.port';
import { GENERADOR_CONTRASENA_TEMPORAL_PORT } from '../../domain/ports/out/clinicas/generador-contrasena-temporal.port';
import { SEDE_REPOSITORY_PORT } from '../../domain/ports/out/clinicas/sede.repository.port';
import { GENERADOR_SECRETOS_PORT } from '../../domain/ports/out/identidad/generador-secretos.port';
import { HASHEADOR_CONTRASENA_PORT } from '../../domain/ports/out/identidad/hasheador-contrasena.port';
import { TRANSACCION_PORT } from '../../domain/ports/out/transaccion.port';
import { USUARIO_REPOSITORY_PORT } from '../../domain/ports/out/usuarios/usuario.repository.port';
import { ConsultarDatosDePlataformaController } from '../adapters/in/http/usuarios/consultar-datos-de-plataforma.controller';
import { GestionarUsuariosYRolesController } from '../adapters/in/http/usuarios/gestionar-usuarios-y-roles.controller';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { PrismaUsuarioRepository } from '../adapters/out/persistence/usuarios/prisma-usuario.repository';
import { ClinicasModule } from './clinicas.module';
import { IdentidadModule } from './identidad.module';

@Module({
  imports: [IdentidadModule, ClinicasModule],
  controllers: [GestionarUsuariosYRolesController, ConsultarDatosDePlataformaController],
  providers: [
    // Puertos de salida
    {
      provide: USUARIO_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaUsuarioRepository(prisma),
      inject: [PrismaService],
    },

    // Casos de uso (puertos de entrada)
    {
      provide: GESTIONAR_USUARIOS_Y_ROLES_USE_CASE,
      useFactory: (...dependencias: ConstructorParameters<typeof GestionarUsuariosYRolesService>) =>
        new GestionarUsuariosYRolesService(...dependencias),
      inject: [
        TRANSACCION_PORT,
        CLINICA_REPOSITORY_PORT,
        SEDE_REPOSITORY_PORT,
        USUARIO_REPOSITORY_PORT,
        HASHEADOR_CONTRASENA_PORT,
        GENERADOR_SECRETOS_PORT,
        GENERADOR_CONTRASENA_TEMPORAL_PORT,
      ],
    },
    {
      provide: CONSULTAR_DATOS_DE_PLATAFORMA_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof ConsultarDatosDePlataformaService>
      ) => new ConsultarDatosDePlataformaService(...dependencias),
      inject: [CLINICA_REPOSITORY_PORT, SEDE_REPOSITORY_PORT, USUARIO_REPOSITORY_PORT],
    },
  ],
})
export class UsuariosModule {}
