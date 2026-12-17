// Feature M2-010
// Feature M2-011
// Feature M2-018
// Feature M2-016
import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { connect, type Channel, type ChannelModel } from 'amqplib';
import { setTimeout as esperar } from 'node:timers/promises';
import { RelevoOutboxScheduler } from '../../../src/infrastructure/adapters/in/scheduler/relevo-outbox.scheduler';
import { ConexionRabbit } from '../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { CONFIGURACION_MODULO } from '../../../src/infrastructure/adapters/out/messaging/outbox.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { ENTORNO } from '../../../src/infrastructure/config/entorno';
import { MensajeriaModule } from '../../../src/infrastructure/config/mensajeria.module';
import { MODULO } from '../../../src/infrastructure/config/modulo.config';
import { describeConRabbit, TEST_RABBITMQ_URL } from '../../support/integracion';

// Los mismos tokens globales del AppModule, sin cargar el entorno local ni iniciar trabajos SQL.
@Global()
@Module({
  providers: [
    { provide: CONFIGURACION_MODULO, useValue: MODULO },
    { provide: ENTORNO, useValue: { rabbitmqUrl: TEST_RABBITMQ_URL } },
  ],
  exports: [CONFIGURACION_MODULO, ENTORNO],
})
class ConfiguracionPrueba {}

const esperadas = {
  'agenda.atencion-finalizada': 'pacientes.atencion.finalizada',
  'agenda.mascota-inactivada': 'pacientes.mascota.inactivada',
  'agenda.tutor-actualizado': 'pacientes.tutor.actualizado',
  'agenda.vacuna-aplicada': 'pacientes.vacuna.aplicada',
};

function grupoDeColas(cola: string) {
  return [cola, cola + '.retry.30s', cola + '.dlq'];
}

describeConRabbit('Topología real de agenda', () => {
  let admin: ChannelModel;
  let limpieza: Channel;

  beforeAll(async () => {
    admin = await connect(TEST_RABBITMQ_URL);
    limpieza = await admin.createChannel();
    // Eliminar también los enlaces durables que pudieran quedar de otra corrida.
    for (const cola of Object.keys(esperadas)) {
      for (const nombre of grupoDeColas(cola)) await limpieza.deleteQueue(nombre);
    }
  }, 15_000);

  afterAll(async () => {
    try {
      await limpieza?.close();
    } finally {
      await admin?.close();
    }
  }, 15_000);

  it('declara los dos exchanges y los cuatro enlaces de cada grupo de colas', async () => {
    const app = await Test.createTestingModule({ imports: [ConfiguracionPrueba, MensajeriaModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(RelevoOutboxScheduler)
      .useValue({})
      .compile();
    try {
      await app.init();
      const conexion = app.get(ConexionRabbit);
      const limite = performance.now() + 15_000;
      while (!conexion.estaConectada()) {
        if (performance.now() >= limite) throw new Error('No se inició la mensajería');
        await esperar(50);
      }
      const canal = await conexion.crearCanal();
      const directo = 'agenda.direct';
      await canal.checkExchange('veterinaria.events');
      await canal.checkExchange(directo);
      const url = new URL(TEST_RABBITMQ_URL);
      const vhost = decodeURIComponent(url.pathname.slice(1)) || '/';
      const usuario = decodeURIComponent(url.username) + ':' + decodeURIComponent(url.password);
      const respuesta = await fetch(
        `http://${url.hostname}:15672/api/bindings/${encodeURIComponent(vhost)}`,
        {
          headers: { Authorization: 'Basic ' + Buffer.from(usuario).toString('base64') },
          signal: AbortSignal.timeout(5000),
        },
      );
      expect(respuesta.status).toBe(200);
      const enlaces: unknown = await respuesta.json();
      expect(Object.fromEntries(MODULO.colasConsumidas.map((c) => [c.cola, c.routingKey]))).toEqual(
        esperadas,
      );
      for (const [cola, clave] of Object.entries(esperadas)) {
        expect(enlaces).toContainEqual(
          expect.objectContaining({
            source: 'veterinaria.events',
            destination_type: 'queue',
            destination: cola,
            routing_key: clave,
          }),
        );
        for (const nombre of grupoDeColas(cola)) {
          await canal.checkQueue(nombre);
          expect(enlaces).toContainEqual(
            expect.objectContaining({
              source: directo,
              destination_type: 'queue',
              destination: nombre,
              routing_key: nombre,
            }),
          );
        }
      }
    } finally {
      await app.close();
    }
  }, 30_000);
});
