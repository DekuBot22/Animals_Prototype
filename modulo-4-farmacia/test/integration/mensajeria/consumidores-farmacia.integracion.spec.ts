// Feature M4-007
// Feature M4-008
// Feature M4-010
import { Global, Module } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import { construirSobre } from '../../../src/domain/model/shared/sobre-evento';
import {
  PROCESAR_EVENTO_USE_CASE,
  type ProcesarEventoUseCase,
} from '../../../src/domain/ports/in/procesar-evento.use-case';
import { RELOJ_PORT } from '../../../src/domain/ports/out/reloj.port';
import { RelevoOutboxScheduler } from '../../../src/infrastructure/adapters/in/scheduler/relevo-outbox.scheduler';
import { ConexionRabbit } from '../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { CONFIGURACION_MODULO } from '../../../src/infrastructure/adapters/out/messaging/outbox.repository';
import {
  PublicadorRabbit,
  publicarConfirmado,
} from '../../../src/infrastructure/adapters/out/messaging/publicador-rabbit';
import { nombresDeCola } from '../../../src/infrastructure/adapters/out/messaging/topologia';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { clienteDe } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { DispensacionEventosModule } from '../../../src/infrastructure/config/dispensacion-eventos.module';
import { ENTORNO } from '../../../src/infrastructure/config/entorno';
import { InventarioEventosModule } from '../../../src/infrastructure/config/inventario-eventos.module';
import { MensajeriaModule } from '../../../src/infrastructure/config/mensajeria.module';
import { MODULO } from '../../../src/infrastructure/config/modulo.config';
import { codigoProductoDeUuid } from '../../support/codigo-producto-de-uuid';
import { TEST_DATABASE_URL, TEST_RABBITMQ_URL } from '../../support/integracion';
import { datosDeReceta, itemDeReceta } from '../../support/receta-emitida';

const conServicios = TEST_DATABASE_URL && TEST_RABBITMQ_URL ? describe : describe.skip;
const ahora = new Date('2026-12-04T15:30:00Z');
const fecha = '2026-12-04T10:20:00-05:00';

@Global()
@Module({
  providers: [
    { provide: CONFIGURACION_MODULO, useValue: MODULO },
    {
      provide: ENTORNO,
      useValue: { rabbitmqUrl: TEST_RABBITMQ_URL, databaseUrl: TEST_DATABASE_URL },
    },
  ],
  exports: [CONFIGURACION_MODULO, ENTORNO],
})
class ConfiguracionPrueba {}

async function hasta<T>(leer: () => Promise<T | null>) {
  const limite = performance.now() + 10_000;
  for (;;) {
    const dato = await leer();
    if (dato !== null) return dato;
    if (performance.now() >= limite) throw new Error('No se recibió el resultado esperado');
    await esperar(20);
  }
}

