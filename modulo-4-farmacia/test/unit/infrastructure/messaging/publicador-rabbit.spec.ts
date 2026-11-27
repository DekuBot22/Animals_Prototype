// Feature BASE
import {
  BrokerNoDisponibleError,
  type ConexionRabbit,
} from '../../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import {
  PublicadorRabbit,
  publicarConfirmado,
} from '../../../../src/infrastructure/adapters/out/messaging/publicador-rabbit';
import { CanalFalso } from '../../../support/amqp-falso';
import { sobreAtencionFinalizada } from '../../../support/sobres';

function conexionCon(canal?: CanalFalso): ConexionRabbit {
  return {
    obtenerCanalPublicacion: () => {
      if (!canal) throw new BrokerNoDisponibleError();
      return canal;
    },
  } as unknown as ConexionRabbit;
}

describe('PublicadorRabbit (publisher confirms)', () => {
  it('publica el sobre persistente en veterinaria.events con su routing key y espera la confirmación', async () => {
    const canal = new CanalFalso();
    const sobre = sobreAtencionFinalizada();
    await new PublicadorRabbit(conexionCon(canal)).publicar('pacientes.atencion.finalizada', sobre);

    expect(canal.publicaciones).toHaveLength(1);
    const [p] = canal.publicaciones;
    expect(p.exchange).toBe('veterinaria.events');
    expect(p.routingKey).toBe('pacientes.atencion.finalizada');
    expect(JSON.parse(p.contenido.toString())).toEqual(sobre);
    expect(p.opciones).toMatchObject({
      persistent: true,
      contentType: 'application/json',
      messageId: sobre.eventoId,
      correlationId: sobre.correlacionId,
      type: 'ATENCION_FINALIZADA',
    });
  });

  it('rechaza si el broker responde nack', async () => {
    const canal = new CanalFalso();
    canal.confirmacion = 'nack';
    await expect(
      new PublicadorRabbit(conexionCon(canal)).publicar('x.y.z', sobreAtencionFinalizada()),
    ).rejects.toThrow('nack del broker');
  });

  it('rechaza sin conexión', async () => {
    await expect(
      new PublicadorRabbit(conexionCon()).publicar('x.y.z', sobreAtencionFinalizada()),
    ).rejects.toBeInstanceOf(BrokerNoDisponibleError);
  });

  it('rechaza por timeout si el broker nunca confirma', async () => {
    const canal = new CanalFalso();
    canal.confirmacion = 'silencio';
    await expect(publicarConfirmado(canal, 'e', 'k', Buffer.from('{}'), {}, 20)).rejects.toThrow(
      'no confirmó',
    );
  });

  it('rechaza si publish lanza (canal cerrado)', async () => {
    const canal = {
      publish: () => {
        throw new Error('Channel closed');
      },
    };
    await expect(publicarConfirmado(canal, 'e', 'k', Buffer.from('{}'), {})).rejects.toThrow(
      'Channel closed',
    );
  });
});
