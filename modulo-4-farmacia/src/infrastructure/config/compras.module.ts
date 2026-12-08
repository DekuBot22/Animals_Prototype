// Feature M4-012
import { Logger, Module } from '@nestjs/common';
import { GenerarOrdenDeCompraService } from '../../application/services/compras/generar-orden-de-compra.service';
import { GENERAR_ORDEN_DE_COMPRA_USE_CASE } from '../../domain/ports/in/compras/generar-orden-de-compra.use-case';
import {
  REGISTRAR_ENTRADA_DE_MERCANCIA_USE_CASE,
  type RegistrarEntradaDeMercanciaUseCase,
} from '../../domain/ports/in/inventario/registrar-entrada-de-mercancia.use-case';
import {
  PRODUCTO_REPOSITORY_PORT,
  type ProductoRepositoryPort,
} from '../../domain/ports/out/catalogo/producto.repository.port';
import {
  PROVEEDOR_REPOSITORY_PORT,
  type ProveedorRepositoryPort,
} from '../../domain/ports/out/catalogo/proveedor.repository.port';
import {
  CORREO_PROVEEDOR,
  type CorreoProveedor,
} from '../../domain/ports/out/compras/correo-proveedor.port';
import {
  ORDEN_COMPRA_ITEM_REPOSITORY_PORT,
  type OrdenCompraItemRepositoryPort,
} from '../../domain/ports/out/compras/orden-compra-item.repository.port';
import {
  ORDEN_COMPRA_REPOSITORY_PORT,
  type OrdenCompraRepositoryPort,
} from '../../domain/ports/out/compras/orden-compra.repository.port';
import { CONSECUTIVO_PORT, type ConsecutivoPort } from '../../domain/ports/out/consecutivo.port';
import { GENERADOR_ID_PORT, type GeneradorIdPort } from '../../domain/ports/out/generador-id.port';
import {
  ALERTAS_REPOSITORY_PORT,
  type AlertasRepositoryPort,
} from '../../domain/ports/out/inventario/alertas.repository.port';
import { RELOJ_PORT, type RelojPort } from '../../domain/ports/out/reloj.port';
import { TRANSACCION_PORT, type TransaccionPort } from '../../domain/ports/out/transaccion.port';
import { GenerarOrdenDeCompraController } from '../adapters/in/http/compras/generar-orden-de-compra.controller';
import { SmtpCorreoProveedor } from '../adapters/out/correo/smtp-correo-proveedor';
import { PrismaOrdenCompraItemRepository } from '../adapters/out/persistence/compras/prisma-orden-compra-item.repository';
import { PrismaOrdenCompraRepository } from '../adapters/out/persistence/compras/prisma-orden-compra.repository';
import { PrismaService } from '../adapters/out/persistence/prisma.service';
import { CatalogoModule } from './catalogo.module';
import { configurarSmtpDeCompras } from './entorno';
import { InventarioModule } from './inventario.module';

const logger = new Logger(GenerarOrdenDeCompraService.name);

@Module({
  imports: [CatalogoModule, InventarioModule],
  controllers: [GenerarOrdenDeCompraController],
  providers: [
    {
      provide: ORDEN_COMPRA_REPOSITORY_PORT,
      useFactory: (prisma: PrismaService) => new PrismaOrdenCompraRepository(prisma),
      inject: [PrismaService],
    },
    { provide: ORDEN_COMPRA_ITEM_REPOSITORY_PORT, useClass: PrismaOrdenCompraItemRepository },
    {
      provide: CORREO_PROVEEDOR,
      useFactory: () => SmtpCorreoProveedor.con(configurarSmtpDeCompras()),
    },
    {
      provide: GENERAR_ORDEN_DE_COMPRA_USE_CASE,
      useFactory: (
        ordenes: OrdenCompraRepositoryPort,
        items: OrdenCompraItemRepositoryPort,
        proveedores: ProveedorRepositoryPort,
        productos: ProductoRepositoryPort,
        alertas: AlertasRepositoryPort,
        entradas: RegistrarEntradaDeMercanciaUseCase,
        correo: CorreoProveedor,
        consecutivo: ConsecutivoPort,
        ids: GeneradorIdPort,
        reloj: RelojPort,
        transaccion: TransaccionPort,
      ) =>
        new GenerarOrdenDeCompraService(
          ordenes,
          items,
          proveedores,
          productos,
          alertas,
          entradas,
          correo,
          consecutivo,
          ids,
          reloj,
          transaccion,
          (mensaje) => logger.warn(mensaje),
        ),
      inject: [
        ORDEN_COMPRA_REPOSITORY_PORT,
        ORDEN_COMPRA_ITEM_REPOSITORY_PORT,
        PROVEEDOR_REPOSITORY_PORT,
        PRODUCTO_REPOSITORY_PORT,
        ALERTAS_REPOSITORY_PORT,
        REGISTRAR_ENTRADA_DE_MERCANCIA_USE_CASE,
        CORREO_PROVEEDOR,
        CONSECUTIVO_PORT,
        GENERADOR_ID_PORT,
        RELOJ_PORT,
        TRANSACCION_PORT,
      ],
    },
  ],
})
export class ComprasModule {}
