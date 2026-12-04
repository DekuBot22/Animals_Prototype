// Feature M4-003
// Feature M4-004
// App de M4 para las pruebas e2e de inventario: núcleo + autenticación (RS256 con un par generado en
// la prueba) + los módulos REALES de catálogo e inventario (controllers, casos de uso) con el acceso
// a datos en memoria. Sin PostgreSQL ni RabbitMQ. Reloj fijo (`AHORA_FIJO`, 2026-12-04 10:30 en Bogotá).
import { DynamicModule, Global, Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { MOVIMIENTOS_PRODUCTO_PORT } from '../../src/domain/ports/out/catalogo/movimientos-producto.port';
import { PRODUCTO_PRECIO_HISTORIAL_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/producto-precio-historial.repository.port';
import { PRODUCTO_SEDE_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/producto-sede.repository.port';
import { PRODUCTO_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/producto.repository.port';
import { PROVEEDOR_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/proveedor.repository.port';
import { ENTRADA_ITEM_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/entrada-item.repository.port';
import { ENTRADA_MERCANCIA_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/entrada-mercancia.repository.port';
import { EXISTENCIAS_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/existencias.repository.port';
import { KARDEX_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/kardex.repository.port';
import { LOTE_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/lote.repository.port';
import { MOVIMIENTO_INVENTARIO_REPOSITORY_PORT } from '../../src/domain/ports/out/inventario/movimiento-inventario.repository.port';
import { RELOJ_PORT } from '../../src/domain/ports/out/reloj.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { AuthModule } from '../../src/infrastructure/config/auth.module';
import { CatalogoModule } from '../../src/infrastructure/config/catalogo.module';
import { ENTORNO, type Entorno } from '../../src/infrastructure/config/entorno';
import { InventarioModule } from '../../src/infrastructure/config/inventario.module';
import { NucleoModule } from '../../src/infrastructure/config/nucleo.module';
import { AHORA_FIJO } from './app-catalogo';
import { ExistenciasMemoria, KardexMemoria } from './consultas-inventario-memoria';
import { entornoDePrueba } from './app-e2e';
import { TransaccionMemoria } from './dobles';
import {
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

export interface AppInventario {
  app: NestExpressApplication;
  url: string;
  par: ParRsa;
  proveedores: AlmacenProveedores;
  productos: AlmacenProductos;
  inventario: AlmacenInventario;
}

export async function crearAppInventario(): Promise<AppInventario> {
  const par = generarParRsa();
  const proveedores = new AlmacenProveedores();
  const productos = new AlmacenProductos();
  const inventario = new AlmacenInventario();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(proveedores);
  transaccion.registrar(productos);
  transaccion.registrar(inventario);

  const entorno = entornoDePrueba({
    plataformaPublicKeyPem: par.publicaPem,
    plataformaJwksUrl: undefined,
  });
  const modulo = await Test.createTestingModule({
    imports: [
      SoporteDePruebaModule.con(entorno, transaccion),
      NucleoModule,
      AuthModule,
      CatalogoModule,
      InventarioModule,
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
    .overrideProvider(EXISTENCIAS_REPOSITORY_PORT)
    .useValue(new ExistenciasMemoria(productos, inventario))
    .overrideProvider(KARDEX_REPOSITORY_PORT)
    .useValue(new KardexMemoria(inventario))
    .overrideProvider(RELOJ_PORT)
    .useValue({ ahora: () => AHORA_FIJO })
    .compile();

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
  };
}
