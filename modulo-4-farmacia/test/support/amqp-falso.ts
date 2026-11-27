// Feature BASE
// Dobles de amqplib: conexión y canal de confirmación en memoria.
import { EventEmitter } from 'node:events';

export interface PublicacionFalsa {
  exchange: string;
  routingKey: string;
  contenido: Buffer;
  opciones: Record<string, unknown>;
}

export class CanalFalso extends EventEmitter {
  asserts: Array<[string, string, unknown?]> = [];
  enlaces: Array<[string, string, string]> = [];
  publicaciones: PublicacionFalsa[] = [];
  acks: unknown[] = [];
  nacks: Array<{ mensaje: unknown; requeue: boolean }> = [];
  consumos: Array<{ cola: string; manejador: (mensaje: unknown) => void }> = [];
  prefetchValor?: number;
  /** `'ok'` confirma, `'nack'` rechaza, `'silencio'` nunca responde. */
  confirmacion: 'ok' | 'nack' | 'silencio' = 'ok';
  cerrado = false;

  assertExchange = jest.fn(
    async (nombre: string, tipo: string) => void this.asserts.push(['exchange', nombre, tipo]),
  );
  assertQueue = jest.fn(
    async (nombre: string, opciones?: unknown) =>
      void this.asserts.push(['queue', nombre, opciones]),
  );
  bindQueue = jest.fn(
    async (cola: string, exchange: string, clave: string) =>
      void this.enlaces.push([cola, exchange, clave]),
  );
  prefetch = jest.fn(async (n: number) => void (this.prefetchValor = n));
  consume = jest.fn(async (cola: string, manejador: (mensaje: unknown) => void) => {
    this.consumos.push({ cola, manejador });
    return { consumerTag: 'tag' };
  });
  ack = jest.fn((mensaje: unknown) => void this.acks.push(mensaje));
  nack = jest.fn(
    (mensaje: unknown, _todos?: boolean, requeue?: boolean) =>
      void this.nacks.push({ mensaje, requeue: requeue ?? true }),
  );

  publish = jest.fn(
    (
      exchange: string,
      routingKey: string,
      contenido: Buffer,
      opciones: Record<string, unknown>,
      cb?: (error: Error | null) => void,
    ) => {
      this.publicaciones.push({ exchange, routingKey, contenido, opciones });
      if (this.confirmacion === 'ok') queueMicrotask(() => cb?.(null));
      else if (this.confirmacion === 'nack')
        queueMicrotask(() => cb?.(new Error('nack del broker')));
      return true;
    },
  );
}

export class ConexionFalsa extends EventEmitter {
  canales: CanalFalso[] = [];
  cerrada = false;
  createConfirmChannel = jest.fn(async () => {
    const canal = new CanalFalso();
    this.canales.push(canal);
    return canal;
  });
  close = jest.fn(async () => {
    this.cerrada = true;
  });
  /** Simula que el broker cortó la conexión. */
  caer(): void {
    this.cerrada = true;
    this.emit('close');
  }
}

export function mensajeFalso(contenido: unknown, headers: Record<string, unknown> = {}) {
  return {
    content: Buffer.from(typeof contenido === 'string' ? contenido : JSON.stringify(contenido)),
    fields: {},
    properties: {
      headers,
      contentType: 'application/json',
      messageId: 'm-1',
      correlationId: 'c-1',
      type: 'T',
      appId: 'PACIENTES',
    },
  };
}
