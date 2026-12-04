// Feature M4-001
// Feature M4-002
// Feature M4-003
// Contexto `catalogo`: conecta cada puerto con su adaptador (regla 4) y cada caso de uso con sus
// puertos. M4-002 (productos) agrega aquí su cableado.
import { Module } from '@nestjs/common';
import { GestionarProveedoresService } from '../../application/services/catalogo/gestionar-proveedores.service';
import { GestionarProductosService } from '../../application/services/catalogo/gestionar-productos.service';
import { GESTIONAR_PRODUCTOS_USE_CASE } from '../../domain/ports/in/catalogo/gestionar-productos.use-case';
import { MOVIMIENTOS_PRODUCTO_PORT } from '../../domain/ports/out/catalogo/movimientos-producto.port';
import { PRODUCTO_PRECIO_HISTORIAL_REPOSITORY_PORT } from '../../domain/ports/out/catalogo/producto-precio-historial.repository.port';
import { PRODUCTO_SEDE_REPOSITORY_PORT } from '../../domain/ports/out/catalogo/producto-sede.repository.port';
import { PRODUCTO_REPOSITORY_PORT } from '../../domain/ports/out/catalogo/producto.repository.port';
import { TRANSACCION_PORT, type TransaccionPort } from '../../domain/ports/out/transaccion.port';
import { GestionarProductosController } from '../adapters/in/http/catalogo/gestionar-productos.controller';
import { PrismaProductoPrecioHistorialRepository } from '../adapters/out/persistence/catalogo/prisma-producto-precio-historial.repository';
import { PrismaProductoSedeRepository } from '../adapters/out/persistence/catalogo/prisma-producto-sede.repository';
import { PrismaProductoRepository } from '../adapters/out/persistence/catalogo/prisma-producto.repository';
import { GESTIONAR_PROVEEDORES_USE_CASE } from '../../domain/ports/in/catalogo/gestionar-proveedores.use-case';
import { PROVEEDOR_REPOSITORY_PORT } from '../../domain/ports/out/catalogo/proveedor.repository.port';
import { GENERADOR_ID_PORT } from '../../domain/ports/out/generador-id.port';
import { RELOJ_PORT } from '../../domain/ports/out/reloj.port';
import { GestionarProveedoresController } from '../adapters/in/http/catalogo/gestionar-proveedores.controller';
import { PrismaProveedorRepository } from '../adapters/out/persistence/catalogo/prisma-proveedor.repository';
import { PrismaMovimientosProductoAdapter } from '../adapters/out/persistence/inventario/prisma-movimientos-producto.adapter';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { GeneradorIdCrypto } from '../adapters/out/sistema/generador-id-crypto';
import { RelojSistema } from '../adapters/out/sistema/reloj-sistema';

@Module({
  controllers: [GestionarProveedoresController, GestionarProductosController],
  providers: [
    // Puertos de salida
    { provide: GENERADOR_ID_PORT, useFactory: () => new GeneradorIdCrypto() },
    { provide: RELOJ_PORT, useFactory: () => new RelojSistema() },
    {
      provide: PROVEEDOR_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaProveedorRepository(prisma),
      inject: [PrismaService],
    },
    // M4-002: productos
    {
      provide: PRODUCTO_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaProductoRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: PRODUCTO_SEDE_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaProductoSedeRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: PRODUCTO_PRECIO_HISTORIAL_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaProductoPrecioHistorialRepository(prisma),
      inject: [PrismaService],
    },
    // M4-003: consulta real a la tabla de movimientos (reemplaza al adaptador provisional).
    {
      provide: MOVIMIENTOS_PRODUCTO_PORT,
      useFactory: (prisma: PrismaService) => new PrismaMovimientosProductoAdapter(prisma),
      inject: [PrismaService],
    },
    // Casos de uso (puertos de entrada)
    {
      provide: GESTIONAR_PROVEEDORES_USE_CASE,
      useFactory: (
        proveedores: PrismaProveedorRepository,
        ids: GeneradorIdCrypto,
        reloj: RelojSistema,
      ) => new GestionarProveedoresService(proveedores, ids, reloj),
      inject: [PROVEEDOR_REPOSITORY_PORT, GENERADOR_ID_PORT, RELOJ_PORT],
    },
    {
      provide: GESTIONAR_PRODUCTOS_USE_CASE,
      useFactory: (
        productos: PrismaProductoRepository,
        sedes: PrismaProductoSedeRepository,
        historial: PrismaProductoPrecioHistorialRepository,
        movimientos: PrismaMovimientosProductoAdapter,
        proveedores: PrismaProveedorRepository,
        ids: GeneradorIdCrypto,
        reloj: RelojSistema,
        transaccion: TransaccionPort,
      ) =>
        new GestionarProductosService(
          productos,
          sedes,
          historial,
          movimientos,
          proveedores,
          ids,
          reloj,
          transaccion,
        ),
      inject: [
        PRODUCTO_REPOSITORY_PORT,
        PRODUCTO_SEDE_REPOSITORY_PORT,
        PRODUCTO_PRECIO_HISTORIAL_REPOSITORY_PORT,
        MOVIMIENTOS_PRODUCTO_PORT,
        PROVEEDOR_REPOSITORY_PORT,
        GENERADOR_ID_PORT,
        RELOJ_PORT,
        TRANSACCION_PORT,
      ],
    },
  ],
  exports: [PROVEEDOR_REPOSITORY_PORT, PRODUCTO_REPOSITORY_PORT, GENERADOR_ID_PORT, RELOJ_PORT],
})
export class CatalogoModule {}
