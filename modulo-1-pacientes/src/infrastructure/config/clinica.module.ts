// Feature M1-008
// Contexto `clinica`: conecta cada puerto con su adaptador (regla 4). M1-008 aporta el puerto de
// Farmacia (cliente de S-M4-01) y su proxy para las pantallas; M1-009 a M1-014 agregan aquí lo
// suyo. `FARMACIA_PORT` se exporta para M1-010 (insumos y vacunas) y M1-011 (receta).
import { Module } from '@nestjs/common';
import { ConsultarProductosYExistenciasM4Service } from '../../application/services/clinica/consultar-productos-y-existencias-m4.service';
import { CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4_USE_CASE } from '../../domain/ports/in/clinica/consultar-productos-y-existencias-m4.use-case';
import { FARMACIA_PORT } from '../../domain/ports/out/farmacia.port';
import { ConsultarProductosYExistenciasM4Controller } from '../adapters/in/http/clinica/consultar-productos-y-existencias-m4.controller';
import { FabricaClientesHttp } from '../adapters/out/http/fabrica-clientes-http';
import { FarmaciaHttpClient } from '../adapters/out/http/farmacia-http.client';

@Module({
  controllers: [ConsultarProductosYExistenciasM4Controller],
  providers: [
    // Puerto de salida: cliente de S-M4-01 (el cliente HTTP lo crea la fábrica de la base).
    {
      provide: FARMACIA_PORT,
      useFactory: (fabrica: FabricaClientesHttp) =>
        new FarmaciaHttpClient(fabrica.para('FARMACIA')),
      inject: [FabricaClientesHttp],
    },
    // Casos de uso (puertos de entrada)
    {
      provide: CONSULTAR_PRODUCTOS_Y_EXISTENCIAS_M4_USE_CASE,
      useFactory: (
        ...dependencias: ConstructorParameters<typeof ConsultarProductosYExistenciasM4Service>
      ) => new ConsultarProductosYExistenciasM4Service(...dependencias),
      inject: [FARMACIA_PORT],
    },
  ],
  exports: [FARMACIA_PORT],
})
export class ClinicaModule {}
