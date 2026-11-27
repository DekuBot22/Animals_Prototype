// Feature BASE
// Feature M0-001
import { Module } from '@nestjs/common';
import { AuthModule } from './infrastructure/config/auth.module';
import { ClientesHttpModule } from './infrastructure/config/clientes-http.module';
import { ConfiguracionModule } from './infrastructure/config/configuracion.module';
import { IdentidadModule } from './infrastructure/config/identidad.module';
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
    ClientesHttpModule,
    SaludModule,
    IdentidadModule,
  ],
})
export class AppModule {}
