// Feature BASE
// Feature M1-001
// Feature M1-003
// Feature M1-008
import { Module } from '@nestjs/common';
import { AuthModule } from './infrastructure/config/auth.module';
import { CatalogosModule } from './infrastructure/config/catalogos.module';
import { ClinicaModule } from './infrastructure/config/clinica.module';
import { ClientesHttpModule } from './infrastructure/config/clientes-http.module';
import { ConfiguracionModule } from './infrastructure/config/configuracion.module';
import { MensajeriaModule } from './infrastructure/config/mensajeria.module';
import { NucleoModule } from './infrastructure/config/nucleo.module';
import { PersistenciaModule } from './infrastructure/config/persistencia.module';
import { RegistroModule } from './infrastructure/config/registro.module';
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
    CatalogosModule,
    RegistroModule,
    ClinicaModule,
  ],
})
export class AppModule {}
