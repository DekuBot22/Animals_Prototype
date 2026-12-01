// Feature M1-003
// Publica los eventos de tutores por el outbox de la base: arma el sobre estándar con la clínica,
// la zona horaria y la correlación de la petición (`FabricaSobres`) y lo escribe en `outbox_evento`
// dentro de la transacción del cambio. El relevo del outbox lo envía a RabbitMQ.
import { Inject, Injectable } from '@nestjs/common';
import {
  TIPO_EVENTO_TUTOR_ACTUALIZADO,
  type TutorActualizadoDatos,
} from '../../../../domain/model/registro/tutor-actualizado';
import { OUTBOX_PORT, type OutboxPort } from '../../../../domain/ports/out/outbox.port';
import type { TutorEventosPort } from '../../../../domain/ports/out/registro/tutor-eventos.port';
import type { ContextoTransaccion } from '../../../../domain/ports/out/transaccion.port';
import { FabricaSobres } from './fabrica-sobres';

@Injectable()
export class TutorEventosOutbox implements TutorEventosPort {
  constructor(
    private readonly fabrica: FabricaSobres,
    @Inject(OUTBOX_PORT) private readonly outbox: OutboxPort,
  ) {}

  async tutorActualizado(
    datos: TutorActualizadoDatos,
    ocurridoEn: Date,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const sobre = this.fabrica.crear(TIPO_EVENTO_TUTOR_ACTUALIZADO, datos, { ocurridoEn });
    await this.outbox.agregar(sobre, tx);
  }
}
