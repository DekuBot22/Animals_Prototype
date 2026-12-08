// Feature M4-003
// Feature M4-004
// Feature M4-005
// Feature M4-006
// Feature M4-007
// Feature M4-010
// Feature M4-009 (exporta los puertos que reutiliza `dispensacion`)
// Feature M4-011
// Feature M4-012
// Contexto `inventario`: conecta cada puerto con su adaptador (regla 4) y el caso de uso con sus
// puertos. Reutiliza de `catalogo` los puertos de proveedores y productos, el reloj y el generador
// de identificadores. M4-012 importará `RegistrarEntradaDeMercanciaService` por su puerto.
import { Module } from '@nestjs/common';
import { RegistrarAjusteDeInventarioService } from '../../application/services/inventario/registrar-ajuste-de-inventario.service';
import { ConsultarProductosYExistenciasService } from '../../application/services/inventario/consultar-productos-y-existencias.service';
import { ConsultarExistenciasYKardexService } from '../../application/services/inventario/consultar-existencias-y-kardex.service';
import { ConsultarAlertasDeStockYVencimientoService } from '../../application/services/inventario/consultar-alertas-de-stock-y-vencimiento.service';
import { RegistrarEntradaDeMercanciaService } from '../../application/services/inventario/registrar-entrada-de-mercancia.service';
import { DescontarInsumosAplicadosService } from '../../application/services/inventario/descontar-insumos-aplicados.service';
import { DescontarProductosVendidosService } from '../../application/services/inventario/descontar-productos-vendidos.service';
import { CONSULTAR_ALERTAS_DE_STOCK_Y_VENCIMIENTO_USE_CASE } from '../../domain/ports/in/inventario/consultar-alertas-de-stock-y-vencimiento.use-case';
import { DESCONTAR_PRODUCTOS_VENDIDOS_USE_CASE } from '../../domain/ports/in/inventario/descontar-productos-vendidos.use-case';
import { DESCONTAR_INSUMOS_APLICADOS_USE_CASE } from '../../domain/ports/in/inventario/descontar-insumos-aplicados.use-case';
import { CONSULTAR_EXISTENCIAS_Y_KARDEX_USE_CASE } from '../../domain/ports/in/inventario/consultar-existencias-y-kardex.use-case';
import { CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_USE_CASE } from '../../domain/ports/in/inventario/consultar-productos-y-existencias.use-case';
import { REGISTRAR_AJUSTE_DE_INVENTARIO_USE_CASE } from '../../domain/ports/in/inventario/registrar-ajuste-de-inventario.use-case';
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
  AJUSTE_INVENTARIO_REPOSITORY_PORT,
  type AjusteInventarioRepositoryPort,
} from '../../domain/ports/out/inventario/ajuste-inventario.repository.port';
import {
  ALERTAS_REPOSITORY_PORT,
  type AlertasRepositoryPort,
} from '../../domain/ports/out/inventario/alertas.repository.port';
import {
  CONFIGURACION_ALERTAS_REPOSITORY_PORT,
  type ConfiguracionAlertasRepositoryPort,
} from '../../domain/ports/out/inventario/configuracion-alertas.repository.port';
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
import {
  MOVIMIENTO_VENTA_REPOSITORY_PORT,
  SALIDA_VENTA_REPOSITORY_PORT,
  type SalidaVentaRepositoryPort,
} from '../../domain/ports/out/inventario/salida-venta.repository.port';
import { RELOJ_PORT, type RelojPort } from '../../domain/ports/out/reloj.port';
import { TRANSACCION_PORT, type TransaccionPort } from '../../domain/ports/out/transaccion.port';
import { ConsultarAlertasDeStockYVencimientoController } from '../adapters/in/http/inventario/consultar-alertas-de-stock-y-vencimiento.controller';
import { ConsultarExistenciasYKardexController } from '../adapters/in/http/inventario/consultar-existencias-y-kardex.controller';
import { ConsultarProductosYExistenciasController } from '../adapters/in/http/inventario/consultar-productos-y-existencias.controller';
import { RegistrarAjusteDeInventarioController } from '../adapters/in/http/inventario/registrar-ajuste-de-inventario.controller';
import { RegistrarEntradaDeMercanciaController } from '../adapters/in/http/inventario/registrar-entrada-de-mercancia.controller';
import { PrismaAlertasRepository } from '../adapters/out/persistence/inventario/prisma-alertas.repository';
import { PrismaConfiguracionAlertasRepository } from '../adapters/out/persistence/inventario/prisma-configuracion-alertas.repository';
import { PrismaAjusteInventarioRepository } from '../adapters/out/persistence/inventario/prisma-ajuste-inventario.repository';
import { PrismaEntradaItemRepository } from '../adapters/out/persistence/inventario/prisma-entrada-item.repository';
import { PrismaEntradaMercanciaRepository } from '../adapters/out/persistence/inventario/prisma-entrada-mercancia.repository';
import { PrismaExistenciasRepository } from '../adapters/out/persistence/inventario/prisma-existencias.repository';
import { PrismaKardexRepository } from '../adapters/out/persistence/inventario/prisma-kardex.repository';
import { PrismaLotesDeSedeRepository } from '../adapters/out/persistence/inventario/prisma-lotes-de-sede.repository';
import { PrismaLoteRepository } from '../adapters/out/persistence/inventario/prisma-lote.repository';
import { PrismaMovimientoInventarioRepository } from '../adapters/out/persistence/inventario/prisma-movimiento-inventario.repository';
import { PrismaSalidaAtencionRepository } from '../adapters/out/persistence/inventario/prisma-salida-atencion.repository';
import { PrismaMovimientoVentaRepository } from '../adapters/out/persistence/inventario/prisma-movimiento-venta.repository';
import { PrismaSalidaVentaRepository } from '../adapters/out/persistence/inventario/prisma-salida-venta.repository';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { CatalogoModule } from './catalogo.module';

