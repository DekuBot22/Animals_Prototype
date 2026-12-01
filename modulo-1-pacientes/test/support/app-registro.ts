// Feature M1-003
// Feature M1-004
// Feature M1-006
// App de M1 para las pruebas e2e de tutores: núcleo + autenticación (RS256 con un par generado en
// la prueba) + el módulo REAL del contexto `registro` (controller, caso de uso y el adaptador del
// outbox con la fábrica de sobres real), con el acceso a datos y el outbox en memoria. Sin
// PostgreSQL ni RabbitMQ. M1-004 (mascotas) agrega al mismo contexto sus dobles, el contador del
// número de historia y el catálogo de M1-001 (especies y razas), que el contexto importa.
import { DynamicModule, Global, Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ESPECIE_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/especie.repository.port';
import { ESQUEMA_DOSIS_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/esquema-dosis.repository.port';
import { ESQUEMA_VACUNACION_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/esquema-vacunacion.repository.port';
import { RAZA_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/raza.repository.port';
import { SERVICIO_PRECIO_HISTORIAL_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/servicio-precio-historial.repository.port';
import { SERVICIO_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/servicio.repository.port';
import { CONSECUTIVO_PORT } from '../../src/domain/ports/out/consecutivo.port';
import { OUTBOX_PORT } from '../../src/domain/ports/out/outbox.port';
import { MASCOTA_TUTOR_HISTORIAL_REPOSITORY_PORT } from '../../src/domain/ports/out/registro/mascota-tutor-historial.repository.port';
import { MASCOTA_REPOSITORY_PORT } from '../../src/domain/ports/out/registro/mascota.repository.port';
import { PACIENTE_BUSQUEDA_PORT } from '../../src/domain/ports/out/registro/paciente-busqueda.port';
import { TUTOR_REPOSITORY_PORT } from '../../src/domain/ports/out/registro/tutor.repository.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { FabricaSobres } from '../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { AuthModule } from '../../src/infrastructure/config/auth.module';
import { ENTORNO, type Entorno } from '../../src/infrastructure/config/entorno';
import { NucleoModule } from '../../src/infrastructure/config/nucleo.module';
import { RegistroModule } from '../../src/infrastructure/config/registro.module';
import { entornoDePrueba } from './app-e2e';
import {
  AlmacenCatalogos,
  DosisMemoria,
  EspeciesMemoria,
  EsquemasMemoria,
  RazasMemoria,
} from './catalogos-memoria';
import { TransaccionMemoria } from './dobles';
import {
  AlmacenMascotas,
  ConsecutivoMemoria,
  HistorialTutorMemoria,
  MascotasMemoria,
} from './mascotas-memoria';
import { PacientesMemoria } from './pacientes-memoria';
import { AlmacenServicios, HistorialPreciosMemoria, ServiciosMemoria } from './servicios-memoria';
import { AlmacenTutores, OutboxDelModulo, TutoresMemoria } from './tutores-memoria';
import { generarParRsa, type ParRsa } from './tokens';

@Global()
@Module({})
class SoporteDePruebaModule {
  static con(
    entorno: Entorno,
    transaccion: TransaccionMemoria,
    outbox: OutboxDelModulo,
    consecutivo: ConsecutivoMemoria,
  ): DynamicModule {
    return {
      module: SoporteDePruebaModule,
      imports: [NucleoModule],
      providers: [
        { provide: ENTORNO, useValue: entorno },
        { provide: TRANSACCION_PORT, useValue: transaccion },
        { provide: OUTBOX_PORT, useValue: outbox },
        { provide: CONSECUTIVO_PORT, useValue: consecutivo },
        {
          provide: FabricaSobres,
          useFactory: (contexto: ContextoPeticionService) => new FabricaSobres(contexto),
          inject: [ContextoPeticionService],
        },
      ],
      exports: [ENTORNO, TRANSACCION_PORT, OUTBOX_PORT, CONSECUTIVO_PORT, FabricaSobres],
    };
  }
}

export interface AppRegistro {
  app: NestExpressApplication;
  url: string;
  /** Par con el que se firman los tokens de la prueba (`firmarToken(par, claims)`). */
  par: ParRsa;
  tutores: AlmacenTutores;
  outbox: OutboxDelModulo;
  /** M1-004: mascotas, historial de tutor y contador del número de historia. */
  mascotas: AlmacenMascotas;
  consecutivo: ConsecutivoMemoria;
  /** M1-001 (especies y razas), que el contexto importa. */
  catalogos: AlmacenCatalogos;
}

export async function crearAppRegistro(): Promise<AppRegistro> {
  const par = generarParRsa();
  const tutores = new AlmacenTutores();
  const outbox = new OutboxDelModulo();
  const mascotas = new AlmacenMascotas();
  const consecutivo = new ConsecutivoMemoria(mascotas);
  const catalogos = new AlmacenCatalogos();
  const servicios = new AlmacenServicios();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(tutores);
  transaccion.registrar(outbox);
  transaccion.registrar(mascotas);
  transaccion.registrar(catalogos);
  transaccion.registrar(servicios);

  const entorno = entornoDePrueba({
    plataformaPublicKeyPem: par.publicaPem,
    plataformaJwksUrl: undefined,
  });
  const modulo = await Test.createTestingModule({
    imports: [
      SoporteDePruebaModule.con(entorno, transaccion, outbox, consecutivo),
      NucleoModule,
      AuthModule,
      RegistroModule,
    ],
  })
    .overrideProvider(TUTOR_REPOSITORY_PORT)
    .useValue(new TutoresMemoria(tutores))
    .overrideProvider(MASCOTA_REPOSITORY_PORT)
    .useValue(new MascotasMemoria(mascotas))
    .overrideProvider(MASCOTA_TUTOR_HISTORIAL_REPOSITORY_PORT)
    .useValue(new HistorialTutorMemoria(mascotas))
    .overrideProvider(PACIENTE_BUSQUEDA_PORT)
    .useValue(new PacientesMemoria(mascotas, tutores, catalogos))
    .overrideProvider(ESPECIE_REPOSITORY_PORT)
    .useValue(new EspeciesMemoria(catalogos))
    .overrideProvider(RAZA_REPOSITORY_PORT)
    .useValue(new RazasMemoria(catalogos))
    .overrideProvider(ESQUEMA_VACUNACION_REPOSITORY_PORT)
    .useValue(new EsquemasMemoria(catalogos))
    .overrideProvider(ESQUEMA_DOSIS_REPOSITORY_PORT)
    .useValue(new DosisMemoria(catalogos))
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
  return {
    app,
    url: `http://127.0.0.1:${direccion.port}`,
    par,
    tutores,
    outbox,
    mascotas,
    consecutivo,
    catalogos,
  };
}
