// Feature M0-001
// Feature M0-002
// Contexto `identidad`: conecta cada puerto con su adaptador (regla 4) y cada caso de uso con sus
// puertos. Es global porque aporta a la base dos extensiones: las claves públicas locales del
// guard de M0 y las búsquedas previas a la autenticación del verificador de aislamiento.
import { Global, Module } from '@nestjs/common';
import { AppsPermitidas } from '../../domain/model/identidad/apps-permitidas';
import { AutorizarAppService } from '../../application/services/identidad/autorizar-app.service';
import { CambiarContrasenaService } from '../../application/services/identidad/cambiar-contrasena.service';
import { CanjearCodigoService } from '../../application/services/identidad/canjear-codigo.service';
import { CerrarSesionService } from '../../application/services/identidad/cerrar-sesion.service';
import { ConsultarUsuarioActualService } from '../../application/services/identidad/consultar-usuario-actual.service';
import { IniciarSesionService } from '../../application/services/identidad/iniciar-sesion.service';
import { ObtenerJwksService } from '../../application/services/identidad/obtener-jwks.service';
import { AUTORIZAR_APP_USE_CASE } from '../../domain/ports/in/identidad/autorizar-app.use-case';
import { CAMBIAR_CONTRASENA_USE_CASE } from '../../domain/ports/in/identidad/cambiar-contrasena.use-case';
import { CANJEAR_CODIGO_USE_CASE } from '../../domain/ports/in/identidad/canjear-codigo.use-case';
import { CERRAR_SESION_USE_CASE } from '../../domain/ports/in/identidad/cerrar-sesion.use-case';
import { CONSULTAR_USUARIO_ACTUAL_USE_CASE } from '../../domain/ports/in/identidad/consultar-usuario-actual.use-case';
import { INICIAR_SESION_USE_CASE } from '../../domain/ports/in/identidad/iniciar-sesion.use-case';
import { OBTENER_JWKS_USE_CASE } from '../../domain/ports/in/identidad/obtener-jwks.use-case';
import { CODIGO_AUTORIZACION_REPOSITORY_PORT } from '../../domain/ports/out/identidad/codigo-autorizacion.repository.port';
import { EMISOR_TOKEN_PORT } from '../../domain/ports/out/identidad/emisor-token.port';
import { GENERADOR_SECRETOS_PORT } from '../../domain/ports/out/identidad/generador-secretos.port';
import { HASHEADOR_CONTRASENA_PORT } from '../../domain/ports/out/identidad/hasheador-contrasena.port';
import { RELOJ_PORT } from '../../domain/ports/out/identidad/reloj.port';
import { SESION_SSO_REPOSITORY_PORT } from '../../domain/ports/out/identidad/sesion-sso.repository.port';
import { USUARIO_IDENTIDAD_REPOSITORY_PORT } from '../../domain/ports/out/identidad/usuario-identidad.repository.port';
import { TRANSACCION_PORT } from '../../domain/ports/out/transaccion.port';
import { IniciarSesionController } from '../adapters/in/http/identidad/iniciar-sesion.controller';
import { JwksController } from '../adapters/in/http/identidad/jwks.controller';
import { SsoController } from '../adapters/in/http/identidad/sso.controller';
import { BUSQUEDAS_PREVIAS_A_LA_AUTENTICACION } from '../adapters/out/persistence/identidad/busquedas-previas-a-la-autenticacion';
import { PrismaCodigoAutorizacionRepository } from '../adapters/out/persistence/identidad/prisma-codigo-autorizacion.repository';
import { PrismaSesionSsoRepository } from '../adapters/out/persistence/identidad/prisma-sesion-sso.repository';
import { PrismaUsuarioIdentidadRepository } from '../adapters/out/persistence/identidad/prisma-usuario-identidad.repository';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { BUSQUEDAS_SIN_CLINICA } from '../adapters/out/persistence/verificador-filtro-clinica';
import { EmisorTokenJose } from '../adapters/out/security/emisor-token-jose';
import { GeneradorSecretosCrypto } from '../adapters/out/security/generador-secretos-crypto';
import { HasheadorBcrypt } from '../adapters/out/security/hasheador-bcrypt';
import { RelojSistema } from '../adapters/out/sistema/reloj-sistema';
import { CLAVES_PUBLICAS_LOCALES } from '../auth/jwt.estrategia';
import {
  ENTORNO_IDENTIDAD,
  parsearEntornoIdentidad,
  type EntornoIdentidad,
} from './entorno-identidad';

