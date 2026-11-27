// Feature BASE
// Publica con *publisher confirms*: la promesa se resuelve cuando RabbitMQ confirma el mensaje.
import { Injectable } from '@nestjs/common';
import type { ConfirmChannel, Options } from 'amqplib';
import type { SobreEvento } from '../../../../domain/model/shared/sobre-evento';
import type { PublicadorEventosPort } from '../../../../domain/ports/out/publicador-eventos.port';
import { ConexionRabbit } from './conexion-rabbit';
import { EXCHANGE_EVENTOS } from './topologia';

export const TIMEOUT_CONFIRMACION_MS = 5_000;

/** Publica en un exchange y espera la confirmación del broker (o falla por timeout). */
export function publicarConfirmado(
  canal: Pick<ConfirmChannel, 'publish'>,
  exchange: string,
  routingKey: string,
  contenido: Buffer,
  opciones: Options.Publish,
  timeoutMs = TIMEOUT_CONFIRMACION_MS,
): Promise<void> {
  return new Promise<void>((resolver, rechazar) => {
    const temporizador = setTimeout(
      () => rechazar(new Error(`RabbitMQ no confirmó el mensaje en ${timeoutMs} ms`)),
      timeoutMs,
    );
    try {
      canal.publish(exchange, routingKey, contenido, opciones, (error) => {
        clearTimeout(temporizador);
        if (error) rechazar(error instanceof Error ? error : new Error(String(error)));
        else resolver();
      });
    } catch (error) {
      clearTimeout(temporizador);
      rechazar(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

@Injectable()
export class PublicadorRabbit implements PublicadorEventosPort {
  constructor(private readonly conexion: ConexionRabbit) {}

  async publicar(routingKey: string, sobre: SobreEvento): Promise<void> {
    const canal = this.conexion.obtenerCanalPublicacion();
    await publicarConfirmado(
      canal,
      EXCHANGE_EVENTOS,
      routingKey,
      Buffer.from(JSON.stringify(sobre)),
      {
        persistent: true,
        contentType: 'application/json',
        messageId: sobre.eventoId,
        correlationId: sobre.correlacionId,
        type: sobre.tipoEvento,
        appId: sobre.moduloOrigen,
      },
    );
  }
}
