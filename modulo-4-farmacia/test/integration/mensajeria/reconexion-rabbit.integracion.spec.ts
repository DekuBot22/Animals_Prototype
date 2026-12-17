// Feature BASE
import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';
import { connect, type ChannelModel } from 'amqplib';
import { RelevoOutboxService } from '../../../src/application/services/relevo-outbox.service';
import { ConexionRabbit } from '../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { OutboxRepository } from '../../../src/infrastructure/adapters/out/messaging/outbox.repository';
import { PublicadorRabbit } from '../../../src/infrastructure/adapters/out/messaging/publicador-rabbit';
import { nombresDeCola } from '../../../src/infrastructure/adapters/out/messaging/topologia';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { MODULO } from '../../../src/infrastructure/config/modulo.config';
import { usaOutbox } from '../../../src/infrastructure/config/modulo.utilidades';
import { describeConRabbit, TEST_DATABASE_URL, TEST_RABBITMQ_URL } from '../../support/integracion';
import { MODULO_PRUEBA } from '../../support/modulo-prueba';
import { sobreAtencionFinalizada } from '../../support/sobres';

async function hasta(condicion: () => boolean | Promise<boolean>, motivo: string) {
  const limite = performance.now() + 15_000;
  while (!(await condicion())) {
    if (performance.now() >= limite) throw new Error(motivo);
    await esperar(100);
  }
}

interface ConexionGestion {
  name: string;
  client_properties: { connection_name?: string };
}

async function cerrarDesdeServidor(nombre: string) {
  const url = new URL(TEST_RABBITMQ_URL);
  const credenciales = decodeURIComponent(url.username) + ':' + decodeURIComponent(url.password);
  const api = `http://${url.hostname}:15672/api/connections`;
  const headers = { Authorization: 'Basic ' + Buffer.from(credenciales).toString('base64') };
  await hasta(async () => {
    const lista = await fetch(api, { headers, signal: AbortSignal.timeout(3000) });
    if (!lista.ok) throw new Error(`Consulta de conexiones: HTTP ${lista.status}`);
    const conexiones = (await lista.json()) as ConexionGestion[];
    const propia = conexiones.find((c) => c.client_properties.connection_name === nombre);
    if (!propia) return false;
    const cierre = await fetch(api + '/' + encodeURIComponent(propia.name), {
      method: 'DELETE',
      headers,
      signal: AbortSignal.timeout(3000),
    });
    if (!cierre.ok) throw new Error(`Cierre de conexión: HTTP ${cierre.status}`);
    return true;
  }, 'La API de gestión no encontró la conexión de prueba');
}

describeConRabbit('Reconexión tras el cierre de la conexión por RabbitMQ', () => {
  // Una clave y una cola propias evitan publicar en las colas de negocio.
  const cola = 'pruebas.reconexion.' + randomUUID();
  const evento = { tipoEvento: 'ATENCION_FINALIZADA', routingKey: cola };
  const modulo = {
    ...MODULO_PRUEBA,
    eventosPublicados: [evento],
    colasConsumidas: [{ ...evento, cola, feature: 'BASE' }],
  };
  let conexion: ConexionRabbit;
  let admin: ChannelModel;
  let publicador: PublicadorRabbit;

  beforeAll(async () => {
    admin = await connect(TEST_RABBITMQ_URL);
    const nombre = 'reconexion-' + randomUUID();
    conexion = new ConexionRabbit(
      {
        puerto: modulo.puerto,
        databaseUrl: TEST_DATABASE_URL,
        rabbitmqUrl: TEST_RABBITMQ_URL,
        clientes: [],
        corsOrigenes: [],
      },
      (url) => connect(url, { clientProperties: { connection_name: nombre } }),
      { esperaInicialMs: 100, esperaMaximaMs: 500 },
      modulo,
    );
    publicador = new PublicadorRabbit(conexion);
    conexion.onModuleInit();
    await hasta(() => conexion.estaConectada(), 'Sin conexión inicial');
    const inicial = conexion.obtenerCanalPublicacion();
    await inicial.checkQueue(cola);
    // Si no vuelve a declarar la topología, faltarán la cola y sus enlaces.
    await inicial.deleteQueue(cola);
    await cerrarDesdeServidor(nombre);
    await hasta(
      () => conexion.estaConectada() && conexion.obtenerCanalPublicacion() !== inicial,
      'No hubo reconexión',
    );
    await conexion.obtenerCanalPublicacion().checkQueue(cola);
  }, 60_000);

  afterAll(async () => {
    await conexion?.onModuleDestroy();
    if (!admin) return;
    try {
      const canal = await admin.createChannel();
      for (const nombre of Object.values(nombresDeCola(cola))) await canal.deleteQueue(nombre);
    } finally {
      await admin.close();
    }
  }, 15_000);

  async function comprobarEntregaUnica(sobre: ReturnType<typeof sobreAtencionFinalizada>) {
    const canal = conexion.obtenerCanalPublicacion();
    const mensaje = await canal.get(cola, { noAck: true });
    expect(mensaje && mensaje.properties.messageId).toBe(sobre.eventoId);
    expect(mensaje && JSON.parse(mensaje.content.toString())).toEqual(sobre);
    expect(await canal.get(cola, { noAck: true })).toBe(false);
  }

  it('redeclara la cola y confirma una publicación en el nuevo canal', async () => {
    const sobre = sobreAtencionFinalizada();
    await publicador.publicar(evento.routingKey, sobre);
    await comprobarEntregaUnica(sobre);
  }, 15_000);

  // M0 no tiene outbox. La decisión depende del módulo real, no de la plantilla de M2.
  const conOutbox = usaOutbox(MODULO) && TEST_DATABASE_URL ? it : it.skip;
  conOutbox(
    'el relevo publica una sola vez un evento agregado tras la caída y guarda publicado_en',
    async () => {
      const prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
      const transaccion = new TransaccionPrisma(prisma);
      const outbox = new OutboxRepository(modulo);
      const relevo = new RelevoOutboxService(transaccion, outbox, publicador);
      const sobre = sobreAtencionFinalizada();
      try {
        await prisma.$executeRaw`TRUNCATE outbox_evento`;
        await transaccion.ejecutar((tx) => outbox.agregar(sobre, tx));
        expect(await relevo.ejecutarCiclo()).toEqual({ publicados: 1, fallidos: 0 });
        expect(await relevo.ejecutarCiclo()).toEqual({ publicados: 0, fallidos: 0 });
        await comprobarEntregaUnica(sobre);
        expect(
          await prisma.$queryRaw`SELECT publicado_en, intentos FROM outbox_evento WHERE evento_id = ${sobre.eventoId}::uuid`,
        ).toEqual([{ publicado_en: expect.any(Date), intentos: 1 }]);
      } finally {
        await prisma.$disconnect();
      }
    },
    30_000,
  );
});
