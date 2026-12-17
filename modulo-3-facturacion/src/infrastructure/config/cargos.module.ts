// Feature M3-004
// Feature M3-006
// Feature M3-005
import { Module } from '@nestjs/common';
import { LiquidarEstanciaHospitalariaService } from '../../application/services/cargos/liquidar-estancia-hospitalaria.service';
import { RegistrarCargosDeDispensacionService } from '../../application/services/cargos/registrar-cargos-de-dispensacion.service';
import { RegistrarCargosDeLaAtencionService } from '../../application/services/cargos/registrar-cargos-de-la-atencion.service';
import { RecargosService } from '../../application/services/configuracion/recargos.service';
import { LIQUIDAR_ESTANCIA_HOSPITALARIA } from '../../domain/ports/in/cargos/liquidar-estancia-hospitalaria.use-case';
import { REGISTRAR_CARGOS_DE_DISPENSACION } from '../../domain/ports/in/cargos/registrar-cargos-de-dispensacion.use-case';
import { REGISTRAR_CARGOS_DE_LA_ATENCION } from '../../domain/ports/in/cargos/registrar-cargos-de-la-atencion.use-case';
import {
  CARGO_REPOSITORY,
  type CargoRepositoryPort,
} from '../../domain/ports/out/cargos/cargo.repository.port';
import {
  ESTANCIA_REPOSITORY,
  type EstanciaRepositoryPort,
  type CargosEstanciaPort,
} from '../../domain/ports/out/cargos/estancia.repository.port';
import { AltaRegistradaConsumer } from '../adapters/in/messaging/cargos/alta-registrada.consumer';
import { AtencionFinalizadaConsumer } from '../adapters/in/messaging/cargos/atencion-finalizada.consumer';
import { ProductosDispensadosConsumer } from '../adapters/in/messaging/cargos/productos-dispensados.consumer';
import { PrismaCargoRepository } from '../adapters/out/persistence/cargos/prisma-cargo.repository';
import { PrismaEstanciaRepository } from '../adapters/out/persistence/cargos/prisma-estancia.repository';
import { ConfiguracionModule } from './configuracion.module';
import { MensajeriaModule } from './mensajeria.module';
import { NucleoModule } from './nucleo.module';

@Module({
  imports: [NucleoModule, ConfiguracionModule, MensajeriaModule],
  providers: [
    AtencionFinalizadaConsumer,
    ProductosDispensadosConsumer,
    AltaRegistradaConsumer,
    { provide: ESTANCIA_REPOSITORY, useClass: PrismaEstanciaRepository },
    {
      provide: LIQUIDAR_ESTANCIA_HOSPITALARIA,
      inject: [ESTANCIA_REPOSITORY, CARGO_REPOSITORY],
      useFactory: (estancias: EstanciaRepositoryPort, cargos: CargosEstanciaPort) =>
        new LiquidarEstanciaHospitalariaService(estancias, cargos),
    },
    { provide: CARGO_REPOSITORY, useClass: PrismaCargoRepository },
    {
      provide: REGISTRAR_CARGOS_DE_LA_ATENCION,
      inject: [CARGO_REPOSITORY, RecargosService],
      useFactory: (cargos: CargoRepositoryPort, recargos: RecargosService) =>
        new RegistrarCargosDeLaAtencionService(cargos, recargos),
    },
    {
      provide: REGISTRAR_CARGOS_DE_DISPENSACION,
      inject: [CARGO_REPOSITORY],
      useFactory: (cargos: CargoRepositoryPort) => new RegistrarCargosDeDispensacionService(cargos),
    },
  ],
})
export class CargosModule {}
