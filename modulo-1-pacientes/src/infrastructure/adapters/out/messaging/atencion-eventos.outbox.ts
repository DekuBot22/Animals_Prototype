// Feature M1-009
// Publica `ATENCION_FINALIZADA` por el outbox de la base: arma el sobre estándar con la clínica, la
// zona horaria y la correlación de la petición (`FabricaSobres`) y lo escribe en `outbox_evento`
// dentro de la transacción de la finalización. El relevo del outbox lo envía a RabbitMQ (routing key
// `pacientes.atencion.finalizada`, declarada en `modulo.config.ts`); lo consumen M2-010, M3-004 y
// M4-007.
import { Inject, Injectable } from '@nestjs/common';
import {
  TIPO_EVENTO_ATENCION_FINALIZADA,
  type AtencionFinalizadaDatos,
} from '../../../../domain/model/clinica/atencion-finalizada';
import type { AtencionEventosPort } from '../../../../domain/ports/out/clinica/atencion-eventos.port';
import { OUTBOX_PORT, type OutboxPort } from '../../../../domain/ports/out/outbox.port';
import type { ContextoTransaccion } from '../../../../domain/ports/out/transaccion.port';
import { FabricaSobres } from './fabrica-sobres';

@Injectable()
export class AtencionEventosOutbox implements AtencionEventosPort {
  constructor(
    private readonly fabrica: FabricaSobres,
    @Inject(OUTBOX_PORT) private readonly outbox: OutboxPort,
  ) {}

  async atencionFinalizada(
    datos: AtencionFinalizadaDatos,
    ocurridoEn: Date,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const sobre = this.fabrica.crear(TIPO_EVENTO_ATENCION_FINALIZADA, datos, { ocurridoEn });
    await this.outbox.agregar(sobre, tx);
  }
}
