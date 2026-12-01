// Feature BASE
// Feature M0-001
// Feature M0-002
// Feature M0-004
import { Module } from '@nestjs/common';
import { AuthModule } from './infrastructure/config/auth.module';
import { ClinicasModule } from './infrastructure/config/clinicas.module';
import { ClientesHttpModule } from './infrastructure/config/clientes-http.module';
import { ConfiguracionModule } from './infrastructure/config/configuracion.module';
import { IdentidadModule } from './infrastructure/config/identidad.module';
import { MensajeriaModule } from './infrastructure/config/mensajeria.module';
import { NucleoModule } from './infrastructure/config/nucleo.module';
import { PersistenciaModule } from './infrastructure/config/persistencia.module';
import { SaludModule } from './infrastructure/config/salud.module';
import { UsuariosModule } from './infrastructure/config/usuarios.module';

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
    ClinicasModule,
    UsuariosModule,
  ],
})
export class AppModule {}
