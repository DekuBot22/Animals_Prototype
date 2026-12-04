// Feature M1-009
// Feature M1-010
// Feature M1-011
// Feature M1-012
// Feature M1-013
// Feature M1-014
// App de M1 para las pruebas e2e de la atención clínica: núcleo + autenticación (RS256 con un par
// generado en la prueba) + el módulo REAL del contexto `clinica` (controller, casos de uso, adaptador
// del outbox con la fábrica de sobres real y registro neutro de extensiones) con los contextos
// `registro` y `catalogos` (que `clinica` importa) también reales. El acceso a datos, el outbox y la
// transacción están en memoria y el reloj es fijo. Sin PostgreSQL ni RabbitMQ.
import { DynamicModule, Global, Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { ESPECIE_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/especie.repository.port';
import { ESQUEMA_DOSIS_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/esquema-dosis.repository.port';
import { ESQUEMA_VACUNACION_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/esquema-vacunacion.repository.port';
import { RAZA_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/raza.repository.port';
import { SERVICIO_PRECIO_HISTORIAL_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/servicio-precio-historial.repository.port';
import { SERVICIO_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogos/servicio.repository.port';
import { ADENDA_REPOSITORY_PORT } from '../../src/domain/ports/out/clinica/adenda.repository.port';
import { ATENCION_INSUMO_REPOSITORY_PORT } from '../../src/domain/ports/out/clinica/atencion-insumo.repository.port';
import { CONSENTIMIENTO_REPOSITORY_PORT } from '../../src/domain/ports/out/clinica/consentimiento.repository.port';
import { HISTORIA_CLINICA_REPOSITORY_PORT } from '../../src/domain/ports/out/clinica/historia-clinica.repository.port';
import { RECETA_ITEM_REPOSITORY_PORT } from '../../src/domain/ports/out/clinica/receta-item.repository.port';
import { RECETA_REPOSITORY_PORT } from '../../src/domain/ports/out/clinica/receta.repository.port';
import { VACUNA_APLICADA_REPOSITORY_PORT } from '../../src/domain/ports/out/clinica/vacuna-aplicada.repository.port';
import { ATENCION_SERVICIO_REPOSITORY_PORT } from '../../src/domain/ports/out/clinica/atencion-servicio.repository.port';
import { ATENCION_REPOSITORY_PORT } from '../../src/domain/ports/out/clinica/atencion.repository.port';
import { EXTENSIONES_FINALIZACION_ATENCION_PORT } from '../../src/domain/ports/out/clinica/extensiones-finalizacion-atencion.port';
import { CONSECUTIVO_PORT } from '../../src/domain/ports/out/consecutivo.port';
import { FARMACIA_PORT } from '../../src/domain/ports/out/farmacia.port';
import { OUTBOX_PORT } from '../../src/domain/ports/out/outbox.port';
import { MASCOTA_TUTOR_HISTORIAL_REPOSITORY_PORT } from '../../src/domain/ports/out/registro/mascota-tutor-historial.repository.port';
import { MASCOTA_REPOSITORY_PORT } from '../../src/domain/ports/out/registro/mascota.repository.port';
import { PACIENTE_BUSQUEDA_PORT } from '../../src/domain/ports/out/registro/paciente-busqueda.port';
import { TUTOR_REPOSITORY_PORT } from '../../src/domain/ports/out/registro/tutor.repository.port';
import { RELOJ_PORT } from '../../src/domain/ports/out/reloj.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { ExtensionesFinalizacionAtencionRegistro } from '../../src/infrastructure/adapters/out/clinica/extensiones-finalizacion-atencion.registro';
import { FabricaSobres } from '../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { AuthModule } from '../../src/infrastructure/config/auth.module';
import { ClinicaModule } from '../../src/infrastructure/config/clinica.module';
import { ENTORNO, type Entorno } from '../../src/infrastructure/config/entorno';
import { NucleoModule } from '../../src/infrastructure/config/nucleo.module';
import { entornoDePrueba } from './app-e2e';
import {
  AlmacenAtenciones,
  AtencionInsumosMemoria,
  AtencionServiciosMemoria,
  AtencionesMemoria,
  RelojFijo,
} from './atenciones-memoria';
import {
  AlmacenCatalogos,
  DosisMemoria,
  EspeciesMemoria,
  EsquemasMemoria,
  RazasMemoria,
} from './catalogos-memoria';
import { TransaccionMemoria } from './dobles';
import { AdendasMemoria, AlmacenAdendas } from './adendas-memoria';
import { AlmacenConsentimientos, ConsentimientosMemoria } from './consentimientos-memoria';
import { HistoriaClinicaMemoria } from './historia-clinica-memoria';
import { AlmacenRecetas, RecetaItemsMemoria, RecetasMemoria } from './recetas-memoria';
import { AlmacenVacunas, VacunasAplicadasMemoria } from './vacunas-memoria';
import {
  AlmacenMascotas,
  ConsecutivoMemoria,
  HistorialTutorMemoria,
  MascotasMemoria,
} from './mascotas-memoria';
import { PacientesMemoria } from './pacientes-memoria';
import { AlmacenServicios, HistorialPreciosMemoria, ServiciosMemoria } from './servicios-memoria';
import { generarParRsa, type ParRsa } from './tokens';
import { AlmacenTutores, OutboxDelModulo, TutoresMemoria } from './tutores-memoria';

/** El 1 de dic de 2026 a las 22:55 en Bogotá (la hora del ejemplo del contrato). */
export const HORA_DE_INICIO = new Date('2026-12-02T03:55:00Z');

/** El registro neutro de producción con una forma de vaciarlo entre pruebas. */
export class ExtensionesDePrueba extends ExtensionesFinalizacionAtencionRegistro {
  limpiar(): void {
    (this.reglas() as unknown[]).length = 0;
    (this.efectos() as unknown[]).length = 0;
    (this.complementosDeDetalle() as unknown[]).length = 0;
  }
}

/** Todo lo que el contexto `clinica` y los que importa necesitan en memoria. */
export class DoblesDeAtencion {
  readonly tutores = new AlmacenTutores();
  readonly outbox = new OutboxDelModulo();
  readonly mascotas = new AlmacenMascotas();
  readonly consecutivo = new ConsecutivoMemoria(this.mascotas);
  readonly catalogos = new AlmacenCatalogos();
  readonly servicios = new AlmacenServicios();
  readonly atenciones = new AlmacenAtenciones();
  readonly vacunas = new AlmacenVacunas();
  readonly recetas = new AlmacenRecetas();
  readonly consentimientos = new AlmacenConsentimientos();
  /** M1-014: adendas (la historia las lee por el mismo acceso a datos). */
  readonly adendas = new AlmacenAdendas();
  readonly transaccion = new TransaccionMemoria();
  /** M1-013: la historia clínica lee los almacenes de atenciones, vacunas, recetas y consentimientos. */
  readonly historia = new HistoriaClinicaMemoria(
    this.atenciones,
    this.vacunas,
    this.recetas,
    this.consentimientos,
  );
  readonly reloj = new RelojFijo(HORA_DE_INICIO);
  readonly extensiones = new ExtensionesDePrueba();

  constructor() {
    for (const almacen of [
      this.tutores,
      this.outbox,
      this.mascotas,
      this.catalogos,
      this.servicios,
      this.atenciones,
      this.vacunas,
      this.recetas,
      this.consentimientos,
    ]) {
      this.transaccion.registrar(almacen);
    }
    // ON DELETE CASCADE: la receta (M1-011) y los consentimientos (M1-012) se van con el borrador.
    this.atenciones.alDescartarBorrador = (atencionId) => {
      this.recetas.alDescartarAtencion(atencionId);
      this.consentimientos.alDescartarAtencion(atencionId);
    };
  }

  /** Deja todo como al arrancar (menos el catálogo de especies, que se siembra solo): una prueba no ve lo de otra. */
  reiniciar(): void {
    this.tutores.tutores.clear();
    this.tutores.auditoria.clear();
    this.tutores.conflictosPendientes = 0;
    this.mascotas.mascotas.clear();
    this.mascotas.auditoria.clear();
    this.mascotas.historial = [];
    this.mascotas.contadores.clear();
    this.mascotas.conflictosPendientes = 0;
    this.mascotas.falloAlAgregarHistorial = null;
    this.consecutivo.llamadas = 0;
    this.servicios.servicios.clear();
    this.servicios.historial = [];
    this.servicios.auditoria.clear();
    this.servicios.conflictosPendientes = 0;
    this.atenciones.atenciones.clear();
    this.atenciones.serviciosDeAtencion = [];
    this.atenciones.insumosDeAtencion = [];
    this.atenciones.auditoria.clear();
    this.atenciones.conflictosPendientes = 0;
    this.atenciones.antesDeBloquear = undefined;
    this.atenciones.escrituras = 0;
    this.atenciones.falloAlCongelarPrecios = null;
    this.vacunas.vacunas = [];
    this.vacunas.falloAlAgregar = null;
    this.recetas.recetas.clear();
    this.recetas.items.clear();
    this.recetas.escrituras = 0;
    this.recetas.falloAlEmitir = null;
    this.consentimientos.consentimientos = [];
    this.consentimientos.escrituras = 0;
    this.adendas.adendas = [];
    this.adendas.escrituras = 0;
    this.historia.lecturas = {
      atenciones: 0,
      vacunas: 0,
      recetas: 0,
      consentimientos: 0,
      curva: 0,
    };
    this.historia.limites = [];
    this.outbox.filas = [];
    this.outbox.falloAlAgregar = null;
    this.extensiones.limpiar();
    this.reloj.fijar(HORA_DE_INICIO);
  }

  /** Sustituye los puertos de salida reales por los dobles en memoria. */
  aplicar(constructor: TestingModuleBuilder): TestingModuleBuilder {
    return constructor
      .overrideProvider(TUTOR_REPOSITORY_PORT)
      .useValue(new TutoresMemoria(this.tutores))
      .overrideProvider(MASCOTA_REPOSITORY_PORT)
      .useValue(new MascotasMemoria(this.mascotas))
      .overrideProvider(MASCOTA_TUTOR_HISTORIAL_REPOSITORY_PORT)
      .useValue(new HistorialTutorMemoria(this.mascotas))
      .overrideProvider(PACIENTE_BUSQUEDA_PORT)
      .useValue(new PacientesMemoria(this.mascotas, this.tutores, this.catalogos))
      .overrideProvider(ESPECIE_REPOSITORY_PORT)
      .useValue(new EspeciesMemoria(this.catalogos))
      .overrideProvider(RAZA_REPOSITORY_PORT)
      .useValue(new RazasMemoria(this.catalogos))
      .overrideProvider(ESQUEMA_VACUNACION_REPOSITORY_PORT)
      .useValue(new EsquemasMemoria(this.catalogos))
      .overrideProvider(ESQUEMA_DOSIS_REPOSITORY_PORT)
      .useValue(new DosisMemoria(this.catalogos))
      .overrideProvider(SERVICIO_REPOSITORY_PORT)
      .useValue(new ServiciosMemoria(this.servicios))
      .overrideProvider(SERVICIO_PRECIO_HISTORIAL_REPOSITORY_PORT)
      .useValue(new HistorialPreciosMemoria(this.servicios))
      .overrideProvider(ATENCION_REPOSITORY_PORT)
      .useValue(new AtencionesMemoria(this.atenciones))
      .overrideProvider(ATENCION_SERVICIO_REPOSITORY_PORT)
      .useValue(new AtencionServiciosMemoria(this.atenciones))
      .overrideProvider(ATENCION_INSUMO_REPOSITORY_PORT)
      .useValue(new AtencionInsumosMemoria(this.atenciones))
      .overrideProvider(VACUNA_APLICADA_REPOSITORY_PORT)
      .useValue(new VacunasAplicadasMemoria(this.vacunas))
      .overrideProvider(RECETA_REPOSITORY_PORT)
      .useValue(new RecetasMemoria(this.recetas))
      .overrideProvider(RECETA_ITEM_REPOSITORY_PORT)
      .useValue(new RecetaItemsMemoria(this.recetas))
      .overrideProvider(CONSENTIMIENTO_REPOSITORY_PORT)
      .useValue(new ConsentimientosMemoria(this.consentimientos))
      .overrideProvider(ADENDA_REPOSITORY_PORT)
      .useValue(new AdendasMemoria(this.adendas, this.reloj))
      .overrideProvider(HISTORIA_CLINICA_REPOSITORY_PORT)
      .useValue(this.historia)
      .overrideProvider(EXTENSIONES_FINALIZACION_ATENCION_PORT)
      .useValue(this.extensiones)
      .overrideProvider(RELOJ_PORT)
      .useValue(this.reloj);
  }
}

/** Lo global que la base trae de Persistencia y Mensajería, en memoria. */
@Global()
@Module({})
export class SoporteDeAtenciones {
  static con(dobles: DoblesDeAtencion, entorno?: Entorno): DynamicModule {
    const proveedores = [
      { provide: TRANSACCION_PORT, useValue: dobles.transaccion },
      { provide: OUTBOX_PORT, useValue: dobles.outbox },
      { provide: CONSECUTIVO_PORT, useValue: dobles.consecutivo },
      {
        provide: FabricaSobres,
        useFactory: (contexto: ContextoPeticionService) => new FabricaSobres(contexto),
        inject: [ContextoPeticionService],
      },
      ...(entorno ? [{ provide: ENTORNO, useValue: entorno }] : []),
    ];
    return {
      module: SoporteDeAtenciones,
      imports: [NucleoModule],
      providers: proveedores,
      exports: proveedores.map((p) => p.provide),
    };
  }
}

export interface AppAtencion {
  app: NestExpressApplication;
  url: string;
  /** Par con el que se firman los tokens de la prueba (`firmarToken(par, claims)`). */
  par: ParRsa;
  dobles: DoblesDeAtencion;
}

export async function crearAppAtencion(): Promise<AppAtencion> {
  const par = generarParRsa();
  const dobles = new DoblesDeAtencion();
  const entorno = entornoDePrueba({
    plataformaPublicKeyPem: par.publicaPem,
    plataformaJwksUrl: undefined,
  });
  const modulo = await dobles
    .aplicar(
      Test.createTestingModule({
        imports: [
          SoporteDeAtenciones.con(dobles, entorno),
          NucleoModule,
          AuthModule,
          ClinicaModule,
        ],
      }),
    )
    // Farmacia no interviene en la atención base (los insumos los agrega M1-010).
    .overrideProvider(FARMACIA_PORT)
    .useValue({})
    .compile();

  const app = modulo.createNestApplication<NestExpressApplication>();
  if (process.env.TEST_LOGS !== '1') app.useLogger(false);
  configurarAplicacion(app, entorno.corsOrigenes);
  configurarSwagger(app, 'M1 · Pacientes (prueba)', '0.1.0');
  await app.init();
  await app.listen(0, '127.0.0.1');
  const direccion = app.getHttpServer().address() as { port: number };
  return { app, url: `http://127.0.0.1:${direccion.port}`, par, dobles };
}
