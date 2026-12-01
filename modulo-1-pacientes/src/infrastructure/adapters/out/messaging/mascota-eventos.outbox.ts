// Feature M1-005
// Publica `MASCOTA_INACTIVADA` por el outbox de la base: arma el sobre estándar con la clínica, la
// zona horaria y la correlación de la petición (`FabricaSobres`) y lo escribe en `outbox_evento`
// dentro de la transacción del cambio. El relevo del outbox lo envía a RabbitMQ (routing key
// `pacientes.mascota.inactivada`, declarada en `modulo.config.ts`).
import { Inject, Injectable } from '@nestjs/common';
import {
  TIPO_EVENTO_MASCOTA_INACTIVADA,
  type MascotaInactivadaDatos,
} from '../../../../domain/model/registro/mascota-inactivada';
import { OUTBOX_PORT, type OutboxPort } from '../../../../domain/ports/out/outbox.port';
import type { MascotaEventosPort } from '../../../../domain/ports/out/registro/mascota-eventos.port';
import type { ContextoTransaccion } from '../../../../domain/ports/out/transaccion.port';
import { FabricaSobres } from './fabrica-sobres';

@Injectable()
export class MascotaEventosOutbox implements MascotaEventosPort {
  constructor(
    private readonly fabrica: FabricaSobres,
    @Inject(OUTBOX_PORT) private readonly outbox: OutboxPort,
  ) {}

  async mascotaInactivada(
    datos: MascotaInactivadaDatos,
    ocurridoEn: Date,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const sobre = this.fabrica.crear(TIPO_EVENTO_MASCOTA_INACTIVADA, datos, { ocurridoEn });
    await this.outbox.agregar(sobre, tx);
  }
}
