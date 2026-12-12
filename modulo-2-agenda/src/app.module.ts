// Feature BASE
// Feature M2-001
// Feature M2-002
// Feature M2-003
// Feature M2-004
// Feature M2-010
// Feature M2-016
import { Module } from '@nestjs/common';
import { AuthModule } from './infrastructure/config/auth.module';
import { ClientesHttpModule } from './infrastructure/config/clientes-http.module';
import { CitasEventosModule } from './infrastructure/config/citas-eventos.module';
import { CitasModule } from './infrastructure/config/citas.module';
import { ConfiguracionModule } from './infrastructure/config/configuracion.module';
import { HorariosModule } from './infrastructure/config/horarios.module';
import { HospitalizacionModule } from './infrastructure/config/hospitalizacion.module';
import { MensajeriaModule } from './infrastructure/config/mensajeria.module';
import { NucleoModule } from './infrastructure/config/nucleo.module';
import { PersistenciaModule } from './infrastructure/config/persistencia.module';
import { RecordatoriosModule } from './infrastructure/config/recordatorios.module';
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
    HorariosModule,
    HospitalizacionModule,
    CitasModule,
    CitasEventosModule,
    RecordatoriosModule,
  ],
})
export class AppModule {}
