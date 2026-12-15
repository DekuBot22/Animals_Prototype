// Feature M3-009
import { Module } from '@nestjs/common';
import { ConsultarPacienteYTutorM1Service } from '../../application/services/facturas/consultar-paciente-y-tutor-m1.service';
import { CONSULTAR_PACIENTE_Y_TUTOR_M1 } from '../../domain/ports/in/facturas/consultar-paciente-y-tutor-m1.use-case';
import { PACIENTES_PORT, type PacientesPort } from '../../domain/ports/out/pacientes.port';
import { ConsultarPacienteYTutorM1Controller } from '../adapters/in/http/facturas/consultar-paciente-y-tutor-m1.controller';
import { ContextoPeticionService } from '../adapters/in/http/contexto/contexto-peticion.service';
import type { FabricaClientesHttp } from '../adapters/out/http/fabrica-clientes-http';
import { fabricaPacientes, PacientesHttpClient } from '../adapters/out/http/pacientes-http.client';
import { ENTORNO } from './entorno';
import { NucleoModule } from './nucleo.module';

const HTTP_PACIENTES = Symbol('HTTP_PACIENTES');

@Module({
  imports: [NucleoModule],
  controllers: [ConsultarPacienteYTutorM1Controller],
  providers: [
    {
      provide: HTTP_PACIENTES,
      inject: [ContextoPeticionService, ENTORNO],
      useFactory: fabricaPacientes,
    },
    {
      provide: PACIENTES_PORT,
      inject: [HTTP_PACIENTES],
      useFactory: (fabrica: FabricaClientesHttp) =>
        new PacientesHttpClient(fabrica.para('PACIENTES')),
    },
    {
      provide: CONSULTAR_PACIENTE_Y_TUTOR_M1,
      inject: [PACIENTES_PORT],
      useFactory: (pacientes: PacientesPort) => new ConsultarPacienteYTutorM1Service(pacientes),
    },
  ],
  exports: [PACIENTES_PORT],
})
export class FacturasModule {}