conServicios('Farmacia con PostgreSQL y RabbitMQ', () => {
  let app: TestingModule;
  let prisma: PrismaService;
  let conexion: ConexionRabbit;
  let publicador: PublicadorRabbit;

  beforeAll(async () => {
    app = await Test.createTestingModule({
      imports: [
        ConfiguracionPrueba,
        MensajeriaModule,
        InventarioEventosModule,
        DispensacionEventosModule,
      ],
    })
      .overrideProvider(RELOJ_PORT)
      .useValue({ ahora: () => ahora })
      .overrideProvider(RelevoOutboxScheduler)
      .useValue({})
      .compile();
    await app.init();
    prisma = app.get(PrismaService);
    conexion = app.get(ConexionRabbit);
    publicador = app.get(PublicadorRabbit);
    await hasta(async () => (conexion.estaConectada() ? true : null));
  }, 30_000);

  afterAll(async () => {
    await app?.close();
  }, 15_000);
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const casos = [
    { tarea: 'T020', tipoEvento: 'ATENCION_FINALIZADA', movimiento: 'SALIDA_ATENCION' },
    { tarea: 'T016', tipoEvento: 'RECETA_EMITIDA', movimiento: null },
    { tarea: 'T018', tipoEvento: 'VENTA_MOSTRADOR_REGISTRADA', movimiento: 'SALIDA_VENTA' },
  ];

  describe.each(casos)('$tipoEvento $tarea', ({ tipoEvento, movimiento }) => {
    const config = MODULO.colasConsumidas.find((c) => c.tipoEvento === tipoEvento)!;
    const colas = nombresDeCola(config.cola);

    async function preparar() {
      // El kardex es inmutable. Cada escenario usa una clínica y referencias propias.
      const clinicaId = randomUUID();
      const sedeId = randomUUID();
      const productoId = randomUUID();
      const loteId = randomUUID();
      const origenId = randomUUID();
      const lineaId = randomUUID();
      const usuario = randomUUID();
      await prisma.producto.create({
        data: {
          id: productoId,
          clinicaId,
          codigo: codigoProductoDeUuid('P', productoId),
          nombre: 'Amoxicilina',
          presentacion: 'Caja',
          categoria: 'MEDICAMENTO',
          unidad: 'TABLETA',
          requiereReceta: false,
          facturableEnAtencion: true,
          manejaLote: true,
          precioBase: '1200',
          categoriaImpuesto: 'EXCLUIDO',
          creadoPor: usuario,
          actualizadoPor: usuario,
        },
      });
      await prisma.lote.create({
        data: {
          id: loteId,
          clinicaId,
          productoId,
          sedeId,
          codigoLote: 'L-001',
          fechaVencimiento: new Date('2027-09-30T00:00:00Z'),
          cantidadDisponible: '10.00',
          esTecnico: false,
          creadoEn: ahora,
        },
      });
      const linea = { lineaId, productoId, cantidad: '2.00', unidad: 'TABLETA' };
      const datos =
        movimiento === 'SALIDA_ATENCION'
          ? {
              atencionId: origenId,
              sedeId,
              finalizadaEn: fecha,
              insumos: [{ ...linea, loteId, codigoLote: 'L-001' }],
            }
          : movimiento === 'SALIDA_VENTA'
            ? { ventaId: origenId, sedeId, registradaEn: fecha, items: [linea] }
            : datosDeReceta({
                recetaId: origenId,
                sedeId,
                items: [itemDeReceta({ itemId: lineaId, productoId })],
              });
      const sobre = construirSobre({
        tipoEvento,
        clinicaId,
        correlacionId: randomUUID(),
        ocurridoEn: ahora,
        datos,
        moduloOrigen: movimiento === 'SALIDA_VENTA' ? 'FACTURACION' : 'PACIENTES',
      });
      const registro = () =>
        prisma.eventoProcesado.findUnique({ where: { eventoId: sobre.eventoId } });
      const salida = (db: Prisma.TransactionClient = prisma) =>
        db.movimientoInventario.findFirst({
          where: { clinicaId, origenId, origenLineaId: lineaId },
        });
      const receta = (db: Prisma.TransactionClient = prisma) =>
        db.recetaPorDispensar.findFirst({ where: { clinicaId, id: origenId } });
      return { sobre, clinicaId, loteId, productoId, origenId, registro, salida, receta };
    }

    it('NFR-001: desde la publicación hasta el efecto confirmado en PostgreSQL transcurren menos de 5 s', async () => {
      const { sobre, clinicaId, loteId, productoId, origenId, registro, salida, receta } =
        await preparar();
      const inicio = performance.now();
      await publicador.publicar(config.routingKey, sobre);
      expect(await hasta(registro)).toMatchObject({ estado: 'PROCESADO', cola: colas.principal });
      if (movimiento) {
        const fila = await hasta(salida);
        expect(fila).toMatchObject({ tipo: movimiento, loteId, productoId });
        expect(fila.cantidad.toFixed(2)).toBe('-2.00');
        const lote = await prisma.lote.findFirstOrThrow({ where: { clinicaId, id: loteId } });
        expect(lote.cantidadDisponible.toFixed(2)).toBe('8.00');
      } else {
        expect(await hasta(receta)).toMatchObject({ estado: 'PENDIENTE', codigo: 'RX-000045' });
        const item = await prisma.recetaItemPorDispensar.findFirstOrThrow({
          where: { clinicaId, recetaId: origenId, productoId },
        });
        expect(item.cantidadPendiente.toFixed(2)).toBe('14.00');
      }
      expect(performance.now() - inicio).toBeLessThan(5000);
    }, 20_000);

    it('T012: revierte el efecto en cada entrega y pasa a DLQ con REVISION_MANUAL tras cinco reintentos', async () => {
      const { sobre, clinicaId, loteId, productoId, origenId, registro, salida, receta } =
        await preparar();
      async function estado(db: Prisma.TransactionClient) {
        const lote = await db.lote.findFirstOrThrow({ where: { clinicaId, id: loteId } });
        return {
          saldo: lote.cantidadDisponible.toFixed(2),
          movimiento: (await salida(db))?.tipo ?? null,
          receta: (await receta(db))?.estado ?? null,
          items: await db.recetaItemPorDispensar.count({
            where: { clinicaId, recetaId: origenId },
          }),
        };
      }
      const procesador = app.get<ProcesarEventoUseCase>(PROCESAR_EVENTO_USE_CASE);
      const procesar = procesador.procesar.bind(procesador);
      const antesDelFallo: Awaited<ReturnType<typeof estado>>[] = [];
      jest.spyOn(procesador, 'procesar').mockImplementation((contenido, opciones, efecto) =>
        procesar(contenido, opciones, async (evento, tx) => {
          await efecto(evento, tx);
          if (evento.eventoId !== sobre.eventoId) return;
          const db = clienteDe(tx);
          antesDelFallo.push(await estado(db));
          await db.$executeRaw`DO $$ BEGIN RAISE EXCEPTION 'could not serialize access due to concurrent update' USING ERRCODE = '40001'; END $$`;
        }),
      );
      async function comprobarReversion(entrega: number) {
        expect(antesDelFallo).toHaveLength(entrega);
        expect(antesDelFallo[entrega - 1]).toEqual(
          movimiento
            ? { saldo: '8.00', movimiento, receta: null, items: 0 }
            : { saldo: '10.00', movimiento: null, receta: 'PENDIENTE', items: 1 },
        );
        expect(await estado(prisma)).toEqual({
          saldo: '10.00',
          movimiento: null,
          receta: null,
          items: 0,
        });
        if (movimiento === 'SALIDA_VENTA') {
          const where = { clinicaId, productoId, esTecnico: true };
          expect(await prisma.lote.count({ where })).toBe(0);
        }
      }
      const canal = await conexion.crearCanal();
      const sacar = (cola: string) =>
        hasta(async () => {
          const mensaje = await canal.get(cola, { noAck: false });
          if (!mensaje || mensaje.properties.messageId !== sobre.eventoId) return null;
          expect(JSON.parse(mensaje.content.toString())).toEqual(sobre);
          canal.ack(mensaje);
          return mensaje;
        });
      try {
        await publicador.publicar(config.routingKey, sobre);
        for (let intento = 1; intento <= 5; intento++) {
          const reintento = await sacar(colas.reintento);
          expect(reintento.properties.headers?.['x-retry-count']).toBe(intento);
          expect(await registro()).toBeNull();
          await comprobarReversion(intento);
          // Reinyecta el mensaje con sus cabeceras en lugar de esperar el TTL.
          await publicarConfirmado(canal, 'farmacia.direct', colas.principal, reintento.content, {
            messageId: sobre.eventoId,
            headers: reintento.properties.headers,
          });
        }
        const dlq = await sacar(colas.dlq);
        expect(dlq.properties.headers).toMatchObject({
          'x-retry-count': 5,
          'x-estado': 'REVISION_MANUAL',
          'x-codigo-error': 'REINTENTOS_AGOTADOS',
        });
        await comprobarReversion(6);
        expect(await registro()).toMatchObject({
          estado: 'REVISION_MANUAL',
          codigoError: 'REINTENTOS_AGOTADOS',
          cola: colas.principal,
        });
      } finally {
        await canal.close();
      }
    }, 30_000);
  });
});
