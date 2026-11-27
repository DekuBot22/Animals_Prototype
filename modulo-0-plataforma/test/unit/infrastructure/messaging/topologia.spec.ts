// Feature BASE
import { MODULO_PRUEBA as MODULO } from '../../../support/modulo-prueba';
import {
  declararTopologia,
  exchangeDirecto,
  nombresDeCola,
  type CanalTopologia,
} from '../../../../src/infrastructure/adapters/out/messaging/topologia';

function canalGrabador() {
  const exchanges: Array<{ nombre: string; tipo: string; opciones: unknown }> = [];
  const colas = new Map<string, Record<string, unknown>>();
  const enlaces: Array<[string, string, string]> = [];
  const canal: CanalTopologia = {
    assertExchange: async (nombre, tipo, opciones) =>
      void exchanges.push({ nombre, tipo, opciones }),
    assertQueue: async (nombre, opciones) => void colas.set(nombre, opciones ?? {}),
    bindQueue: async (cola, exchange, clave) => void enlaces.push([cola, exchange, clave]),
  };
  return { canal, exchanges, colas, enlaces };
}

describe('topología de RabbitMQ desde modulo.config.ts', () => {
  it('declara veterinaria.events (topic, durable) y <servicio>.direct', async () => {
    const { canal, exchanges } = canalGrabador();
    await declararTopologia(canal, MODULO);
    expect(exchanges).toEqual([
      { nombre: 'veterinaria.events', tipo: 'topic', opciones: { durable: true } },
      { nombre: 'agenda.direct', tipo: 'direct', opciones: { durable: true } },
    ]);
    expect(exchangeDirecto(MODULO)).toBe('agenda.direct');
  });

  it('por cada cola consumida crea la principal, .retry.30s (TTL 30 000 ms → principal) y .dlq', async () => {
    const { canal, colas } = canalGrabador();
    await declararTopologia(canal, MODULO);

    expect([...colas.keys()].sort()).toEqual(
      MODULO.colasConsumidas
        .flatMap((c) => [c.cola, `${c.cola}.retry.30s`, `${c.cola}.dlq`])
        .sort(),
    );
    expect(colas.get('agenda.atencion-finalizada.retry.30s')).toEqual({
      durable: true,
      arguments: {
        'x-message-ttl': 30000,
        'x-dead-letter-exchange': 'agenda.direct',
        'x-dead-letter-routing-key': 'agenda.atencion-finalizada',
      },
    });
    expect(colas.get('agenda.atencion-finalizada')).toEqual({
      durable: true,
      arguments: {
        'x-dead-letter-exchange': 'agenda.direct',
        'x-dead-letter-routing-key': 'agenda.atencion-finalizada.dlq',
      },
    });
    expect(colas.get('agenda.atencion-finalizada.dlq')).toEqual({ durable: true });
  });

  it('enlaza la cola principal solo a su routing key del exchange común y al directo', async () => {
    const { canal, enlaces } = canalGrabador();
    await declararTopologia(canal, MODULO);
    expect(enlaces).toContainEqual([
      'agenda.atencion-finalizada',
      'veterinaria.events',
      'pacientes.atencion.finalizada',
    ]);
    expect(enlaces).toContainEqual([
      'agenda.atencion-finalizada',
      'agenda.direct',
      'agenda.atencion-finalizada',
    ]);
    expect(enlaces).toContainEqual([
      'agenda.atencion-finalizada.retry.30s',
      'agenda.direct',
      'agenda.atencion-finalizada.retry.30s',
    ]);
    expect(enlaces).toContainEqual([
      'agenda.atencion-finalizada.dlq',
      'agenda.direct',
      'agenda.atencion-finalizada.dlq',
    ]);
    expect(enlaces.filter(([, exchange]) => exchange === 'veterinaria.events')).toHaveLength(
      MODULO.colasConsumidas.length,
    );
  });

  it('un servicio que no consume solo declara los dos exchanges', async () => {
    const { canal, exchanges, colas } = canalGrabador();
    await declararTopologia(canal, { servicio: 'plataforma', colasConsumidas: [] });
    expect(exchanges.map((e) => e.nombre)).toEqual(['veterinaria.events', 'plataforma.direct']);
    expect(colas.size).toBe(0);
  });

  it('nombresDeCola', () => {
    expect(nombresDeCola('farmacia.receta-emitida')).toEqual({
      principal: 'farmacia.receta-emitida',
      reintento: 'farmacia.receta-emitida.retry.30s',
      dlq: 'farmacia.receta-emitida.dlq',
    });
  });
});
