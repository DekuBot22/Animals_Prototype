// Feature M4-001
// Feature M4-002
// App de M4 para las pruebas e2e del catálogo: núcleo + autenticación (RS256 con un par generado en
// la prueba) + el módulo REAL de catálogo (controller, caso de uso) con el acceso a datos en
// memoria. Sin PostgreSQL ni RabbitMQ.
import { DynamicModule, Global, Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PROVEEDOR_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/proveedor.repository.port';
import { MOVIMIENTOS_PRODUCTO_PORT } from '../../src/domain/ports/out/catalogo/movimientos-producto.port';
import { PRODUCTO_PRECIO_HISTORIAL_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/producto-precio-historial.repository.port';
import { PRODUCTO_SEDE_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/producto-sede.repository.port';
import { PRODUCTO_REPOSITORY_PORT } from '../../src/domain/ports/out/catalogo/producto.repository.port';
import { RELOJ_PORT } from '../../src/domain/ports/out/reloj.port';
import { TRANSACCION_PORT } from '../../src/domain/ports/out/transaccion.port';
import {
  configurarAplicacion,
  configurarSwagger,
} from '../../src/infrastructure/config/aplicacion';
import { AuthModule } from '../../src/infrastructure/config/auth.module';
import { CatalogoModule } from '../../src/infrastructure/config/catalogo.module';
import { ENTORNO, type Entorno } from '../../src/infrastructure/config/entorno';
import { NucleoModule } from '../../src/infrastructure/config/nucleo.module';
import { entornoDePrueba } from './app-e2e';
import { TransaccionMemoria } from './dobles';
import { AlmacenProveedores, ProveedoresMemoria } from './proveedores-memoria';
import {
  AlmacenProductos,
  HistorialPreciosMemoria,
  MovimientosMemoria,
  ProductoSedeMemoria,
  ProductosMemoria,
} from './productos-memoria';
import { generarParRsa, type ParRsa } from './tokens';

/** Reloj fijo: 2026-12-04 15:30 UTC = 10:30 en Bogotá (lección: nada depende de la hora real). */
export const AHORA_FIJO = new Date('2026-12-04T15:30:00.000Z');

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

export interface AppCatalogo {
  app: NestExpressApplication;
  url: string;
  /** Par con el que se firman los tokens de la prueba (`firmarToken(par, claims)`). */
  par: ParRsa;
  /** M4-001: proveedores. */
  proveedores: AlmacenProveedores;
  /** M4-002: productos, mínimos por sede e historial de precios. */
  productos: AlmacenProductos;
}

export async function crearAppCatalogo(): Promise<AppCatalogo> {
  const par = generarParRsa();
  const proveedores = new AlmacenProveedores();
  const productos = new AlmacenProductos();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(proveedores);
  transaccion.registrar(productos);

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
    .useValue(new MovimientosMemoria(productos))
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
  return { app, url: `http://127.0.0.1:${direccion.port}`, par, proveedores, productos };
}
