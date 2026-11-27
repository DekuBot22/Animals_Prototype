// Feature BASE
// Clientes REST hacia otros módulos: las features piden su cliente a `FabricaClientesHttp`.
import { HttpModule } from '@nestjs/axios';
import { Global, Module } from '@nestjs/common';
import { FabricaClientesHttp } from '../adapters/out/http/fabrica-clientes-http';
import { NucleoModule } from './nucleo.module';

@Global()
@Module({
  imports: [HttpModule, NucleoModule],
  providers: [FabricaClientesHttp],
  exports: [FabricaClientesHttp],
})
export class ClientesHttpModule {}
