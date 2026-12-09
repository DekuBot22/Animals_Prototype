// Feature BASE
import { Logger } from '@nestjs/common';
import { ErrorDominio } from '../../../../src/domain/errors/error-dominio';
import type { SobreEvento } from '../../../../src/domain/model/shared/sobre-evento';
import { ProcesarEventoService } from '../../../../src/application/services/procesar-evento.service';
import type { ContextoTransaccion } from '../../../../src/domain/ports/out/transaccion.port';
import { ConsumidorBase } from '../../../../src/infrastructure/adapters/in/messaging/consumidor-base';
import { ContextoPeticionService } from '../../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import type { ConexionRabbit } from '../../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { MODULO_PRUEBA as MODULO } from '../../../support/modulo-prueba';
import { CanalFalso, mensajeFalso } from '../../../support/amqp-falso';
import { EventosProcesadosMemoria, TransaccionMemoria } from '../../../support/dobles';
import { sobreAtencionFinalizada } from '../../../support/sobres';

class ConsumidorDePrueba extends ConsumidorBase {
  protected readonly tipoEvento = 'ATENCION_FINALIZADA';
  efectos: Array<{ sobre: SobreEvento; clinicaEnContexto: string | null | undefined }> = [];
  comportamiento: () => Promise<void> = async () => undefined;

  protected async efecto(sobre: SobreEvento, _tx: ContextoTransaccion): Promise<void> {
    this.efectos.push({ sobre, clinicaEnContexto: this.contexto.obtenerOpcional()?.clinicaId });
    await this.comportamiento();
  }
}

function montar(tipoEvento = 'ATENCION_FINALIZADA') {
  const transaccion = new TransaccionMemoria();
  const eventos = new EventosProcesadosMemoria();
  transaccion.registrar(eventos);
  const procesador = new ProcesarEventoService(transaccion, eventos);
  const contexto = new ContextoPeticionService();
  const alConectar = jest.fn();
  const conexion = { estaDesactivada: () => false, alConectar } as unknown as ConexionRabbit;
  const consumidor = new ConsumidorDePrueba(conexion, procesador, contexto, MODULO);
  if (tipoEvento !== 'ATENCION_FINALIZADA')
    (consumidor as unknown as { tipoEvento: string }).tipoEvento = tipoEvento;
  return { consumidor, eventos, canal: new CanalFalso(), alConectar };
}

