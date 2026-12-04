// Feature BASE
// Feature M4-001
// Feature M4-003
import { Module } from '@nestjs/common';
import { AuthModule } from './infrastructure/config/auth.module';
import { CatalogoModule } from './infrastructure/config/catalogo.module';
import { ClientesHttpModule } from './infrastructure/config/clientes-http.module';
import { ConfiguracionModule } from './infrastructure/config/configuracion.module';
import { InventarioModule } from './infrastructure/config/inventario.module';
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
    CatalogoModule,
    InventarioModule,
  ],
})
export class AppModule {}
