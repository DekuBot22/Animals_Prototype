// Feature BASE
// Feature M4-007
// Integración con RabbitMQ REAL (TEST_RABBITMQ_URL): topología declarada desde modulo.config.ts,
// publicación con confirmación, consumo con ack manual, reintento a .retry.30s y DLQ.
import { connect, type ChannelModel, type ConfirmChannel } from 'amqplib';
import { ProcesarEventoService } from '../../../src/application/services/procesar-evento.service';
import { ErrorDominio } from '../../../src/domain/errors/error-dominio';
import type { SobreEvento } from '../../../src/domain/model/shared/sobre-evento';
import { ConsumidorBase } from '../../../src/infrastructure/adapters/in/messaging/consumidor-base';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import {
  ConexionRabbit,
  fabricaAmqpReal,
} from '../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { PublicadorRabbit } from '../../../src/infrastructure/adapters/out/messaging/publicador-rabbit';
import { nombresDeCola } from '../../../src/infrastructure/adapters/out/messaging/topologia';
import type { Entorno } from '../../../src/infrastructure/config/entorno';
import { MODULO_PRUEBA as MODULO } from '../../support/modulo-prueba';
import { EventosProcesadosMemoria, TransaccionMemoria } from '../../support/dobles';
import { describeConRabbit, TEST_RABBITMQ_URL } from '../../support/integracion';
import { sobreAtencionFinalizada } from '../../support/sobres';

const COLA = 'agenda.atencion-finalizada';
const nombres = nombresDeCola(COLA);
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function hasta(condicion: () => boolean | Promise<boolean>, ms = 5000): Promise<void> {
  const limite = Date.now() + ms;
  while (!(await condicion())) {
    if (Date.now() > limite) throw new Error('la condición no se cumplió a tiempo');
    await esperar(25);
  }
}

class ConsumidorReal extends ConsumidorBase {
  protected readonly tipoEvento = 'ATENCION_FINALIZADA';
  recibidos: SobreEvento[] = [];
  falla: Error | null = null;
  protected async efecto(sobre: SobreEvento): Promise<void> {
    if (this.falla) throw this.falla;
    this.recibidos.push(sobre);
  }
}