describe('ConsumidorBase', () => {
  it('al arrancar se suscribe a la cola de modulo.config.ts con prefetch y consume', async () => {
    const { consumidor, alConectar } = montar();
    await consumidor.onModuleInit();
    const canal = new CanalFalso();
    await alConectar.mock.calls[0][0](canal);
    expect(canal.prefetchValor).toBe(10);
    expect(canal.consumos[0].cola).toBe('agenda.atencion-finalizada');
  });

  it('falla al arrancar si el tipo de evento no está en colasConsumidas', async () => {
    const { consumidor } = montar('EVENTO_NO_DECLARADO');
    await expect(consumidor.onModuleInit()).rejects.toThrow('colasConsumidas');
  });

  it('PROCESADO: aplica el efecto con el contexto del sobre (clínica y correlación) y hace ack', async () => {
    const { consumidor, canal, eventos } = montar();
    const sobre = sobreAtencionFinalizada();
    const mensaje = mensajeFalso(sobre);

    await consumidor.manejarMensaje(canal as never, mensaje as never);

    expect(canal.acks).toEqual([mensaje]);
    expect(canal.publicaciones).toHaveLength(0);
    expect(consumidor.efectos[0].clinicaEnContexto).toBe(sobre.clinicaId);
    expect(eventos.estadoDe(sobre.eventoId)).toBe('PROCESADO');
  });

  it('duplicado: ack sin repetir el efecto', async () => {
    const { consumidor, canal } = montar();
    const mensaje = mensajeFalso(sobreAtencionFinalizada());
    await consumidor.manejarMensaje(canal as never, mensaje as never);
    await consumidor.manejarMensaje(canal as never, mensaje as never);
    expect(consumidor.efectos).toHaveLength(1);
    expect(canal.acks).toHaveLength(2);
  });

  it('falla transitoria: publica en <cola>.retry.30s con x-retry-count+1 y hace ack', async () => {
    const { consumidor, canal } = montar();
    consumidor.comportamiento = async () => {
      throw new Error('timeout de base de datos');
    };
    const mensaje = mensajeFalso(sobreAtencionFinalizada(), {
      'x-retry-count': 2,
      otra: 'cabecera',
    });

    await consumidor.manejarMensaje(canal as never, mensaje as never);

    expect(canal.publicaciones).toHaveLength(1);
    expect(canal.publicaciones[0]).toMatchObject({
      exchange: 'agenda.direct',
      routingKey: 'agenda.atencion-finalizada.retry.30s',
    });
    expect(canal.publicaciones[0].opciones).toMatchObject({
      persistent: true,
      headers: { 'x-retry-count': 3, otra: 'cabecera' },
    });
    expect(canal.publicaciones[0].contenido).toEqual(mensaje.content);
    expect(canal.acks).toEqual([mensaje]);
  });

  it('agotados los 5 reintentos: a <cola>.dlq como REVISION_MANUAL', async () => {
    const { consumidor, canal, eventos } = montar();
    consumidor.comportamiento = async () => {
      throw new Error('sigue caído');
    };
    const sobre = sobreAtencionFinalizada();
    await consumidor.manejarMensaje(
      canal as never,
      mensajeFalso(sobre, { 'x-retry-count': 5 }) as never,
    );

    expect(canal.publicaciones[0]).toMatchObject({
      exchange: 'agenda.direct',
      routingKey: 'agenda.atencion-finalizada.dlq',
    });
    expect(canal.publicaciones[0].opciones).toMatchObject({
      headers: {
        'x-estado': 'REVISION_MANUAL',
        'x-codigo-error': 'REINTENTOS_AGOTADOS',
        'x-motivo': 'sigue caído',
      },
    });
    expect(eventos.estadoDe(sobre.eventoId)).toBe('REVISION_MANUAL');
    expect(canal.acks).toHaveLength(1);
  });

  it('error de negocio: directo a la DLQ como RECHAZADO, sin reintentos', async () => {
    const { consumidor, canal, eventos } = montar();
    consumidor.comportamiento = async () => {
      throw new ErrorDominio('CITA_NO_ENCONTRADA', 404, 'No existe');
    };
    const sobre = sobreAtencionFinalizada();
    await consumidor.manejarMensaje(canal as never, mensajeFalso(sobre) as never);

    expect(canal.publicaciones).toHaveLength(1);
    expect(canal.publicaciones[0].routingKey).toBe('agenda.atencion-finalizada.dlq');
    expect(canal.publicaciones[0].opciones).toMatchObject({
      headers: { 'x-estado': 'RECHAZADO', 'x-codigo-error': 'CITA_NO_ENCONTRADA' },
    });
    expect(eventos.estadoDe(sobre.eventoId)).toBe('RECHAZADO');
  });

  it('mensaje que no es JSON: DLQ RECHAZADO con ack', async () => {
    const { consumidor, canal } = montar();
    await consumidor.manejarMensaje(canal as never, mensajeFalso('{roto') as never);
    expect(canal.publicaciones[0].routingKey).toBe('agenda.atencion-finalizada.dlq');
    expect(canal.acks).toHaveLength(1);
    expect(consumidor.efectos).toHaveLength(0);
  });

  it('x-retry-count basura se trata como 0', async () => {
    const { consumidor, canal } = montar();
    consumidor.comportamiento = async () => {
      throw new Error('x');
    };
    await consumidor.manejarMensaje(
      canal as never,
      mensajeFalso(sobreAtencionFinalizada(), { 'x-retry-count': 'abc' }) as never,
    );
    expect(canal.publicaciones[0].opciones).toMatchObject({ headers: { 'x-retry-count': 1 } });
  });

  it('si no logra ni reencolar (broker sin confirmar), devuelve el mensaje a la cola con nack', async () => {
    const { consumidor, canal } = montar();
    consumidor.comportamiento = async () => {
      throw new Error('x');
    };
    canal.confirmacion = 'nack';
    const mensaje = mensajeFalso(sobreAtencionFinalizada());
    await consumidor.manejarMensaje(canal as never, mensaje as never);
    expect(canal.acks).toHaveLength(0);
    expect(canal.nacks).toEqual([{ mensaje, requeue: true }]);
  });

  it('la cancelación del consumidor por el broker (mensaje nulo) se ignora', async () => {
    const { consumidor, canal } = montar();
    await consumidor.manejarMensaje(canal as never, null);
    expect(canal.acks).toHaveLength(0);
  });

  it.each(['ack', 'publish'] as const)(
    'avisa y continúa cuando %s y nack fallan por un canal cerrado',
    async (operacion) => {
      const { IllegalOperationError } = jest.requireActual<{
        IllegalOperationError: new (mensaje: string) => Error;
      }>('amqplib');
      const { consumidor, canal } = montar();
      const mensaje = mensajeFalso(sobreAtencionFinalizada());
      if (operacion === 'publish') {
        consumidor.comportamiento = async () => {
          throw new Error('timeout de base de datos');
        };
      }
      const advertir = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const canalCerrado = () => {
        throw new IllegalOperationError('Channel closed');
      };
      canal[operacion].mockImplementation(canalCerrado);
      canal.nack.mockImplementation(canalCerrado);

      try {
        await expect(
          consumidor.manejarMensaje(canal as never, mensaje as never),
        ).resolves.toBeUndefined();
        expect(canal[operacion]).toHaveBeenCalledTimes(1);
        expect(canal.nack).toHaveBeenCalledWith(mensaje, false, true);
        expect(advertir).toHaveBeenCalledWith(expect.stringContaining('Channel closed'));
      } finally {
        advertir.mockRestore();
      }
    },
  );
});