@Global()
@Module({
  controllers: [IniciarSesionController, SsoController, JwksController],
  providers: [
    // La app no arranca sin clave privada válida: `parsearEntornoIdentidad` lanza al crearse.
    { provide: ENTORNO_IDENTIDAD, useFactory: () => parsearEntornoIdentidad(process.env) },
    {
      provide: CLAVES_PUBLICAS_LOCALES,
      useFactory: (entorno: EntornoIdentidad) => entorno.clavesPublicas,
      inject: [ENTORNO_IDENTIDAD],
    },
    { provide: BUSQUEDAS_SIN_CLINICA, useValue: BUSQUEDAS_PREVIAS_A_LA_AUTENTICACION },

    // Puertos de salida
    { provide: RELOJ_PORT, useFactory: () => new RelojSistema() },
    { provide: GENERADOR_SECRETOS_PORT, useFactory: () => new GeneradorSecretosCrypto() },
    { provide: HASHEADOR_CONTRASENA_PORT, useFactory: () => new HasheadorBcrypt() },
    {
      provide: EMISOR_TOKEN_PORT,
      useFactory: (entorno: EntornoIdentidad) => new EmisorTokenJose(entorno),
      inject: [ENTORNO_IDENTIDAD],
    },
    {
      provide: USUARIO_IDENTIDAD_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaUsuarioIdentidadRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: SESION_SSO_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaSesionSsoRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: CODIGO_AUTORIZACION_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaCodigoAutorizacionRepository(prisma),
      inject: [PrismaService],
    },

    // Casos de uso (puertos de entrada)
    {
      provide: INICIAR_SESION_USE_CASE,
      useFactory: (...dependencias: ConstructorParameters<typeof IniciarSesionService>) =>
        new IniciarSesionService(...dependencias),
      inject: [
        TRANSACCION_PORT,
        USUARIO_IDENTIDAD_REPOSITORY_PORT,
        SESION_SSO_REPOSITORY_PORT,
        HASHEADOR_CONTRASENA_PORT,
        EMISOR_TOKEN_PORT,
        GENERADOR_SECRETOS_PORT,
        RELOJ_PORT,
      ],
    },
    {
      provide: CONSULTAR_USUARIO_ACTUAL_USE_CASE,
      useFactory: (...dependencias: ConstructorParameters<typeof ConsultarUsuarioActualService>) =>
        new ConsultarUsuarioActualService(...dependencias),
      inject: [USUARIO_IDENTIDAD_REPOSITORY_PORT],
    },
    {
      provide: OBTENER_JWKS_USE_CASE,
      useFactory: (...dependencias: ConstructorParameters<typeof ObtenerJwksService>) =>
        new ObtenerJwksService(...dependencias),
      inject: [EMISOR_TOKEN_PORT],
    },
    {
      provide: AUTORIZAR_APP_USE_CASE,
      useFactory: (
        entorno: EntornoIdentidad,
        ...dependencias: [
          ConstructorParameters<typeof AutorizarAppService>[1],
          ConstructorParameters<typeof AutorizarAppService>[2],
          ConstructorParameters<typeof AutorizarAppService>[3],
          ConstructorParameters<typeof AutorizarAppService>[4],
          ConstructorParameters<typeof AutorizarAppService>[5],
        ]
      ) => new AutorizarAppService(new AppsPermitidas(entorno.appsPermitidas), ...dependencias),
      inject: [
        ENTORNO_IDENTIDAD,
        SESION_SSO_REPOSITORY_PORT,
        USUARIO_IDENTIDAD_REPOSITORY_PORT,
        CODIGO_AUTORIZACION_REPOSITORY_PORT,
        GENERADOR_SECRETOS_PORT,
        RELOJ_PORT,
      ],
    },
    {
      provide: CANJEAR_CODIGO_USE_CASE,
      useFactory: (...dependencias: ConstructorParameters<typeof CanjearCodigoService>) =>
        new CanjearCodigoService(...dependencias),
      inject: [
        CODIGO_AUTORIZACION_REPOSITORY_PORT,
        USUARIO_IDENTIDAD_REPOSITORY_PORT,
        EMISOR_TOKEN_PORT,
        GENERADOR_SECRETOS_PORT,
        RELOJ_PORT,
      ],
    },
    {
      provide: CERRAR_SESION_USE_CASE,
      useFactory: (...dependencias: ConstructorParameters<typeof CerrarSesionService>) =>
        new CerrarSesionService(...dependencias),
      inject: [SESION_SSO_REPOSITORY_PORT, RELOJ_PORT],
    },
    {
      provide: CAMBIAR_CONTRASENA_USE_CASE,
      useFactory: (...dependencias: ConstructorParameters<typeof CambiarContrasenaService>) =>
        new CambiarContrasenaService(...dependencias),
      inject: [TRANSACCION_PORT, USUARIO_IDENTIDAD_REPOSITORY_PORT, HASHEADOR_CONTRASENA_PORT],
    },
  ],
  // M0-002 (clinicas) reutiliza el hasheador, el generador de ids y el reloj.
  exports: [
    ENTORNO_IDENTIDAD,
    CLAVES_PUBLICAS_LOCALES,
    BUSQUEDAS_SIN_CLINICA,
    HASHEADOR_CONTRASENA_PORT,
    GENERADOR_SECRETOS_PORT,
    RELOJ_PORT,
  ],
})
export class IdentidadModule {}
