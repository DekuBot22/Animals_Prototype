// Feature BASE
// Outbox: `outbox_evento` (SQL crudo). `agregar` escribe en la transacción del cambio de negocio;
// el relevo toma los pendientes con `FOR UPDATE SKIP LOCKED`.
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { SobreEventoInvalidoError } from '../../../../domain/errors/error-dominio';
import type { SobreEvento } from '../../../../domain/model/shared/sobre-evento';
import type { OutboxPort, RegistroOutbox } from '../../../../domain/ports/out/outbox.port';
import type { ContextoTransaccion } from '../../../../domain/ports/out/transaccion.port';
import { MODULO } from '../../../config/modulo.config';
import type { ConfiguracionModulo } from '../../../config/modulo.config.tipos';
import { clienteDe } from '../persistence/transaccion-prisma.adapter';

export const CONFIGURACION_MODULO = Symbol('CONFIGURACION_MODULO');

interface FilaOutbox {
  id: string;
  eventoId: string;
  tipoEvento: string;
  routingKey: string;
  sobre: SobreEvento;
  intentos: number;
}

@Injectable()
export class OutboxRepository implements OutboxPort {
  constructor(
    @Inject(CONFIGURACION_MODULO) private readonly modulo: ConfiguracionModulo = MODULO,
  ) {}

  async agregar(sobre: SobreEvento, tx: ContextoTransaccion): Promise<void> {
    const declarado = this.modulo.eventosPublicados.find((e) => e.tipoEvento === sobre.tipoEvento);
    if (!declarado) {
      throw new SobreEventoInvalidoError(
        `El servicio ${this.modulo.servicio} no declara que publique ${sobre.tipoEvento}`,
      );
    }
    await clienteDe(tx).$executeRaw`
      INSERT INTO outbox_evento (id, evento_id, tipo_evento, routing_key, sobre)
      VALUES (${randomUUID()}::uuid, ${sobre.eventoId}::uuid, ${sobre.tipoEvento},
              ${declarado.routingKey}, ${JSON.stringify(sobre)}::jsonb)`;
  }

  async tomarPendientes(limite: number, tx: ContextoTransaccion): Promise<RegistroOutbox[]> {
    const filas = await clienteDe(tx).$queryRaw<FilaOutbox[]>`
      SELECT id::text AS "id", evento_id::text AS "eventoId", tipo_evento AS "tipoEvento",
             routing_key AS "routingKey", sobre, intentos
      FROM outbox_evento
      WHERE publicado_en IS NULL
      ORDER BY creado_en, id
      LIMIT ${limite}
      FOR UPDATE SKIP LOCKED`;
    return filas.map((f) => ({ ...f, intentos: Number(f.intentos) }));
  }

  async marcarPublicado(id: string, tx: ContextoTransaccion): Promise<void> {
    await clienteDe(tx).$executeRaw`
      UPDATE outbox_evento
      SET publicado_en = now(), intentos = intentos + 1, ultimo_error = NULL
      WHERE id = ${id}::uuid`;
  }

  async registrarFallo(id: string, error: string, tx: ContextoTransaccion): Promise<void> {
    await clienteDe(tx).$executeRaw`
      UPDATE outbox_evento
      SET intentos = intentos + 1, ultimo_error = ${error}
      WHERE id = ${id}::uuid`;
  }
}
