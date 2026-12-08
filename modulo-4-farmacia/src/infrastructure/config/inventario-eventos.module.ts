// Feature M4-007
// Feature M4-010
// Consumidores de eventos del contexto `inventario`. Va aparte de `InventarioModule` para que la app
// de las pruebas e2e de los controllers (sin RabbitMQ) siga armándose sin la mensajería. Usa el caso de
// uso de `InventarioModule` y el contexto de petición de `NucleoModule`; `ConexionRabbit`, el inbox y la transacción vienen de los módulos globales.
import { Module } from '@nestjs/common';
import { AtencionFinalizadaConsumer } from '../adapters/in/messaging/inventario/atencion-finalizada.consumer';
import { VentaMostradorRegistradaConsumer } from '../adapters/in/messaging/inventario/venta-mostrador-registrada.consumer';
import { InventarioModule } from './inventario.module';
import { NucleoModule } from './nucleo.module';

@Module({
  imports: [NucleoModule, InventarioModule],
  providers: [AtencionFinalizadaConsumer, VentaMostradorRegistradaConsumer],
})
export class InventarioEventosModule {}
