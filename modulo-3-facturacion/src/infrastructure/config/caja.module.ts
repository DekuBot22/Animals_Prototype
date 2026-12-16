// Feature M3-007
// Feature M3-012
// Feature M3-011
// Feature M3-008
import { RegistrarVentaDeMostradorService } from '../../application/services/caja/registrar-venta-de-mostrador.service';
import type { EmisionFacturaService } from '../../application/services/facturas/emision-factura.service';
import { REGISTRAR_VENTA_DE_MOSTRADOR } from '../../domain/ports/in/caja/registrar-venta-de-mostrador.use-case';
import {
  VENTA_MOSTRADOR_REPOSITORY,
  type VentaMostradorRepositoryPort,
} from '../../domain/ports/out/caja/venta-mostrador.repository.port';
import { OUTBOX_PORT, type OutboxPort } from '../../domain/ports/out/outbox.port';
import { RegistrarVentaDeMostradorController } from '../adapters/in/http/caja/registrar-venta-de-mostrador.controller';
import { FabricaSobres } from '../adapters/out/messaging/fabrica-sobres';
import { PrismaVentaMostradorRepository } from '../adapters/out/persistence/caja/prisma-venta-mostrador.repository';
import { FacturasModule, EMISION_FACTURA } from './facturas.module';
import { AbrirYCerrarCajaService } from '../../application/services/caja/abrir-y-cerrar-caja.service';
import { ABRIR_Y_CERRAR_CAJA } from '../../domain/ports/in/caja/abrir-y-cerrar-caja.use-case';
import {
  PAGOS_DE_SESION_PORT,
  type PagosDeSesionPort,
} from '../../domain/ports/out/caja/pagos-de-sesion.port';
import {
  SESION_CAJA_REPOSITORY,
  type SesionCajaRepositoryPort,
} from '../../domain/ports/out/caja/sesion-caja.repository.port';
import {
  CONTEXTO_PETICION_PORT,
  type ContextoPeticionPort,
} from '../../domain/ports/out/contexto-peticion.port';
import { RELOJ_PORT, type RelojPort } from '../../domain/ports/out/reloj.port';
import { TRANSACCION_PORT, type TransaccionPort } from '../../domain/ports/out/transaccion.port';
import { AbrirYCerrarCajaController } from '../adapters/in/http/caja/abrir-y-cerrar-caja.controller';
import { PrismaPagosDeSesion } from '../adapters/out/persistence/caja/prisma-pagos-de-sesion';
import {
  PAGO_REPOSITORY,
  type PagoRepositoryPort,
} from '../../domain/ports/out/caja/pago.repository.port';
import { REGISTRAR_PAGO } from '../../domain/ports/in/caja/registrar-pago.use-case';
import { RegistrarPagoService } from '../../application/services/caja/registrar-pago.service';
import { RegistrarPagoController } from '../adapters/in/http/caja/registrar-pago.controller';
import { PrismaSesionCajaRepository } from '../adapters/out/persistence/caja/prisma-sesion-caja.repository';
import { Module } from '@nestjs/common';
import { ConsultarProductosYExistenciasM4Service } from '../../application/services/caja/consultar-productos-y-existencias-m4.service';
import { CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4 } from '../../domain/ports/in/caja/consultar-productos-y-existencias-m4.use-case';
import { FARMACIA_PORT, type FarmaciaPort } from '../../domain/ports/out/farmacia.port';
import { ConsultarProductosYExistenciasM4Controller } from '../adapters/in/http/caja/consultar-productos-y-existencias-m4.controller';
import { ContextoPeticionService } from '../adapters/in/http/contexto/contexto-peticion.service';
import { fabricaFarmacia, FarmaciaHttpClient } from '../adapters/out/http/farmacia-http.client';
import type { FabricaClientesHttp } from '../adapters/out/http/fabrica-clientes-http';
import { ENTORNO } from './entorno';
import { NucleoModule } from './nucleo.module';

const HTTP_FARMACIA = Symbol('HTTP_FARMACIA');

@Module({
  imports: [NucleoModule, FacturasModule],
  controllers: [
    RegistrarPagoController,
    ConsultarProductosYExistenciasM4Controller,
    AbrirYCerrarCajaController,
    RegistrarVentaDeMostradorController,
  ],
  providers: [
    { provide: VENTA_MOSTRADOR_REPOSITORY, useClass: PrismaVentaMostradorRepository },
    {
      provide: REGISTRAR_VENTA_DE_MOSTRADOR,
      inject: [
        CONTEXTO_PETICION_PORT,
        TRANSACCION_PORT,
        SESION_CAJA_REPOSITORY,
        FARMACIA_PORT,
        VENTA_MOSTRADOR_REPOSITORY,
        EMISION_FACTURA,
        FabricaSobres,
        OUTBOX_PORT,
        RELOJ_PORT,
      ],
      useFactory: (
        contexto: ContextoPeticionPort,
        transaccion: TransaccionPort,
        sesiones: SesionCajaRepositoryPort,
        farmacia: FarmaciaPort,
        ventas: VentaMostradorRepositoryPort,
        emision: EmisionFacturaService,
        sobres: FabricaSobres,
        outbox: OutboxPort,
        reloj: RelojPort,
      ) =>
        new RegistrarVentaDeMostradorService(
          contexto,
          transaccion,
          sesiones,
          farmacia,
          ventas,
          emision,
          sobres,
          outbox,
          reloj,
        ),
    },
    { provide: SESION_CAJA_REPOSITORY, useClass: PrismaSesionCajaRepository },
    { provide: PAGOS_DE_SESION_PORT, useClass: PrismaPagosDeSesion },
    {
      provide: REGISTRAR_PAGO,
      inject: [CONTEXTO_PETICION_PORT, TRANSACCION_PORT, PAGO_REPOSITORY],
      useFactory: (
        contexto: ContextoPeticionPort,
        transaccion: TransaccionPort,
        pagos: PagoRepositoryPort,
      ) => new RegistrarPagoService(contexto, transaccion, pagos),
    },
    {
      provide: ABRIR_Y_CERRAR_CAJA,
      inject: [
        CONTEXTO_PETICION_PORT,
        TRANSACCION_PORT,
        RELOJ_PORT,
        SESION_CAJA_REPOSITORY,
        PAGOS_DE_SESION_PORT,
      ],
      useFactory: (
        contexto: ContextoPeticionPort,
        transaccion: TransaccionPort,
        reloj: RelojPort,
        sesiones: SesionCajaRepositoryPort,
        pagos: PagosDeSesionPort,
      ) => new AbrirYCerrarCajaService(contexto, transaccion, reloj, sesiones, pagos),
    },
    {
      provide: HTTP_FARMACIA,
      inject: [ContextoPeticionService, ENTORNO],
      useFactory: fabricaFarmacia,
    },
    {
      provide: FARMACIA_PORT,
      inject: [HTTP_FARMACIA],
      useFactory: (fabrica: FabricaClientesHttp) =>
        new FarmaciaHttpClient(fabrica.para('FARMACIA')),
    },
    {
      provide: CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4,
      inject: [FARMACIA_PORT],
      useFactory: (farmacia: FarmaciaPort) => new ConsultarProductosYExistenciasM4Service(farmacia),
    },
  ],
  exports: [FARMACIA_PORT],
})
export class CajaModule {}
