// Feature M4-003
// Feature M4-004
// Contexto `inventario`: conecta cada puerto con su adaptador (regla 4) y el caso de uso con sus
// puertos. Reutiliza de `catalogo` los puertos de proveedores y productos, el reloj y el generador
// de identificadores. M4-012 importará `RegistrarEntradaDeMercanciaService` por su puerto.
import { Module } from '@nestjs/common';
import { ConsultarExistenciasYKardexService } from '../../application/services/inventario/consultar-existencias-y-kardex.service';
import { RegistrarEntradaDeMercanciaService } from '../../application/services/inventario/registrar-entrada-de-mercancia.service';
import { CONSULTAR_EXISTENCIAS_Y_KARDEX_USE_CASE } from '../../domain/ports/in/inventario/consultar-existencias-y-kardex.use-case';
import { REGISTRAR_ENTRADA_DE_MERCANCIA_USE_CASE } from '../../domain/ports/in/inventario/registrar-entrada-de-mercancia.use-case';
import {
  PRODUCTO_REPOSITORY_PORT,
  type ProductoRepositoryPort,
} from '../../domain/ports/out/catalogo/producto.repository.port';
import {
  PROVEEDOR_REPOSITORY_PORT,
  type ProveedorRepositoryPort,
} from '../../domain/ports/out/catalogo/proveedor.repository.port';
import { GENERADOR_ID_PORT, type GeneradorIdPort } from '../../domain/ports/out/generador-id.port';
import {
  ENTRADA_ITEM_REPOSITORY_PORT,
  type EntradaItemRepositoryPort,
} from '../../domain/ports/out/inventario/entrada-item.repository.port';
import {
  ENTRADA_MERCANCIA_REPOSITORY_PORT,
  type EntradaMercanciaRepositoryPort,
} from '../../domain/ports/out/inventario/entrada-mercancia.repository.port';
import {
  EXISTENCIAS_REPOSITORY_PORT,
  type ExistenciasRepositoryPort,
} from '../../domain/ports/out/inventario/existencias.repository.port';
import {
  KARDEX_REPOSITORY_PORT,
  type KardexRepositoryPort,
} from '../../domain/ports/out/inventario/kardex.repository.port';
import {
  LOTE_REPOSITORY_PORT,
  type LoteRepositoryPort,
} from '../../domain/ports/out/inventario/lote.repository.port';
import {
  MOVIMIENTO_INVENTARIO_REPOSITORY_PORT,
  type MovimientoInventarioRepositoryPort,
} from '../../domain/ports/out/inventario/movimiento-inventario.repository.port';
import { RELOJ_PORT, type RelojPort } from '../../domain/ports/out/reloj.port';
import { TRANSACCION_PORT, type TransaccionPort } from '../../domain/ports/out/transaccion.port';
import { ConsultarExistenciasYKardexController } from '../adapters/in/http/inventario/consultar-existencias-y-kardex.controller';
import { RegistrarEntradaDeMercanciaController } from '../adapters/in/http/inventario/registrar-entrada-de-mercancia.controller';
import { PrismaEntradaItemRepository } from '../adapters/out/persistence/inventario/prisma-entrada-item.repository';
import { PrismaEntradaMercanciaRepository } from '../adapters/out/persistence/inventario/prisma-entrada-mercancia.repository';
import { PrismaExistenciasRepository } from '../adapters/out/persistence/inventario/prisma-existencias.repository';
import { PrismaKardexRepository } from '../adapters/out/persistence/inventario/prisma-kardex.repository';
import { PrismaLoteRepository } from '../adapters/out/persistence/inventario/prisma-lote.repository';
import { PrismaMovimientoInventarioRepository } from '../adapters/out/persistence/inventario/prisma-movimiento-inventario.repository';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { CatalogoModule } from './catalogo.module';

@Module({
  imports: [CatalogoModule],
  controllers: [RegistrarEntradaDeMercanciaController, ConsultarExistenciasYKardexController],
  providers: [
    // Feature M4-004
    {
      provide: EXISTENCIAS_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaExistenciasRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: KARDEX_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaKardexRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: CONSULTAR_EXISTENCIAS_Y_KARDEX_USE_CASE,
      useFactory: (
        productos: ProductoRepositoryPort,
        existencias: ExistenciasRepositoryPort,
        kardex: KardexRepositoryPort,
        reloj: RelojPort,
      ) => new ConsultarExistenciasYKardexService(productos, existencias, kardex, reloj),
      inject: [
        PRODUCTO_REPOSITORY_PORT,
        EXISTENCIAS_REPOSITORY_PORT,
        KARDEX_REPOSITORY_PORT,
        RELOJ_PORT,
      ],
    },
    {
      provide: LOTE_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaLoteRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: MOVIMIENTO_INVENTARIO_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaMovimientoInventarioRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: ENTRADA_MERCANCIA_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaEntradaMercanciaRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: ENTRADA_ITEM_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaEntradaItemRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: REGISTRAR_ENTRADA_DE_MERCANCIA_USE_CASE,
      useFactory: (
        proveedores: ProveedorRepositoryPort,
        productos: ProductoRepositoryPort,
        lotes: LoteRepositoryPort,
        movimientos: MovimientoInventarioRepositoryPort,
        entradas: EntradaMercanciaRepositoryPort,
        items: EntradaItemRepositoryPort,
        ids: GeneradorIdPort,
        reloj: RelojPort,
        transaccion: TransaccionPort,
      ) =>
        new RegistrarEntradaDeMercanciaService(
          proveedores,
          productos,
          lotes,
          movimientos,
          entradas,
          items,
          ids,
          reloj,
          transaccion,
        ),
      inject: [
        PROVEEDOR_REPOSITORY_PORT,
        PRODUCTO_REPOSITORY_PORT,
        LOTE_REPOSITORY_PORT,
        MOVIMIENTO_INVENTARIO_REPOSITORY_PORT,
        ENTRADA_MERCANCIA_REPOSITORY_PORT,
        ENTRADA_ITEM_REPOSITORY_PORT,
        GENERADOR_ID_PORT,
        RELOJ_PORT,
        TRANSACCION_PORT,
      ],
    },
  ],
  exports: [REGISTRAR_ENTRADA_DE_MERCANCIA_USE_CASE, CONSULTAR_EXISTENCIAS_Y_KARDEX_USE_CASE],
})
export class InventarioModule {}
