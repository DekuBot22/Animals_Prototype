// Feature BASE
// Topología de RabbitMQ declarada desde `modulo.config.ts` (idempotente: el orden de arranque de
// los servicios no importa).
//   veterinaria.events (topic, durable)  exchange común; se publica con `<servicio>.<entidad>.<hecho>`
//   <servicio>.direct  (direct, durable) reintentos y DLQ de este servicio
//   por cada cola consumida `<cola>`:
//     <cola>            enlazada a veterinaria.events (routingKey del evento) y a <servicio>.direct (`<cola>`);
//                       lo rechazado sin reencolar (nack) cae a `<cola>.dlq`
//     <cola>.retry.30s  TTL 30 000 ms; al vencer vuelve a `<cola>` por <servicio>.direct
//     <cola>.dlq        revisión manual
import type { ConfiguracionModulo } from '../../../config/modulo.config.tipos';

export const EXCHANGE_EVENTOS = 'veterinaria.events';
export const TTL_REINTENTO_MS = 30_000;
export const CABECERA_REINTENTOS = 'x-retry-count';

export function exchangeDirecto(modulo: Pick<ConfiguracionModulo, 'servicio'>): string {
  return `${modulo.servicio}.direct`;
}

export function nombresDeCola(cola: string): { principal: string; reintento: string; dlq: string } {
  return { principal: cola, reintento: `${cola}.retry.30s`, dlq: `${cola}.dlq` };
}

/** Lo mínimo de un canal amqplib que usa la topología (permite probarla con un doble). */
export interface CanalTopologia {
  assertExchange(
    exchange: string,
    tipo: string,
    opciones?: Record<string, unknown>,
  ): Promise<unknown>;
  assertQueue(cola: string, opciones?: Record<string, unknown>): Promise<unknown>;
  bindQueue(cola: string, exchange: string, routingKey: string): Promise<unknown>;
}

export async function declararTopologia(
  canal: CanalTopologia,
  modulo: Pick<ConfiguracionModulo, 'servicio' | 'colasConsumidas'>,
): Promise<void> {
  const directo = exchangeDirecto(modulo);
  await canal.assertExchange(EXCHANGE_EVENTOS, 'topic', { durable: true });
  await canal.assertExchange(directo, 'direct', { durable: true });

  for (const consumida of modulo.colasConsumidas) {
    const { principal, reintento, dlq } = nombresDeCola(consumida.cola);

    await canal.assertQueue(dlq, { durable: true });
    await canal.bindQueue(dlq, directo, dlq);

    await canal.assertQueue(reintento, {
      durable: true,
      arguments: {
        'x-message-ttl': TTL_REINTENTO_MS,
        'x-dead-letter-exchange': directo,
        'x-dead-letter-routing-key': principal,
      },
    });
    await canal.bindQueue(reintento, directo, reintento);

    await canal.assertQueue(principal, {
      durable: true,
      arguments: { 'x-dead-letter-exchange': directo, 'x-dead-letter-routing-key': dlq },
    });
    await canal.bindQueue(principal, EXCHANGE_EVENTOS, consumida.routingKey);
    await canal.bindQueue(principal, directo, principal);
  }
}
