// Feature M0-001
// Feature M0-002
// Feature M0-003
// Feature M0-004
// App de M0 para las pruebas e2e: núcleo + autenticación + el módulo REAL de identidad (controllers,
// casos de uso, firma con jose, bcrypt) con acceso a datos y reloj en memoria. Sin PostgreSQL.
import { DynamicModule, Global, Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { USUARIO_REPOSITORY_PORT } from '../../src/domain/ports/out/usuarios/usuario.repository.port';
import { CLINICA_REPOSITORY_PORT } from '../../src/domain/ports/out/clinicas/clinica.repository.port';
import { SEDE_REPOSITORY_PORT } from '../../src/domain/ports/out/clinicas/sede.repository.port';
import { CODIGO_AUTORIZACION_REPOSITORY_PORT } from '../../src/domain/ports/out/identidad/codigo-autorizacion.repository.port';
import { RELOJ_PORT } from '../../src/domain/ports/out/identidad/reloj.port';
import { SESION_SSO_REPOSITORY_PORT } from '../../src/domain/ports/out/identidad/sesion-sso.repository.port';
import { USUARIO_IDENTIDAD_REPOSITORY_PORT } from '../../src/domain/ports/out/identidad/usuario-identidad.repository.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { ENTORNO, type Entorno } from '../../src/infrastructure/config/entorno';
import {
  ENTORNO_IDENTIDAD,
  parsearEntornoIdentidad,
} from '../../src/infrastructure/config/entorno-identidad';
import { AuthModule } from '../../src/infrastructure/config/auth.module';
import { ClinicasModule } from '../../src/infrastructure/config/clinicas.module';
import { IdentidadModule } from '../../src/infrastructure/config/identidad.module';
import { NucleoModule } from '../../src/infrastructure/config/nucleo.module';
import { UsuariosModule } from '../../src/infrastructure/config/usuarios.module';
import { entornoDePrueba } from './app-e2e';
import { ClinicasMemoria, SedesMemoria } from './clinicas-memoria';
import { TransaccionMemoria } from './dobles';
import { UsuariosMemoria } from './usuarios-memoria';
import {
  CodigoAutorizacionMemoria,
  RelojControlable,
  SesionSsoMemoria,
  UsuarioIdentidadMemoria,
} from './identidad-memoria';
import { generarParRsa, type ParRsa } from './tokens';

export const APP_M1 = 'http://localhost:5171';
export const APP_M2 = 'http://localhost:5172';
export const URL_LOGIN_M0 = 'http://localhost:5170/login';

@Global()
@Module({})
class SoporteDePruebaModule {
  static con(entorno: Entorno, transaccion: TransaccionMemoria): DynamicModule {
    return {
      module: SoporteDePruebaModule,
      providers: [
        { provide: ENTORNO, useValue: entorno },
        { provide: TRANSACCION_PORT, useValue: transaccion },
      ],
      exports: [ENTORNO, TRANSACCION_PORT],
    };
  }
}

export interface OpcionesAppIdentidad {
  /** Clave anterior que M0 conserva: se publica en el JWKS y sigue validando. */
  claveAnterior?: ParRsa;
  appsPermitidas?: string[];
  /** M0-002: agrega el módulo real de clínicas con su acceso a datos en memoria. */
  conClinicas?: boolean;
  /** M0-004: agrega el módulo real de usuarios (implica `conClinicas`). */
  conUsuarios?: boolean;
}

export interface AppIdentidad {
  app: NestExpressApplication;
  url: string;
  usuarios: UsuarioIdentidadMemoria;
  sesiones: SesionSsoMemoria;
  codigos: CodigoAutorizacionMemoria;
  reloj: RelojControlable;
  /** Solo con `conClinicas`. */
  clinicas: ClinicasMemoria;
  /** Solo con `conClinicas` (M0-003). */
  sedes: SedesMemoria;
  /** Solo con `conUsuarios` (M0-004). */
  gestionUsuarios: UsuariosMemoria;
  claveVigente: ParRsa;
  claveAnterior?: ParRsa;
}

export async function crearAppIdentidad(
  opciones: OpcionesAppIdentidad = {},
): Promise<AppIdentidad> {
  const claveVigente = generarParRsa('vet-test-2');
  const usuarios = new UsuarioIdentidadMemoria();
  const sesiones = new SesionSsoMemoria();
  const codigos = new CodigoAutorizacionMemoria();
  const reloj = new RelojControlable();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(usuarios);
  transaccion.registrar(sesiones as unknown as { guardar(): () => void });
  const clinicas = new ClinicasMemoria(usuarios);
  transaccion.registrar(clinicas);
  const sedes = new SedesMemoria(clinicas, usuarios);
  const gestionUsuarios = new UsuariosMemoria(usuarios, clinicas);
  transaccion.registrar(gestionUsuarios);

  const entornoIdentidad = parsearEntornoIdentidad({
    JWT_PRIVATE_KEY_PEM: claveVigente.privada,
    JWT_KID: claveVigente.kid,
    ...(opciones.claveAnterior
      ? {
          JWT_PREVIOUS_PUBLIC_KEY_PEM: opciones.claveAnterior.publicaPem,
          JWT_PREVIOUS_KID: opciones.claveAnterior.kid,
        }
      : {}),
    APPS_PERMITIDAS: (opciones.appsPermitidas ?? [APP_M1, APP_M2]).join(','),
    URL_LOGIN: URL_LOGIN_M0,
  });

  const entorno = entornoDePrueba({ plataformaPublicKeyPem: undefined });
  const modulo = await Test.createTestingModule({
    imports: [
      SoporteDePruebaModule.con(entorno, transaccion),
      NucleoModule,
      AuthModule,
      IdentidadModule,
      ...(opciones.conClinicas || opciones.conUsuarios ? [ClinicasModule] : []),
      ...(opciones.conUsuarios ? [UsuariosModule] : []),
    ],
  })
    .overrideProvider(ENTORNO_IDENTIDAD)
    .useValue(entornoIdentidad)
    .overrideProvider(USUARIO_IDENTIDAD_REPOSITORY_PORT)
    .useValue(usuarios)
    .overrideProvider(SESION_SSO_REPOSITORY_PORT)
    .useValue(sesiones)
    .overrideProvider(CODIGO_AUTORIZACION_REPOSITORY_PORT)
    .useValue(codigos)
    .overrideProvider(RELOJ_PORT)
    .useValue(reloj)
    .overrideProvider(CLINICA_REPOSITORY_PORT)
    .useValue(clinicas)
    .overrideProvider(SEDE_REPOSITORY_PORT)
    .useValue(sedes)
    .overrideProvider(USUARIO_REPOSITORY_PORT)
    .useValue(gestionUsuarios)
    .compile();

  const app = modulo.createNestApplication<NestExpressApplication>();
  if (process.env.TEST_LOGS !== '1') app.useLogger(false);
  configurarAplicacion(app, entorno.corsOrigenes);
  configurarSwagger(app, 'M0 · Plataforma (prueba)', '0.1.0');
  await app.init();
  await app.listen(0, '127.0.0.1');
  const direccion = app.getHttpServer().address() as { port: number };
  return {
    app,
    url: `http://127.0.0.1:${direccion.port}`,
    usuarios,
    sesiones,
    codigos,
    reloj,
    clinicas,
    sedes,
    gestionUsuarios,
    claveVigente,
    claveAnterior: opciones.claveAnterior,
  };
}
