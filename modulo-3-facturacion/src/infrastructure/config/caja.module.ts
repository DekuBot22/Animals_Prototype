// Feature M3-007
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
  imports: [NucleoModule],
  controllers: [ConsultarProductosYExistenciasM4Controller],
  providers: [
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
