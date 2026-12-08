// Feature M4-003
// Feature M4-004
// Feature M4-005
// Feature M4-006
// Feature M4-007
// Feature M4-010
// Feature M4-011
// Feature M4-012
// App de M4 para las pruebas e2e de inventario: núcleo + autenticación (RS256 con un par generado en
// la prueba) + los módulos REALES de catálogo e inventario (controllers, casos de uso) con el acceso
// a datos en memoria. Sin PostgreSQL ni RabbitMQ. Reloj fijo (`AHORA_FIJO`, 2026-12-04 10:30 en Bogotá).
import { DynamicModule, Global, Module, type Provider } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { CORREO_PROVEEDOR } from '../../src/domain/ports/out/compras/correo-proveedor.port';
import { ORDEN_COMPRA_ITEM_REPOSITORY_PORT } from '../../src/domain/ports/out/compras/orden-compra-item.repository.port';
import { ORDEN_COMPRA_REPOSITORY_PORT } from '../../src/domain/ports/out/compras/orden-compra.repository.port';
import { CONSECUTIVO_PORT } from '../../src/domain/ports/out/consecutivo.port';
import { MOVIMIENTOS_PRODUCTO_PORT } from '../../src/domain/ports/out/catalogo/movimientos-producto.port';
import { PRODUCTO_PRECIO_HISTORIAL_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/producto-precio-historial.repository.port';
import { PRODUCTO_SEDE_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/producto-sede.repository.port';
import { PRODUCTO_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/producto.repository.port';
import { PROVEEDOR_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/proveedor.repository.port';
import { ALERTAS_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/alertas.repository.port';
import { CONFIGURACION_ALERTAS_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/configuracion-alertas.repository.port';
import { AJUSTE_INVENTARIO_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/ajuste-inventario.repository.port';
import { ENTRADA_ITEM_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/entrada-item.repository.port';
import { ENTRADA_MERCANCIA_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/entrada-mercancia.repository.port';
import { EXISTENCIAS_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/existencias.repository.port';
import { KARDEX_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/kardex.repository.port';
import { LOTES_DE_SEDE_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/lotes-de-sede.repository.port';
import { LOTE_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/lote.repository.port';
import { MOVIMIENTO_INVENTARIO_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/movimiento-inventario.repository.port';
import { SALIDA_ATENCION_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/salida-atencion.repository.port';
import {
  MOVIMIENTO_VENTA_REPOSITORY_PORT,
  SALIDA_VENTA_REPOSITORY_PORT,
} from '../../src/domain/ports/out/inventario/salida-venta.repository.port';
import { VentaMostradorRegistradaConsumer } from '../../src/infrastructure/adapters/in/messaging/inventario/venta-mostrador-registrada.consumer';
import { SalidaVentaMemoria } from './salida-venta-memoria';
import { PROCESAR_EVENTO_USE_CASE } from '../../src/domain/ports/in/procesar-evento.use-case';
import { ProcesarEventoService } from '../../src/application/services/procesar-evento.service';
import { EVENTO_PROCESADO_PORT } from '../../src/domain/ports/out/evento-procesado.port';
import { AtencionFinalizadaConsumer } from '../../src/infrastructure/adapters/in/messaging/inventario/atencion-finalizada.consumer';
import { ConexionRabbit } from '../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { InventarioEventosModule } from '../../src/infrastructure/config/inventario-eventos.module';
import { RELOJ_PORT } from '../../src/domain/ports/out/reloj.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { AuthModule } from '../../src/infrastructure/config/auth.module';
import { CatalogoModule } from '../../src/infrastructure/config/catalogo.module';
import { ComprasModule } from '../../src/infrastructure/config/compras.module';
import { ENTORNO, type Entorno } from '../../src/infrastructure/config/entorno';
import { InventarioModule } from '../../src/infrastructure/config/inventario.module';
import { NucleoModule } from '../../src/infrastructure/config/nucleo.module';
import { AHORA_FIJO } from './app-catalogo';
import { AlertasMemoria, ConfiguracionAlertasMemoria } from './alertas-memoria';
import {
  ExistenciasMemoria,
  KardexMemoria,
  LotesDeSedeMemoria,
} from './consultas-inventario-memoria';
import { entornoDePrueba } from './app-e2e';
import {
  ComprasMemoria,
  CorreoProveedorMemoria,
  TransaccionComprasMemoria,
} from './compras-memoria';
import { EventosProcesadosMemoria, TransaccionMemoria } from './dobles';
import { SalidaAtencionMemoria } from './salida-atencion-memoria';
import {
  AjustesInventarioMemoria,
  AlmacenInventario,
  EntradaItemsMemoria,
  EntradasMercanciaMemoria,
  LotesMemoria,
  MovimientosInventarioMemoria,
  MovimientosProductoDelKardexMemoria,
} from './inventario-memoria';
import {
  AlmacenProductos,
  HistorialPreciosMemoria,
  ProductoSedeMemoria,
  ProductosMemoria,
} from './productos-memoria';
import { AlmacenProveedores, ProveedoresMemoria } from './proveedores-memoria';
import { generarParRsa, type ParRsa } from './tokens';

export { AHORA_FIJO };

const conexionDesactivada = { estaDesactivada: () => true, alConectar: () => undefined };

@Global()
@Module({})
class SoporteDePruebaModule {
  static con(
    entorno: Entorno,
    transaccion: TransaccionMemoria,
    extras: Provider[] = [],
    tokensExtras: unknown[] = [],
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

export interface AppInventario {
  app: NestExpressApplication;
  url: string;
  par: ParRsa;
  proveedores: AlmacenProveedores;
  productos: AlmacenProductos;
  inventario: AlmacenInventario;
  /** Solo con `{ eventos: true }` (M4-007): el consumidor real y el inbox en memoria. */
  consumidor?: AtencionFinalizadaConsumer;
  /** Solo con `{ eventos: true }` (M4-010): el consumidor real de `VENTA_MOSTRADOR_REGISTRADA`. */
  consumidorVenta?: VentaMostradorRegistradaConsumer;
  eventosProcesados?: EventosProcesadosMemoria;
  /** M4-011: los dobles de las alertas (la configuración por clínica y el conteo de consultas). */
  alertas: AlertasMemoria;
  configuracionAlertas: ConfiguracionAlertasMemoria;
  compras?: {
    ordenes: ComprasMemoria;
    correo: CorreoProveedorMemoria;
    transaccion: TransaccionComprasMemoria;
  };
}

export interface OpcionesAppInventario {
  /**
   * Agrega el consumidor REAL de `ATENCION_FINALIZADA` (M4-007) con el inbox real
   * (`ProcesarEventoService`) sobre `EventosProcesadosMemoria` y un `ConexionRabbit` desactivado.
   * Los mensajes se entregan con `CanalFalso`/`mensajeFalso` (`amqp-falso`).
   */
  eventos?: boolean;
  compras?: boolean;
}

export async function crearAppInventario(
  opciones: OpcionesAppInventario = {},
): Promise<AppInventario> {
  const par = generarParRsa();
  const proveedores = new AlmacenProveedores();
  const productos = new AlmacenProductos();
  const inventario = new AlmacenInventario();
  const compras = opciones.compras
    ? {
        ordenes: new ComprasMemoria(),
        correo: new CorreoProveedorMemoria(),
        transaccion: new TransaccionComprasMemoria(),
      }
    : undefined;
  const transaccion = compras?.transaccion ?? new TransaccionMemoria();
  transaccion.registrar(proveedores);
  transaccion.registrar(productos);
  transaccion.registrar(inventario);
  if (compras) transaccion.registrar({ guardar: () => compras.ordenes.instantanea() });
  const alertas = new AlertasMemoria(productos, inventario);
  const configuracionAlertas = new ConfiguracionAlertasMemoria();
  const eventosProcesados = new EventosProcesadosMemoria();
  transaccion.registrar(eventosProcesados);

  const entorno = entornoDePrueba({
    plataformaPublicKeyPem: par.publicaPem,
    plataformaJwksUrl: undefined,
  });
  const builder = Test.createTestingModule({
    imports: [
      SoporteDePruebaModule.con(
        entorno,
        transaccion,
        [
          ...(opciones.eventos
            ? [
                { provide: ConexionRabbit, useValue: conexionDesactivada },
                { provide: EVENTO_PROCESADO_PORT, useValue: eventosProcesados },
                {
                  provide: PROCESAR_EVENTO_USE_CASE,
                  useValue: new ProcesarEventoService(transaccion, eventosProcesados),
                },
              ]
            : []),
          ...(compras ? [{ provide: CONSECUTIVO_PORT, useValue: compras.ordenes }] : []),
        ],
        [
          ...(opciones.eventos
            ? [ConexionRabbit, EVENTO_PROCESADO_PORT, PROCESAR_EVENTO_USE_CASE]
            : []),
          ...(compras ? [CONSECUTIVO_PORT] : []),
        ],
      ),
      NucleoModule,
      AuthModule,
      CatalogoModule,
      InventarioModule,
      ...(opciones.eventos ? [InventarioEventosModule] : []),
      ...(compras ? [ComprasModule] : []),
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
    // M4-002 consulta los movimientos que M4-003 acaba de crear en el kardex.
    .overrideProvider(MOVIMIENTOS_PRODUCTO_PORT)
    .useValue(new MovimientosProductoDelKardexMemoria(inventario))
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
    .useValue(alertas)
    .overrideProvider(CONFIGURACION_ALERTAS_REPOSITORY_PORT)
    .useValue(configuracionAlertas)
    .overrideProvider(RELOJ_PORT)
    .useValue({ ahora: () => AHORA_FIJO });
  if (compras) {
    builder
      .overrideProvider(ORDEN_COMPRA_REPOSITORY_PORT)
      .useValue(compras.ordenes)
      .overrideProvider(ORDEN_COMPRA_ITEM_REPOSITORY_PORT)
      .useValue(compras.ordenes)
      .overrideProvider(CORREO_PROVEEDOR)
      .useValue(compras.correo);
  }
  const modulo = await builder.compile();

  const app = modulo.createNestApplication<NestExpressApplication>();
  if (process.env.TEST_LOGS !== '1') app.useLogger(false);
  configurarAplicacion(app, entorno.corsOrigenes);
  configurarSwagger(app, 'M4 · Farmacia (prueba)', '0.1.0');
  await app.init();
  await app.listen(0, '127.0.0.1');
  const direccion = app.getHttpServer().address() as { port: number };
  return {
    app,
    url: `http://127.0.0.1:${direccion.port}`,
    par,
    proveedores,
    productos,
    inventario,
    alertas,
    configuracionAlertas,
    ...(compras ? { compras } : {}),
    ...(opciones.eventos
      ? {
          consumidor: app.get(AtencionFinalizadaConsumer),
          consumidorVenta: app.get(VentaMostradorRegistradaConsumer),
          eventosProcesados,
        }
      : {}),
  };
}
