// Feature M4-008
// Feature M4-009
// Contexto `dispensacion`: conecta cada puerto con su adaptador (regla 4) y el caso de uso con sus
// puertos. Reutiliza de `catalogo` el puerto de productos, el reloj y el generador de identificadores.
// M4-009 (dispensar receta) agrega aquí sus puertos, su caso de uso y su controller; reutiliza los puertos de
// `inventario` (descuento, candados de lote, lote técnico, lotes de la sede) y el outbox de la base.
import { Module } from '@nestjs/common';
import { DispensarRecetaService } from '../../application/services/dispensacion/dispensar-receta.service';
import { DISPENSAR_RECETA_USE_CASE } from '../../domain/ports/in/dispensacion/dispensar-receta.use-case';
import {
  DISPENSACION_EVENTOS_PORT,
  type DispensacionEventosPort,
} from '../../domain/ports/out/dispensacion/dispensacion-eventos.port';
import {
  DISPENSACION_ITEM_REPOSITORY_PORT,
  type DispensacionItemRepositoryPort,
} from '../../domain/ports/out/dispensacion/dispensacion-item.repository.port';
import {
  DISPENSACION_REPOSITORY_PORT,
  type DispensacionRepositoryPort,
} from '../../domain/ports/out/dispensacion/dispensacion.repository.port';
import {
  RECETA_PARA_DISPENSAR_REPOSITORY_PORT,
  type RecetaParaDispensarRepositoryPort,
} from '../../domain/ports/out/dispensacion/receta-para-dispensar.repository.port';
import {
  AJUSTE_INVENTARIO_REPOSITORY_PORT,
  type AjusteInventarioRepositoryPort,
} from '../../domain/ports/out/inventario/ajuste-inventario.repository.port';
import {
  LOTE_REPOSITORY_PORT,
  type LoteRepositoryPort,
} from '../../domain/ports/out/inventario/lote.repository.port';
import {
  LOTES_DE_SEDE_REPOSITORY_PORT,
  type LotesDeSedeRepositoryPort,
} from '../../domain/ports/out/inventario/lotes-de-sede.repository.port';
import {
  MOVIMIENTO_INVENTARIO_REPOSITORY_PORT,
  type MovimientoInventarioRepositoryPort,
} from '../../domain/ports/out/inventario/movimiento-inventario.repository.port';
import {
  SALIDA_ATENCION_REPOSITORY_PORT,
  type SalidaAtencionRepositoryPort,
} from '../../domain/ports/out/inventario/salida-atencion.repository.port';
import { TRANSACCION_PORT, type TransaccionPort } from '../../domain/ports/out/transaccion.port';
import { DispensarRecetaController } from '../adapters/in/http/dispensacion/dispensar-receta.controller';
import { DispensacionEventosOutbox } from '../adapters/out/messaging/dispensacion-eventos.outbox';
import { PrismaDispensacionItemRepository } from '../adapters/out/persistence/dispensacion/prisma-dispensacion-item.repository';
import { PrismaDispensacionRepository } from '../adapters/out/persistence/dispensacion/prisma-dispensacion.repository';
import { PrismaRecetaParaDispensarRepository } from '../adapters/out/persistence/dispensacion/prisma-receta-para-dispensar.repository';
import { RegistrarRecetaPorDispensarService } from '../../application/services/dispensacion/registrar-receta-por-dispensar.service';
import { REGISTRAR_RECETA_POR_DISPENSAR_USE_CASE } from '../../domain/ports/in/dispensacion/registrar-receta-por-dispensar.use-case';
import {
  PRODUCTO_REPOSITORY_PORT,
  type ProductoRepositoryPort,
} from '../../domain/ports/out/catalogo/producto.repository.port';
import {
  RECETA_ITEM_POR_DISPENSAR_REPOSITORY_PORT,
  type RecetaItemPorDispensarRepositoryPort,
} from '../../domain/ports/out/dispensacion/receta-item-por-dispensar.repository.port';
import {
  RECETA_POR_DISPENSAR_REPOSITORY_PORT,
  type RecetaPorDispensarRepositoryPort,
} from '../../domain/ports/out/dispensacion/receta-por-dispensar.repository.port';
import { GENERADOR_ID_PORT, type GeneradorIdPort } from '../../domain/ports/out/generador-id.port';
import { RELOJ_PORT, type RelojPort } from '../../domain/ports/out/reloj.port';
import { PrismaRecetaItemPorDispensarRepository } from '../adapters/out/persistence/dispensacion/prisma-receta-item-por-dispensar.repository';
import { PrismaRecetaPorDispensarRepository } from '../adapters/out/persistence/dispensacion/prisma-receta-por-dispensar.repository';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { CatalogoModule } from './catalogo.module';
import { InventarioModule } from './inventario.module';

