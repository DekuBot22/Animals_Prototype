// Feature M2-011
import { Test } from '@nestjs/testing';
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { ProcesarEventoService } from '../../src/application/services/procesar-evento.service';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { MascotaInactivadaConsumer } from '../../src/infrastructure/adapters/in/messaging/citas/mascota-inactivada.consumer';
import { ConexionRabbit } from '../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { declararTopologia } from '../../src/infrastructure/adapters/out/messaging/topologia';
import { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { CanalFalso, mensajeFalso } from '../support/amqp-falso';
import { EventosProcesadosMemoria, TransaccionMemoria } from '../support/dobles';
import { ejemploMascotaInactivada as ejemplo } from '../support/mascota-inactivada';

const cola = 'agenda.mascota-inactivada';

function preparar() {
  const eventos = new EventosProcesadosMemoria();
  const transaccion = new TransaccionMemoria();
  transaccion.registrar(eventos);
  const cancelar = jest.fn().mockResolvedValue(undefined);
  const consumidor = new MascotaInactivadaConsumer(
    {} as ConexionRabbit,
    new ProcesarEventoService(transaccion, eventos),
    new ContextoPeticionService(),
    { cancelar },
  );
  return {
    eventos,
    cancelar,
    async entregar(sobre: unknown) {
      const canal = new CanalFalso();
      const mensaje = mensajeFalso(sobre);
      await consumidor.manejarMensaje(
        canal as unknown as ConfirmChannel,
        mensaje as unknown as ConsumeMessage,
      );
      expect(canal.acks).toEqual([mensaje]);
      expect(canal.nacks).toHaveLength(0);
      return canal.publicaciones;
    },
  };
}

describe('MASCOTA_INACTIVADA (contrato de M2-011)', () => {
  it('procesa el ejemplo del contrato común', async () => {
    const { eventos, cancelar, entregar } = preparar();
    expect(await entregar(ejemplo)).toEqual([]);
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('PROCESADO');
    expect(cancelar).toHaveBeenCalledWith(
      {
        clinicaId: ejemplo.clinicaId,
        mascotaId: ejemplo.datos.mascotaId,
        motivo: 'FALLECIMIENTO',
        fecha: '2026-12-04',
        registradaEn: new Date('2026-12-05T14:00:00Z'),
        eventoId: ejemplo.eventoId,
      },
      expect.anything(),
    );
  });

  it.each([
    ['sin clinicaId', { ...ejemplo, clinicaId: undefined }],
    ['mascotaId inválido', { ...ejemplo, datos: { ...ejemplo.datos, mascotaId: 'Luna' } }],
    ['nombre vacío', { ...ejemplo, datos: { ...ejemplo.datos, nombre: '   ' } }],
    [
      'motivo distinto de FALLECIMIENTO',
      { ...ejemplo, datos: { ...ejemplo.datos, motivo: 'OTRO' } },
    ],
    ['fecha inexistente', { ...ejemplo, datos: { ...ejemplo.datos, fecha: '2026-02-30' } }],
    [
      'fecha sin el formato requerido',
      { ...ejemplo, datos: { ...ejemplo.datos, fecha: '04/12/2026' } },
    ],
    [
      'registradaEn sin hora',
      { ...ejemplo, datos: { ...ejemplo.datos, registradaEn: '2026-12-05' } },
    ],
    [
      'registradaEn sin offset',
      { ...ejemplo, datos: { ...ejemplo.datos, registradaEn: '2026-12-05T14:00:00' } },
    ],
    ['módulo de origen incorrecto', { ...ejemplo, moduloOrigen: 'AGENDA' }],
    ['versión incorrecta', { ...ejemplo, version: 2 }],
  ])('rechaza y manda a la DLQ sin reintentos el sobre %s', async (_caso, sobre) => {
    const { eventos, cancelar, entregar } = preparar();
    const publicaciones = await entregar(sobre);
    expect(publicaciones).toHaveLength(1);
    expect(publicaciones[0]).toMatchObject({
      exchange: 'agenda.direct',
      routingKey: `${cola}.dlq`,
      opciones: {
        headers: {
          'x-estado': 'RECHAZADO',
          'x-codigo-error': sobre.clinicaId ? 'SOBRE_EVENTO_INVALIDO' : 'SOBRE_INVALIDO',
        },
      },
    });
    expect(publicaciones[0].opciones.headers).not.toHaveProperty('x-retry-count');
    expect(eventos.estadoDe(ejemplo.eventoId)).toBe('RECHAZADO');
    expect(cancelar).not.toHaveBeenCalled();
  });

  it('declara las tres colas, su routing y el regreso del reintento a los 30 s', async () => {
    const canal = new CanalFalso();
    await declararTopologia(canal, MODULO);
    expect(canal.assertQueue).toHaveBeenCalledWith(cola, {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': 'agenda.direct',
        'x-dead-letter-routing-key': `${cola}.dlq`,
      },
    });
    expect(canal.assertQueue).toHaveBeenCalledWith(`${cola}.retry.30s`, {
      durable: true,
      arguments: {
        'x-message-ttl': 30_000,
        'x-dead-letter-exchange': 'agenda.direct',
        'x-dead-letter-routing-key': cola,
      },
    });
    expect(canal.assertQueue).toHaveBeenCalledWith(`${cola}.dlq`, { durable: true });
    expect(
      canal.bindQueue.mock.calls.filter(
        ([nombre, exchange]) => nombre === cola && exchange === 'veterinaria.events',
      ),
    ).toEqual([[cola, 'veterinaria.events', 'pacientes.mascota.inactivada']]);
    for (const nombre of [cola, `${cola}.retry.30s`, `${cola}.dlq`]) {
      expect(canal.bindQueue).toHaveBeenCalledWith(nombre, 'agenda.direct', nombre);
    }
  });

  it('resuelve MascotaInactivadaConsumer desde AppModule con RabbitMQ desactivado', async () => {
    const entorno = jest.replaceProperty(process, 'env', {
      ...process.env,
      DATABASE_URL: 'postgresql://u:p@localhost:5432/agenda',
      RABBITMQ_URL: '',
      PLATAFORMA_PUBLIC_KEY_PEM: '',
      PLATAFORMA_JWKS_URL: 'http://localhost:9/jwks',
      PLATAFORMA_BASE_URL: 'http://localhost:9',
      PACIENTES_BASE_URL: 'http://localhost:9',
    });
    try {
      const { AppModule } = await import('../../src/app.module');
      const modulo = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PrismaService)
        .useValue({})
        .compile();
      try {
        expect(modulo.get(ConexionRabbit).estaDesactivada()).toBe(true);
        const consumidor = modulo.get(MascotaInactivadaConsumer);
        expect(consumidor.configuracionCola).toMatchObject({ cola, feature: 'M2-011' });
        await consumidor.onModuleInit();
      } finally {
        await modulo.close();
      }
    } finally {
      entorno.restore();
    }
  });
});
