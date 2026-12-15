// Feature BASE
// Feature M3-004
// Feature M3-007
// Feature M3-009
import { Module } from '@nestjs/common';
import { AuthModule } from './infrastructure/config/auth.module';
import { CajaModule } from './infrastructure/config/caja.module';
import { CargosModule } from './infrastructure/config/cargos.module';
import { ClientesHttpModule } from './infrastructure/config/clientes-http.module';
import { ConfiguracionModule } from './infrastructure/config/configuracion.module';
import { FacturasModule } from './infrastructure/config/facturas.module';
import { MensajeriaModule } from './infrastructure/config/mensajeria.module';
import { NucleoModule } from './infrastructure/config/nucleo.module';
import { PersistenciaModule } from './infrastructure/config/persistencia.module';
import { SaludModule } from './infrastructure/config/salud.module';

/** Las features agregan aquí el módulo de cada contexto (`infrastructure/config/<contexto>.module.ts`). */
@Module({
  imports: [
    ConfiguracionModule,
    NucleoModule,
    AuthModule,
    PersistenciaModule,
    MensajeriaModule,
    CargosModule,
    ClientesHttpModule,
    CajaModule,
    FacturasModule,
    SaludModule,
  ],
})
export class AppModule {}
