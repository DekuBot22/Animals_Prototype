// Feature M4-008
// Consumidores de eventos del contexto `dispensacion`. Va aparte de `DispensacionModule` (como
// `InventarioEventosModule`) para que las pruebas e2e sin RabbitMQ se armen sin la mensajería.
import { Module } from '@nestjs/common';
import { RecetaEmitidaConsumer } from '../adapters/in/messaging/dispensacion/receta-emitida.consumer';
import { DispensacionModule } from './dispensacion.module';
import { NucleoModule } from './nucleo.module';

@Module({
  imports: [NucleoModule, DispensacionModule],
  providers: [RecetaEmitidaConsumer],
})
export class DispensacionEventosModule {}