@Module({
  imports: [CatalogoModule],
  controllers: [
    RegistrarEntradaDeMercanciaController,
    ConsultarExistenciasYKardexController,
    RegistrarAjusteDeInventarioController,
    ConsultarProductosYExistenciasController,
    ConsultarAlertasDeStockYVencimientoController, // Feature M4-011
  ],
  providers: [
    // Feature M4-011
    {
      provide: ALERTAS_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaAlertasRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: CONFIGURACION_ALERTAS_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaConfiguracionAlertasRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: CONSULTAR_ALERTAS_DE_STOCK_Y_VENCIMIENTO_USE_CASE,
      useFactory: (
        alertas: AlertasRepositoryPort,
        configuraciones: ConfiguracionAlertasRepositoryPort,
        reloj: RelojPort,
      ) => new ConsultarAlertasDeStockYVencimientoService(alertas, configuraciones, reloj),
      inject: [ALERTAS_REPOSITORY_PORT, CONFIGURACION_ALERTAS_REPOSITORY_PORT, RELOJ_PORT],
    },
    // Feature M4-010
    {
      provide: SALIDA_VENTA_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaSalidaVentaRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: MOVIMIENTO_VENTA_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaMovimientoVentaRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: DESCONTAR_PRODUCTOS_VENDIDOS_USE_CASE,
      useFactory: (
        productos: ProductoRepositoryPort,
        ventas: SalidaVentaRepositoryPort,
        tecnicos: SalidaAtencionRepositoryPort,
        lotes: AjusteInventarioRepositoryPort,
        movimientos: MovimientoInventarioRepositoryPort,
        lotesDeEntrada: LoteRepositoryPort,
        ids: GeneradorIdPort,
        reloj: RelojPort,
      ) =>
        new DescontarProductosVendidosService(
          productos,
          ventas,
          tecnicos,
          lotes,
          movimientos,
          lotesDeEntrada,
          ids,
          reloj,
        ),
      inject: [
        PRODUCTO_REPOSITORY_PORT,
        SALIDA_VENTA_REPOSITORY_PORT,
        SALIDA_ATENCION_REPOSITORY_PORT,
        AJUSTE_INVENTARIO_REPOSITORY_PORT,
        MOVIMIENTO_VENTA_REPOSITORY_PORT,
        LOTE_REPOSITORY_PORT,
        GENERADOR_ID_PORT,
        RELOJ_PORT,
      ],
    },
    // Feature M4-007
    {
      provide: SALIDA_ATENCION_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaSalidaAtencionRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: DESCONTAR_INSUMOS_APLICADOS_USE_CASE,
      useFactory: (
        productos: ProductoRepositoryPort,
        salidas: SalidaAtencionRepositoryPort,
        lotes: AjusteInventarioRepositoryPort,
        movimientos: MovimientoInventarioRepositoryPort,
        lotesDeEntrada: LoteRepositoryPort,
        ids: GeneradorIdPort,
        reloj: RelojPort,
      ) =>
        new DescontarInsumosAplicadosService(
          productos,
          salidas,
          lotes,
          movimientos,
          lotesDeEntrada,
          ids,
          reloj,
        ),
      inject: [
        PRODUCTO_REPOSITORY_PORT,
        SALIDA_ATENCION_REPOSITORY_PORT,
        AJUSTE_INVENTARIO_REPOSITORY_PORT,
        MOVIMIENTO_INVENTARIO_REPOSITORY_PORT,
        LOTE_REPOSITORY_PORT,
        GENERADOR_ID_PORT,
        RELOJ_PORT,
      ],
    },
    // Feature M4-006
    {
      provide: LOTES_DE_SEDE_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaLotesDeSedeRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_USE_CASE,
      useFactory: (
        productos: ProductoRepositoryPort,
        lotes: LotesDeSedeRepositoryPort,
        reloj: RelojPort,
      ) => new ConsultarProductosYExistenciasService(productos, lotes, reloj),
      inject: [PRODUCTO_REPOSITORY_PORT, LOTES_DE_SEDE_REPOSITORY_PORT, RELOJ_PORT],
    },
    // Feature M4-005
    {
      provide: AJUSTE_INVENTARIO_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaAjusteInventarioRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: REGISTRAR_AJUSTE_DE_INVENTARIO_USE_CASE,
      useFactory: (
        productos: ProductoRepositoryPort,
        ajustes: AjusteInventarioRepositoryPort,
        movimientos: MovimientoInventarioRepositoryPort,
        ids: GeneradorIdPort,
        reloj: RelojPort,
        transaccion: TransaccionPort,
      ) =>
        new RegistrarAjusteDeInventarioService(
          productos,
          ajustes,
          movimientos,
          ids,
          reloj,
          transaccion,
        ),
      inject: [
        PRODUCTO_REPOSITORY_PORT,
        AJUSTE_INVENTARIO_REPOSITORY_PORT,
        MOVIMIENTO_INVENTARIO_REPOSITORY_PORT,
        GENERADOR_ID_PORT,
        RELOJ_PORT,
        TRANSACCION_PORT,
      ],
    },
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
  exports: [
    ALERTAS_REPOSITORY_PORT,
    CONSULTAR_ALERTAS_DE_STOCK_Y_VENCIMIENTO_USE_CASE, // Feature M4-011
    REGISTRAR_ENTRADA_DE_MERCANCIA_USE_CASE,
    CONSULTAR_EXISTENCIAS_Y_KARDEX_USE_CASE,
    REGISTRAR_AJUSTE_DE_INVENTARIO_USE_CASE,
    CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_USE_CASE,
    DESCONTAR_INSUMOS_APLICADOS_USE_CASE,
    DESCONTAR_PRODUCTOS_VENDIDOS_USE_CASE,
    // Feature M4-009: puertos que reutiliza `dispensacion` (descuento, candados, lote técnico, FEFO).
    LOTE_REPOSITORY_PORT,
    MOVIMIENTO_INVENTARIO_REPOSITORY_PORT,
    AJUSTE_INVENTARIO_REPOSITORY_PORT,
    SALIDA_ATENCION_REPOSITORY_PORT,
    LOTES_DE_SEDE_REPOSITORY_PORT,
  ],
})
export class InventarioModule {}
