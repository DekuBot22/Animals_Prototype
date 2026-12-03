// Feature M1-010
// Publica `VACUNA_APLICADA` por el outbox de la base: arma el sobre estándar con la clínica, la zona
// horaria y la correlación de la petición (`FabricaSobres`) y lo escribe en `outbox_evento` dentro de
// la transacción de la finalización. El relevo del outbox lo envía a RabbitMQ (routing key
// `pacientes.vacuna.aplicada`, declarada en `modulo.config.ts`); lo consume M2-016.
import { Inject, Injectable } from '@nestjs/common';
import {
  TIPO_EVENTO_VACUNA_APLICADA,
  type VacunaAplicadaDatos,
} from '../../../../domain/model/clinica/vacuna-aplicada';
import type { VacunaAplicadaEventosPort } from '../../../../domain/ports/out/clinica/vacuna-aplicada-eventos.port';
import { OUTBOX_PORT, type OutboxPort } from '../../../../domain/ports/out/outbox.port';
import type { ContextoTransaccion } from '../../../../domain/ports/out/transaccion.port';
import { FabricaSobres } from './fabrica-sobres';

@Injectable()
export class VacunaAplicadaEventosOutbox implements VacunaAplicadaEventosPort {
  constructor(
    private readonly fabrica: FabricaSobres,
    @Inject(OUTBOX_PORT) private readonly outbox: OutboxPort,
  ) {}

  async vacunaAplicada(
    datos: VacunaAplicadaDatos,
    ocurridoEn: Date,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const sobre = this.fabrica.crear(TIPO_EVENTO_VACUNA_APLICADA, datos, { ocurridoEn });
    await this.outbox.agregar(sobre, tx);
  }
}
