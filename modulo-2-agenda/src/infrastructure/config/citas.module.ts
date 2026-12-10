// Feature M2-003
// Feature M2-004
import { Module } from '@nestjs/common';
import { ConsultarCatalogoDeServiciosM1Service } from '../../application/services/citas/consultar-catalogo-de-servicios-m1.service';
import { ConsultarPacienteYTutorM1Service } from '../../application/services/citas/consultar-paciente-y-tutor-m1.service';
import { CONSULTAR_CATALOGO_DE_SERVICIOS_M1 } from '../../domain/ports/in/citas/consultar-catalogo-de-servicios-m1.use-case';
import { CONSULTAR_PACIENTE_Y_TUTOR_M1 } from '../../domain/ports/in/citas/consultar-paciente-y-tutor-m1.use-case';
import { PACIENTES_PORT, type PacientesPort } from '../../domain/ports/out/pacientes.port';
import { ConsultarCatalogoDeServiciosM1Controller } from '../adapters/in/http/citas/consultar-catalogo-de-servicios-m1.controller';
import { ConsultarPacienteYTutorM1Controller } from '../adapters/in/http/citas/consultar-paciente-y-tutor-m1.controller';
import { FabricaClientesHttp } from '../adapters/out/http/fabrica-clientes-http';
import { PacientesHttpClient } from '../adapters/out/http/pacientes-http.client';

@Module({
  controllers: [ConsultarPacienteYTutorM1Controller, ConsultarCatalogoDeServiciosM1Controller],
  providers: [
    {
      provide: PACIENTES_PORT,
      inject: [FabricaClientesHttp],
      useFactory: (fabrica: FabricaClientesHttp) =>
        new PacientesHttpClient(fabrica.para('PACIENTES')),
    },
    {
      provide: CONSULTAR_PACIENTE_Y_TUTOR_M1,
      inject: [PACIENTES_PORT],
      useFactory: (pacientes: PacientesPort) => new ConsultarPacienteYTutorM1Service(pacientes),
    },
    {
      provide: CONSULTAR_CATALOGO_DE_SERVICIOS_M1,
      inject: [PACIENTES_PORT],
      useFactory: (pacientes: PacientesPort) =>
        new ConsultarCatalogoDeServiciosM1Service(pacientes),
    },
  ],
  exports: [PACIENTES_PORT],
})
export class CitasModule {}
