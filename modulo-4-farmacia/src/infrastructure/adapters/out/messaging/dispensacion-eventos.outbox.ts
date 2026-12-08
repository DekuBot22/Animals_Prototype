// Feature M4-009
// Publica `PRODUCTOS_DISPENSADOS` por el outbox de la base: arma el sobre estándar con la clínica, la zona
// horaria y la correlación de la petición (`FabricaSobres`) y lo escribe en `outbox_evento` dentro de la
// transacción de la dispensación (NFR-001). El relevo del outbox lo envía a RabbitMQ (routing key
// `farmacia.productos.dispensados`, declarada en `modulo.config.ts`); lo consume M3-006.
import { Inject, Injectable } from '@nestjs/common';
import {
  TIPO_EVENTO_PRODUCTOS_DISPENSADOS,
  type ProductosDispensadosDatos,
} from '../../../../domain/model/dispensacion/productos-dispensados';
import type { DispensacionEventosPort } from '../../../../domain/ports/out/dispensacion/dispensacion-eventos.port';
import { OUTBOX_PORT, type OutboxPort } from '../../../../domain/ports/out/outbox.port';
import type { ContextoTransaccion } from '../../../../domain/ports/out/transaccion.port';
import { FabricaSobres } from './fabrica-sobres';

@Injectable()
export class DispensacionEventosOutbox implements DispensacionEventosPort {
  constructor(
    private readonly fabrica: FabricaSobres,
    @Inject(OUTBOX_PORT) private readonly outbox: OutboxPort,
  ) {}

  async productosDispensados(
    datos: ProductosDispensadosDatos,
    ocurridoEn: Date,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const sobre = this.fabrica.crear(TIPO_EVENTO_PRODUCTOS_DISPENSADOS, datos, { ocurridoEn });
    await this.outbox.agregar(sobre, tx);
  }
}
