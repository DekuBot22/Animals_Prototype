// Feature M4-008
// Feature M4-009 (aditivo: inventario, dispensaciones, outbox y eventos en memoria)
// Feature M4-010 (override de los puertos de salidas por venta y de su movimiento, que `InventarioModule` ahora declara)
// Feature M4-011
// App de M4 para las pruebas e2e de `dispensacion`: núcleo + autenticación + el módulo REAL de catálogo
// (para crear productos por HTTP) + `DispensacionModule` y `DispensacionEventosModule` REALES (caso de
// uso y consumidor de `RECETA_EMITIDA`) con el acceso a datos en memoria. Sin PostgreSQL ni RabbitMQ: la
// mensajería se entrega con `CanalFalso`/`mensajeFalso` (`amqp-falso`). Reloj fijo (`AHORA_FIJO`).
import { DynamicModule, Global, Module, type Provider } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ProcesarEventoService } from '../../src/application/services/procesar-evento.service';
import { MOVIMIENTOS_PRODUCTO_PORT } from '../../src/domain/ports/out/catalogo/movimientos-producto.port';
import { PRODUCTO_PRECIO_HISTORIAL_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/producto-precio-historial.repository.port';
import { PRODUCTO_SEDE_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/producto-sede.repository.port';
import { PRODUCTO_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/producto.repository.port';
import { PROVEEDOR_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/proveedor.repository.port';
import { DISPENSACION_EVENTOS_PORT } from '../../src/domain/ports/out/dispensacion/dispensacion-eventos.port';
import { DISPENSACION_ITEM_REPOSITORY_PORT } from '../../src/domain/ports/out/dispensacion/dispensacion-item.repository.port';
import { DISPENSACION_REPOSITORY_PORT } from '../../src/domain/ports/out/dispensacion/dispensacion.repository.port';
import { RECETA_PARA_DISPENSAR_REPOSITORY_PORT } from '../../src/domain/ports/out/dispensacion/receta-para-dispensar.repository.port';
import { AJUSTE_INVENTARIO_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/ajuste-inventario.repository.port';
import { ALERTAS_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/alertas.repository.port';
import { CONFIGURACION_ALERTAS_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/configuracion-alertas.repository.port';
import { ENTRADA_ITEM_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/entrada-item.repository.port';
import { ENTRADA_MERCANCIA_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/entrada-mercancia.repository.port';
import { EXISTENCIAS_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/existencias.repository.port';
import { KARDEX_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/kardex.repository.port';
import { LOTE_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/lote.repository.port';
import { LOTES_DE_SEDE_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/lotes-de-sede.repository.port';
import { MOVIMIENTO_INVENTARIO_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/movimiento-inventario.repository.port';
import {
  MOVIMIENTO_VENTA_REPOSITORY_PORT,
  SALIDA_VENTA_REPOSITORY_PORT,
} from '../../src/domain/ports/out/inventario/salida-venta.repository.port';
import { SALIDA_ATENCION_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/salida-atencion.repository.port';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { DispensacionEventosOutbox } from '../../src/infrastructure/adapters/out/messaging/dispensacion-eventos.outbox';
import { FabricaSobres } from '../../src/infrastructure/adapters/out/messaging/fabrica-sobres';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { RECETA_ITEM_POR_DISPENSAR_REPOSITORY_PORT } from '../../src/domain/ports/out/dispensacion/receta-item-por-dispensar.repository.port';
import { RECETA_POR_DISPENSAR_REPOSITORY_PORT } from '../../src/domain/ports/out/dispensacion/receta-por-dispensar.repository.port';
import { EVENTO_PROCESADO_PORT } from '../../src/domain/ports/out/evento-procesado.port';
import { PROCESAR_EVENTO_USE_CASE } from '../../src/domain/ports/in/procesar-evento.use-case';
import { RELOJ_PORT } from '../../src/domain/ports/out/reloj.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import { RecetaEmitidaConsumer } from '../../src/infrastructure/adapters/in/messaging/dispensacion/receta-emitida.consumer';
import { ConexionRabbit } from '../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { AuthModule } from '../../src/infrastructure/config/auth.module';
import { CatalogoModule } from '../../src/infrastructure/config/catalogo.module';
import { DispensacionEventosModule } from '../../src/infrastructure/config/dispensacion-eventos.module';
import { ENTORNO, type Entorno } from '../../src/infrastructure/config/entorno';
import { NucleoModule } from '../../src/infrastructure/config/nucleo.module';
import { AHORA_FIJO } from './app-catalogo';
import { AlertasMemoria, ConfiguracionAlertasMemoria } from './alertas-memoria';
import { entornoDePrueba } from './app-e2e';
import {
  ExistenciasMemoria,
  KardexMemoria,
  LotesDeSedeMemoria,
} from './consultas-inventario-memoria';
import { EventosProcesadosMemoria, TransaccionMemoria } from './dobles';
import {
  AlmacenDispensaciones,
  DispensacionItemsMemoria,
  DispensacionesMemoria,
  OutboxDeFarmacia,
  RecetasParaDispensarMemoria,
} from './dispensaciones-memoria';
import {
  AjustesInventarioMemoria,
  AlmacenInventario,
  EntradaItemsMemoria,
  EntradasMercanciaMemoria,
  LotesMemoria,
  MovimientosInventarioMemoria,
  MovimientosProductoDelKardexMemoria,
} from './inventario-memoria';
import { SalidaAtencionMemoria } from './salida-atencion-memoria';
import { SalidaVentaMemoria } from './salida-venta-memoria';
import {
  AlmacenProductos,
  HistorialPreciosMemoria,
  ProductoSedeMemoria,
  ProductosMemoria,
} from './productos-memoria';
import { AlmacenProveedores, ProveedoresMemoria } from './proveedores-memoria';
import {
  AlmacenRecetas,
  RecetaItemsPorDispensarMemoria,
  RecetasPorDispensarMemoria,
} from './recetas-memoria';
import { generarParRsa, type ParRsa } from './tokens';

export { AHORA_FIJO };

const conexionDesactivada = { estaDesactivada: () => true, alConectar: () => undefined };

@Global()
@Module({})
class SoporteDePruebaModule {
  static con(
    entorno: Entorno,
    transaccion: TransaccionMemoria,
    extras: Provider[],
    tokensExtras: unknown[],
  ): DynamicModule {
    return {
      module: SoporteDePruebaModule,
      providers: [
        { provide: ENTORNO, useValue: entorno },
        { provide: TRANSACCION_PORT, useValue: transaccion },
        ...extras,
      ],
      exports: [ENTORNO, TRANSACCION_PORT, ...(tokensExtras as never[])],
    };
  }
}

export interface AppDispensacion {
  app: NestExpressApplication;
  url: string;
  par: ParRsa;
  productos: AlmacenProductos;
  recetas: AlmacenRecetas;
  consumidor: RecetaEmitidaConsumer;
  eventosProcesados: EventosProcesadosMemoria;
  transaccion: TransaccionMemoria;
  /** M4-009: lotes y kardex, las dispensaciones y el outbox (todo con rollback real). */
  inventario: AlmacenInventario;
  dispensaciones: AlmacenDispensaciones;
  outbox: OutboxDeFarmacia;
}

export async function crearAppDispensacion(): Promise<AppDispensacion> {
  const par = generarParRsa();
  const proveedores = new AlmacenProveedores();
  const productos = new AlmacenProductos();
  const recetas = new AlmacenRecetas();
  const inventario = new AlmacenInventario();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(proveedores);
  transaccion.registrar(productos);
  transaccion.registrar(recetas);
  const dispensaciones = new AlmacenDispensaciones();
  const outbox = new OutboxDeFarmacia();
  transaccion.registrar(inventario);
  transaccion.registrar(dispensaciones);
  transaccion.registrar(outbox);
  // El sobre real (`FabricaSobres` + `DispensacionEventosOutbox`) se arma con el contexto de la petición,
  // que solo existe cuando la app ya está creada: se resuelve en el momento de publicar.
  let contexto: ContextoPeticionService | null = null;
  const eventos = {
    productosDispensados: (
      ...args: Parameters<DispensacionEventosOutbox['productosDispensados']>
    ) =>
      new DispensacionEventosOutbox(
        new FabricaSobres(contexto!, MODULO),
        outbox,
      ).productosDispensados(...args),
  };
  const eventosProcesados = new EventosProcesadosMemoria();
  transaccion.registrar(eventosProcesados);

  const entorno = entornoDePrueba({
    plataformaPublicKeyPem: par.publicaPem,
    plataformaJwksUrl: undefined,
  });
  const modulo = await Test.createTestingModule({
    imports: [
      SoporteDePruebaModule.con(
        entorno,
        transaccion,
        [
          { provide: ConexionRabbit, useValue: conexionDesactivada },
          { provide: EVENTO_PROCESADO_PORT, useValue: eventosProcesados },
          {
            provide: PROCESAR_EVENTO_USE_CASE,
            useValue: new ProcesarEventoService(transaccion, eventosProcesados),
          },
        ],
        [ConexionRabbit, EVENTO_PROCESADO_PORT, PROCESAR_EVENTO_USE_CASE],
      ),
      NucleoModule,
      AuthModule,
      CatalogoModule,
      DispensacionEventosModule,
    ],
  })
    .overrideProvider(PROVEEDOR_REPOSITORY_PORT)
    .useValue(new ProveedoresMemoria(proveedores))
    .overrideProvider(PRODUCTO_REPOSITORY_PORT)
    .useValue(new ProductosMemoria(productos))
    .overrideProvider(PRODUCTO_SEDE_REPOSITORY_PORT)
    .useValue(new ProductoSedeMemoria(productos))
    .overrideProvider(PRODUCTO_PRECIO_HISTORIAL_REPOSITORY_PORT)
    .useValue(new HistorialPreciosMemoria(productos))
    .overrideProvider(MOVIMIENTOS_PRODUCTO_PORT)
    .useValue(new MovimientosProductoDelKardexMemoria(inventario))
    .overrideProvider(RECETA_POR_DISPENSAR_REPOSITORY_PORT)
    .useValue(new RecetasPorDispensarMemoria(recetas))
    .overrideProvider(RECETA_ITEM_POR_DISPENSAR_REPOSITORY_PORT)
    .useValue(new RecetaItemsPorDispensarMemoria(recetas))
    // Feature M4-009: `DispensacionModule` trae `InventarioModule` y sus puertos de Prisma.
    .overrideProvider(LOTE_REPOSITORY_PORT)
    .useValue(new LotesMemoria(inventario))
    .overrideProvider(MOVIMIENTO_INVENTARIO_REPOSITORY_PORT)
    .useValue(new MovimientosInventarioMemoria(inventario))
    .overrideProvider(ENTRADA_MERCANCIA_REPOSITORY_PORT)
    .useValue(new EntradasMercanciaMemoria(inventario))
    .overrideProvider(ENTRADA_ITEM_REPOSITORY_PORT)
    .useValue(new EntradaItemsMemoria(inventario))
    .overrideProvider(AJUSTE_INVENTARIO_REPOSITORY_PORT)
    .useValue(new AjustesInventarioMemoria(inventario))
    .overrideProvider(EXISTENCIAS_REPOSITORY_PORT)
    .useValue(new ExistenciasMemoria(productos, inventario))
    .overrideProvider(LOTES_DE_SEDE_REPOSITORY_PORT)
    .useValue(new LotesDeSedeMemoria(inventario))
    .overrideProvider(SALIDA_ATENCION_REPOSITORY_PORT)
    .useValue(new SalidaAtencionMemoria(inventario))
    .overrideProvider(MOVIMIENTO_VENTA_REPOSITORY_PORT)
    .useValue(new MovimientosInventarioMemoria(inventario))
    .overrideProvider(SALIDA_VENTA_REPOSITORY_PORT)
    .useValue(new SalidaVentaMemoria(inventario))
    .overrideProvider(KARDEX_REPOSITORY_PORT)
    .useValue(new KardexMemoria(inventario))
    .overrideProvider(ALERTAS_REPOSITORY_PORT)
    .useValue(new AlertasMemoria(productos, inventario))
    .overrideProvider(CONFIGURACION_ALERTAS_REPOSITORY_PORT)
    .useValue(new ConfiguracionAlertasMemoria())
    .overrideProvider(RECETA_PARA_DISPENSAR_REPOSITORY_PORT)
    .useValue(new RecetasParaDispensarMemoria(recetas, dispensaciones))
    .overrideProvider(DISPENSACION_REPOSITORY_PORT)
    .useValue(new DispensacionesMemoria(dispensaciones))
    .overrideProvider(DISPENSACION_ITEM_REPOSITORY_PORT)
    .useValue(new DispensacionItemsMemoria(dispensaciones))
    .overrideProvider(DISPENSACION_EVENTOS_PORT)
    .useValue(eventos)
    .overrideProvider(RELOJ_PORT)
    .useValue({ ahora: () => AHORA_FIJO })
    .compile();

  const app = modulo.createNestApplication<NestExpressApplication>();
  if (process.env.TEST_LOGS !== '1') app.useLogger(false);
  configurarAplicacion(app, entorno.corsOrigenes);
  configurarSwagger(app, 'M4 · Farmacia (prueba)', '0.1.0');
  await app.init();
  contexto = app.get(ContextoPeticionService, { strict: false });
  await app.listen(0, '127.0.0.1');
  const direccion = app.getHttpServer().address() as { port: number };
  return {
    app,
    url: `http://127.0.0.1:${direccion.port}`,
    par,
    productos,
    recetas,
    consumidor: app.get(RecetaEmitidaConsumer),
    eventosProcesados,
    transaccion,
    inventario,
    dispensaciones,
    outbox,
  };
}
