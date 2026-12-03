// Feature M1-008
// Feature M1-009
// Feature M1-010
// App de M1 para las pruebas e2e del contexto `clinica`: núcleo + autenticación (RS256 con un par
// generado en la prueba) + clientes HTTP + el módulo REAL de `clinica` (controller, caso de uso y
// `FarmaciaHttpClient`) apuntando a un servidor HTTP que simula a Farmacia (M4). Sin PostgreSQL ni
// RabbitMQ.
import { DynamicModule, Global, Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { CONFIGURACION_MODULO } from '../../src/infrastructure/adapters/out/messaging/outbox.repository';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { AuthModule } from '../../src/infrastructure/config/auth.module';
import { ClientesHttpModule } from '../../src/infrastructure/config/clientes-http.module';
import { ClinicaModule } from '../../src/infrastructure/config/clinica.module';
import { ENTORNO, type Entorno } from '../../src/infrastructure/config/entorno';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { NucleoModule } from '../../src/infrastructure/config/nucleo.module';
import { DoblesDeAtencion, SoporteDeAtenciones } from './app-atencion';
import { entornoDePrueba } from './app-e2e';
import { FarmaciaSimulada } from './farmacia-simulada';
import { generarParRsa, type ParRsa } from './tokens';

@Global()
@Module({})
class SoporteDePruebaModule {
  static con(entorno: Entorno): DynamicModule {
    return {
      module: SoporteDePruebaModule,
      providers: [
        { provide: ENTORNO, useValue: entorno },
        { provide: CONFIGURACION_MODULO, useValue: MODULO },
      ],
      exports: [ENTORNO, CONFIGURACION_MODULO],
    };
  }
}

export interface AppClinica {
  app: NestExpressApplication;
  url: string;
  /** Par con el que se firman los tokens de la prueba (`firmarToken(par, claims)`). */
  par: ParRsa;
  /** La Farmacia simulada a la que apunta el cliente (hay que cerrarla al terminar). */
  farmacia: FarmaciaSimulada;
  /** M1-010: los dobles en memoria de la atención (acceso a datos, outbox, reloj fijo, extensiones). */
  dobles: DoblesDeAtencion;
}

export async function crearAppClinica(timeoutFarmaciaMs = 1000): Promise<AppClinica> {
  const par = generarParRsa();
  const farmacia = await FarmaciaSimulada.iniciar();
  const entorno = entornoDePrueba({
    plataformaPublicKeyPem: par.publicaPem,
    plataformaJwksUrl: undefined,
    clientes: [{ prefijoEnv: 'FARMACIA', baseUrl: farmacia.url, timeoutMs: timeoutFarmaciaMs }],
  });
  // M1-009: `clinica` importa `registro` y `catalogos`; su acceso a datos va en memoria.
  const dobles = new DoblesDeAtencion();
  const modulo = await dobles
    .aplicar(
      Test.createTestingModule({
        imports: [
          SoporteDePruebaModule.con(entorno),
          SoporteDeAtenciones.con(dobles),
          NucleoModule,
          AuthModule,
          ClientesHttpModule,
          ClinicaModule,
        ],
      }),
    )
    .compile();

  const app = modulo.createNestApplication<NestExpressApplication>();
  if (process.env.TEST_LOGS !== '1') app.useLogger(false);
  configurarAplicacion(app, entorno.corsOrigenes);
  configurarSwagger(app, 'M1 · Pacientes (prueba)', '0.1.0');
  await app.init();
  await app.listen(0, '127.0.0.1');
  const direccion = app.getHttpServer().address() as { port: number };
  return { app, url: `http://127.0.0.1:${direccion.port}`, par, farmacia, dobles };
}