describeConRabbit('RabbitMQ: topología, publicación y consumo', () => {
  const entorno: Entorno = {
    puerto: 3002,
    databaseUrl: 'postgresql://x',
    rabbitmqUrl: TEST_RABBITMQ_URL,
    corsOrigenes: [],
    clientes: [],
  };
  let conexion: ConexionRabbit;
  let admin: ChannelModel;
  let canalAdmin: ConfirmChannel;
  let cancelarConsumo: (() => Promise<unknown>) | undefined;
  const entregas: Promise<void>[] = [];
  const erroresDeConsumo: unknown[] = [];
  // Un solo consumidor para toda la suite: varios sobre la misma cola se repartirían los mensajes.
  let consumidor: ConsumidorReal;
  const eventos = new EventosProcesadosMemoria();

  beforeAll(async () => {
    conexion = new ConexionRabbit(
      entorno,
      fabricaAmqpReal,
      { esperaInicialMs: 50, esperaMaximaMs: 500 },
      MODULO,
    );
    conexion.onModuleInit();
    await hasta(() => conexion.estaConectada());
    admin = await connect(TEST_RABBITMQ_URL);
    canalAdmin = await admin.createConfirmChannel();
    const transaccion = new TransaccionMemoria();
    transaccion.registrar(eventos);
    consumidor = new ConsumidorReal(
      conexion,
      new ProcesarEventoService(transaccion, eventos),
      new ContextoPeticionService(),
      MODULO,
    );
    const canalConsumo = await conexion.crearCanal();
    await canalConsumo.prefetch(10);
    const { consumerTag } = await canalConsumo.consume(
      consumidor.configuracionCola.cola,
      (mensaje) => {
        entregas.push(
          consumidor.manejarMensaje(canalConsumo, mensaje).catch((error: unknown) => {
            erroresDeConsumo.push(error);
          }),
        );
      },
    );
    cancelarConsumo = () => canalConsumo.cancel(consumerTag);
  });

  beforeEach(async () => {
    consumidor.recibidos = [];
    consumidor.falla = null;
    for (const cola of [nombres.principal, nombres.reintento, nombres.dlq])
      await canalAdmin.purgeQueue(cola);
  });

  afterAll(async () => {
    try {
      await cancelarConsumo?.();
      await Promise.all(entregas);
      expect(erroresDeConsumo).toEqual([]);
    } finally {
      await conexion.onModuleDestroy();
      await canalAdmin?.close();
      await admin?.close();
    }
  });

  it('declara el exchange común, el directo y las tres colas de cada evento consumido', async () => {
    await canalAdmin.checkExchange('veterinaria.events');
    await canalAdmin.checkExchange('agenda.direct');
    for (const consumida of MODULO.colasConsumidas) {
      const n = nombresDeCola(consumida.cola);
      for (const cola of [n.principal, n.reintento, n.dlq]) await canalAdmin.checkQueue(cola);
    }
  });

  it('un evento publicado con la routing key de otro servicio llega a su cola enlazada (y no a las demás)', async () => {
    // Cola temporal enlazada igual que la principal, para inspeccionar el mensaje sin competir con el consumidor.
    const { queue } = await canalAdmin.assertQueue('', { exclusive: true });
    await canalAdmin.bindQueue(queue, 'veterinaria.events', 'pacientes.atencion.finalizada');
    const sobre = sobreAtencionFinalizada();

    await new PublicadorRabbit(conexion).publicar('pacientes.atencion.finalizada', sobre);

    await hasta(async () => (await canalAdmin.checkQueue(queue)).messageCount === 1);
    const mensaje = await canalAdmin.get(queue, { noAck: true });
    expect(mensaje && JSON.parse(mensaje.content.toString())).toEqual(sobre);
    expect(mensaje && mensaje.properties).toMatchObject({
      deliveryMode: 2,
      messageId: sobre.eventoId,
      type: 'ATENCION_FINALIZADA',
    });
    await hasta(() => consumidor.recibidos.length === 1);
    expect((await canalAdmin.checkQueue('agenda.mascota-inactivada')).messageCount).toBe(0);
  });

  it('el consumidor aplica el efecto una vez, hace ack y la cola queda vacía', async () => {
    const sobre = sobreAtencionFinalizada();
    await new PublicadorRabbit(conexion).publicar('pacientes.atencion.finalizada', sobre);
    await new PublicadorRabbit(conexion).publicar('pacientes.atencion.finalizada', sobre); // entrega repetida
    await hasta(() => eventos.estadoDe(sobre.eventoId) === 'PROCESADO');
    await esperar(200);
    expect(consumidor.recibidos).toHaveLength(1);
    await hasta(async () => (await canalAdmin.checkQueue(COLA)).messageCount === 0);
  });

  it('una falla transitoria va a .retry.30s con x-retry-count=1; un error de negocio, directo a .dlq', async () => {
    consumidor.falla = new Error('PostgreSQL caído');
    await new PublicadorRabbit(conexion).publicar(
      'pacientes.atencion.finalizada',
      sobreAtencionFinalizada(),
    );
    await hasta(async () => (await canalAdmin.checkQueue(nombres.reintento)).messageCount === 1);
    const reintento = await canalAdmin.get(nombres.reintento, { noAck: true });
    expect(reintento && reintento.properties.headers?.['x-retry-count']).toBe(1);

    consumidor.falla = new ErrorDominio('CITA_NO_ENCONTRADA', 404, 'No existe la cita');
    await new PublicadorRabbit(conexion).publicar(
      'pacientes.atencion.finalizada',
      sobreAtencionFinalizada(),
    );
    await hasta(async () => (await canalAdmin.checkQueue(nombres.dlq)).messageCount === 1);
    const dlq = await canalAdmin.get(nombres.dlq, { noAck: true });
    expect(dlq && dlq.properties.headers).toMatchObject({
      'x-estado': 'RECHAZADO',
      'x-codigo-error': 'CITA_NO_ENCONTRADA',
    });
  });

  it('la cola .retry.30s tiene TTL de 30 000 ms y devuelve a la principal (se verifica por su declaración)', async () => {
    // Re-declarar con otros argumentos fallaría con PRECONDITION_FAILED: si la topología es la esperada, pasa.
    const canal = await admin.createChannel();
    await expect(
      canal.assertQueue(nombres.reintento, {
        durable: true,
        arguments: {
          'x-message-ttl': 30000,
          'x-dead-letter-exchange': 'agenda.direct',
          'x-dead-letter-routing-key': COLA,
        },
      }),
    ).resolves.toBeDefined();
    await canal.close();
  });

  it('un mensaje que no es JSON se rechaza a la DLQ y se hace ack (no se queda en la cola principal)', async () => {
    canalAdmin.publish('veterinaria.events', 'pacientes.atencion.finalizada', Buffer.from('{roto'));
    await canalAdmin.waitForConfirms();
    await hasta(async () => (await canalAdmin.checkQueue(nombres.dlq)).messageCount === 1);
    expect((await canalAdmin.checkQueue(COLA)).messageCount).toBe(0);
  });
});
