// Feature M3-004
// Feature M3-006
import { Module } from '@nestjs/common';
import { RegistrarCargosDeDispensacionService } from '../../application/services/cargos/registrar-cargos-de-dispensacion.service';
import { RegistrarCargosDeLaAtencionService } from '../../application/services/cargos/registrar-cargos-de-la-atencion.service';
import { RecargosService } from '../../application/services/configuracion/recargos.service';
import { REGISTRAR_CARGOS_DE_DISPENSACION } from '../../domain/ports/in/cargos/registrar-cargos-de-dispensacion.use-case';
import { REGISTRAR_CARGOS_DE_LA_ATENCION } from '../../domain/ports/in/cargos/registrar-cargos-de-la-atencion.use-case';
import {
  CARGO_REPOSITORY,
  type CargoRepositoryPort,
} from '../../domain/ports/out/cargos/cargo.repository.port';
import { AtencionFinalizadaConsumer } from '../adapters/in/messaging/cargos/atencion-finalizada.consumer';
import { ProductosDispensadosConsumer } from '../adapters/in/messaging/cargos/productos-dispensados.consumer';
import { PrismaCargoRepository } from '../adapters/out/persistence/cargos/prisma-cargo.repository';
import { ConfiguracionModule } from './configuracion.module';
import { MensajeriaModule } from './mensajeria.module';
import { NucleoModule } from './nucleo.module';

@Module({
  imports: [NucleoModule, ConfiguracionModule, MensajeriaModule],
  providers: [
    AtencionFinalizadaConsumer,
    ProductosDispensadosConsumer,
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