@Module({
  imports: [CatalogoModule, InventarioModule],
  controllers: [DispensarRecetaController],
  providers: [
    // Feature M4-009
    {
      provide: RECETA_PARA_DISPENSAR_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaRecetaParaDispensarRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: DISPENSACION_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaDispensacionRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: DISPENSACION_ITEM_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaDispensacionItemRepository(prisma),
      inject: [PrismaService],
    },
    // `PRODUCTOS_DISPENSADOS` por el outbox de la base (FabricaSobres y OUTBOX_PORT son globales).
    { provide: DISPENSACION_EVENTOS_PORT, useClass: DispensacionEventosOutbox },
    {
      provide: DISPENSAR_RECETA_USE_CASE,
      useFactory: (
        recetas: RecetaParaDispensarRepositoryPort,
        productos: ProductoRepositoryPort,
        dispensaciones: DispensacionRepositoryPort,
        lineas: DispensacionItemRepositoryPort,
        lotes: AjusteInventarioRepositoryPort,
        movimientos: MovimientoInventarioRepositoryPort,
        lotesDeEntrada: LoteRepositoryPort,
        salidas: SalidaAtencionRepositoryPort,
        lotesDeSede: LotesDeSedeRepositoryPort,
        eventos: DispensacionEventosPort,
        ids: GeneradorIdPort,
        reloj: RelojPort,
        transaccion: TransaccionPort,
      ) =>
        new DispensarRecetaService(
          recetas,
          productos,
          dispensaciones,
          lineas,
          lotes,
          movimientos,
          lotesDeEntrada,
          salidas,
          lotesDeSede,
          eventos,
          ids,
          reloj,
          transaccion,
        ),
      inject: [
        RECETA_PARA_DISPENSAR_REPOSITORY_PORT,
        PRODUCTO_REPOSITORY_PORT,
        DISPENSACION_REPOSITORY_PORT,
        DISPENSACION_ITEM_REPOSITORY_PORT,
        AJUSTE_INVENTARIO_REPOSITORY_PORT,
        MOVIMIENTO_INVENTARIO_REPOSITORY_PORT,
        LOTE_REPOSITORY_PORT,
        SALIDA_ATENCION_REPOSITORY_PORT,
        LOTES_DE_SEDE_REPOSITORY_PORT,
        DISPENSACION_EVENTOS_PORT,
        GENERADOR_ID_PORT,
        RELOJ_PORT,
        TRANSACCION_PORT,
      ],
    },
    // Feature M4-008
    {
      provide: RECETA_POR_DISPENSAR_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaRecetaPorDispensarRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: RECETA_ITEM_POR_DISPENSAR_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaRecetaItemPorDispensarRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: REGISTRAR_RECETA_POR_DISPENSAR_USE_CASE,
      useFactory: (
        productos: ProductoRepositoryPort,
        recetas: RecetaPorDispensarRepositoryPort,
        items: RecetaItemPorDispensarRepositoryPort,
        reloj: RelojPort,
        ids: GeneradorIdPort,
      ) => new RegistrarRecetaPorDispensarService(productos, recetas, items, reloj, ids),
      inject: [
        PRODUCTO_REPOSITORY_PORT,
        RECETA_POR_DISPENSAR_REPOSITORY_PORT,
        RECETA_ITEM_POR_DISPENSAR_REPOSITORY_PORT,
        RELOJ_PORT,
        GENERADOR_ID_PORT,
      ],
    },
  ],
  exports: [
    DISPENSAR_RECETA_USE_CASE,
    REGISTRAR_RECETA_POR_DISPENSAR_USE_CASE,
    RECETA_POR_DISPENSAR_REPOSITORY_PORT,
    RECETA_ITEM_POR_DISPENSAR_REPOSITORY_PORT,
  ],
})
export class DispensacionModule {}
