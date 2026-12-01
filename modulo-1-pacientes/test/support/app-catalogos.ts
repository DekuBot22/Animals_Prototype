// Feature M1-001
// Feature M1-002
// App de M1 para las pruebas e2e del catálogo: núcleo + autenticación (RS256 con un par generado
// en la prueba) + el módulo REAL de catálogos (controller, caso de uso) con el acceso a datos en
// memoria. Sin PostgreSQL ni RabbitMQ.
import { DynamicModule, Global, Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ESPECIE_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/especie.repository.port';
import { ESQUEMA_DOSIS_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/esquema-dosis.repository.port';
import { ESQUEMA_VACUNACION_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/esquema-vacunacion.repository.port';
import { RAZA_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/raza.repository.port';
import { SERVICIO_PRECIO_HISTORIAL_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/servicio-precio-historial.repository.port';
import { SERVICIO_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/servicio.repository.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { AuthModule } from '../../src/infrastructure/config/auth.module';
import { CatalogosModule } from '../../src/infrastructure/config/catalogos.module';
import { ENTORNO, type Entorno } from '../../src/infrastructure/config/entorno';
import { NucleoModule } from '../../src/infrastructure/config/nucleo.module';
import { entornoDePrueba } from './app-e2e';
import {
  AlmacenCatalogos,
  DosisMemoria,
  EspeciesMemoria,
  EsquemasMemoria,
  RazasMemoria,
} from './catalogos-memoria';
import { TransaccionMemoria } from './dobles';
import { AlmacenServicios, HistorialPreciosMemoria, ServiciosMemoria } from './servicios-memoria';
import { generarParRsa, type ParRsa } from './tokens';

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

export interface AppCatalogos {
  app: NestExpressApplication;
  url: string;
  /** Par con el que se firman los tokens de la prueba (`firmarToken(par, claims)`). */
  par: ParRsa;
  almacen: AlmacenCatalogos;
  esquemas: EsquemasMemoria;
  /** M1-002: servicios y su historial de precios. */
  servicios: AlmacenServicios;
}

export async function crearAppCatalogos(): Promise<AppCatalogos> {
  const par = generarParRsa();
  const almacen = new AlmacenCatalogos();
  const esquemas = new EsquemasMemoria(almacen);
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(almacen);
  const servicios = new AlmacenServicios();
  transaccion.registrar(servicios);

  const entorno = entornoDePrueba({
    plataformaPublicKeyPem: par.publicaPem,
    plataformaJwksUrl: undefined,
  });
  const modulo = await Test.createTestingModule({
    imports: [
      SoporteDePruebaModule.con(entorno, transaccion),
      NucleoModule,
      AuthModule,
      CatalogosModule,
    ],
  })
    .overrideProvider(ESPECIE_REPOSITORY_PORT)
    .useValue(new EspeciesMemoria(almacen))
    .overrideProvider(RAZA_REPOSITORY_PORT)
    .useValue(new RazasMemoria(almacen))
    .overrideProvider(ESQUEMA_VACUNACION_REPOSITORY_PORT)
    .useValue(esquemas)
    .overrideProvider(ESQUEMA_DOSIS_REPOSITORY_PORT)
    .useValue(new DosisMemoria(almacen))
    .overrideProvider(SERVICIO_REPOSITORY_PORT)
    .useValue(new ServiciosMemoria(servicios))
    .overrideProvider(SERVICIO_PRECIO_HISTORIAL_REPOSITORY_PORT)
    .useValue(new HistorialPreciosMemoria(servicios))
    .compile();

  const app = modulo.createNestApplication<NestExpressApplication>();
  if (process.env.TEST_LOGS !== '1') app.useLogger(false);
  configurarAplicacion(app, entorno.corsOrigenes);
  configurarSwagger(app, 'M1 · Pacientes (prueba)', '0.1.0');
  await app.init();
  await app.listen(0, '127.0.0.1');
  const direccion = app.getHttpServer().address() as { port: number };
  return { app, url: `http://127.0.0.1:${direccion.port}`, par, almacen, esquemas, servicios };
}
