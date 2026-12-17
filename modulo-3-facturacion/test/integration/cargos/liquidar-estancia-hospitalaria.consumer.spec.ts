// Feature M3-005
import type { ConfirmChannel } from 'amqplib';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as esperar } from 'node:timers/promises';
import request from 'supertest';
import {
  ESTANCIAS_LIQUIDADAS_PORT,
  type EstanciasLiquidadasPort,
} from '../../../src/domain/ports/out/facturas/estancias-liquidadas.port';
import {
  TRANSACCION_PORT,
  type TransaccionPort,
} from '../../../src/domain/ports/out/transaccion.port';
import { AltaRegistradaConsumer } from '../../../src/infrastructure/adapters/in/messaging/cargos/alta-registrada.consumer';
import { AtencionFinalizadaConsumer } from '../../../src/infrastructure/adapters/in/messaging/cargos/atencion-finalizada.consumer';
import {
  ConexionRabbit,
  fabricaAmqpReal,
} from '../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { publicarConfirmado } from '../../../src/infrastructure/adapters/out/messaging/publicador-rabbit';
import { nombresDeCola } from '../../../src/infrastructure/adapters/out/messaging/topologia';
import { PrismaConfiguracionFiscalRepository } from '../../../src/infrastructure/adapters/out/persistence/configuracion/prisma-configuracion-fiscal.repository';
import { PrismaResolucionNumeracionRepository } from '../../../src/infrastructure/adapters/out/persistence/configuracion/prisma-resolucion-numeracion.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { avisoAlta, entregar, trasladar } from '../../support/alta-registrada';
import { avisoAtencion } from '../../support/atencion-finalizada';
import { EMISOR, FACTURA } from '../../support/configuracion-fiscal';
import { prepararAppFacturas, TUTOR_ID } from '../../support/facturar-cuenta';
import {
  describeConBaseDeDatos,
  TEST_DATABASE_URL,
  TEST_RABBITMQ_URL,
} from '../../support/integracion';
import { pacientesSimulados } from '../../support/pacientes';
import { SEDE_1, USUARIO_1 } from '../../support/tokens';

const colas = nombresDeCola('facturacion.alta-registrada');
const conBroker = TEST_RABBITMQ_URL ? describe : describe.skip;

describeConBaseDeDatos('M3-005 con PostgreSQL', () => {
  let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
  let db: PrismaService;
  let consumidor: AltaRegistradaConsumer;
  let clinicaId: string, otra: string;
  const ids = new Set<string>();
  function nuevoId() {
    const id = randomUUID();
    ids.add(id);
    return id;
  }
  const aviso = (id = clinicaId) => ({ ...avisoAlta(), eventoId: nuevoId(), clinicaId: id });
  const cargos = (id = clinicaId) =>
    db.cargo.findMany({ where: { clinicaId: id }, orderBy: { codigo: 'asc' } });
  const estancias = (id = clinicaId) =>
    db.$queryRaw<
      {
        hospitalizacion_id: string;
        sede_id: string;
        tutor_id: string;
        mascota_id: string;
        mascota_nombre: string;
        ingreso_en: Date;
        alta_en: Date;
        motivo_alta: string;
        noches: number;
        procesada_en: Date;
      }[]
    >`SELECT * FROM estancia WHERE clinica_id = ${id}::uuid`;
  const registro = (eventoId: string) => db.eventoProcesado.findUnique({ where: { eventoId } });
  async function procesar(a: ReturnType<typeof aviso>) {
    const canal = await entregar(consumidor, a);
    expect(canal.publicaciones).toEqual([]);
    expect(canal.acks).toHaveLength(1);
    expect(await registro(a.eventoId)).toMatchObject({
      estado: 'PROCESADO',
      cola: colas.principal,
    });
  }
  beforeAll(async () => {
    t = await prepararAppFacturas({
      databaseUrl: TEST_DATABASE_URL,
      pacientes: pacientesSimulados(),
    });
    await t.iniciar();
    db = t.app.get(PrismaService);
    consumidor = t.app.get(AltaRegistradaConsumer);
  }, 90000);
  afterAll(async () => {
    await t?.cerrar();
  }, 60000);
  beforeEach(() => {
    clinicaId = randomUUID();
    otra = randomUUID();
    ids.clear();
  });
  afterEach(async () => {
    if (!db || !clinicaId) return;
    const where = { clinicaId: { in: [clinicaId, otra] } };
    await db.facturaLinea.deleteMany({ where });
    await db.factura.deleteMany({ where });
    await db.cargo.deleteMany({ where });
    await db.$executeRaw`DELETE FROM estancia WHERE clinica_id IN (${clinicaId}::uuid, ${otra}::uuid)`;
    await db.resolucionNumeracion.deleteMany({ where });
    await db.tarifaImpuesto.deleteMany({ where });
    await db.configuracionFiscal.deleteMany({ where });
    await db.eventoProcesado.deleteMany({ where: { eventoId: { in: [...ids] } } });
  }, 30000);

  it('Estancia', async () => {
    const a = aviso();
    const d = a.datos;
    await procesar(a);
    expect(await estancias()).toMatchObject([
      {
        hospitalizacion_id: d.hospitalizacionId,
        sede_id: d.sedeId,
        tutor_id: d.tutor.tutorId,
        mascota_id: d.mascota.mascotaId,
        mascota_nombre: 'Luna',
        ingreso_en: new Date(d.ingresoEn),
        alta_en: new Date(d.altaEn),
        motivo_alta: 'MEJORIA',
        noches: 2,
        procesada_en: expect.any(Date),
      },
    ]);
    const filas = await cargos();
    expect(filas).toMatchObject([
      {
        origen: 'ESTANCIA',
        tipo: 'ESTANCIA',
        origenId: d.hospitalizacionId,
        hospitalizacionId: d.hospitalizacionId,
        origenLinea: d.noches[0].tramoId,
        codigo: 'G-03',
        descripcion: 'Estancia en G-03 (General)',
        categoriaImpuesto: 'GENERAL',
        categoriaServicio: null,
        recargoValor: null,
        recargoPorcentaje: null,
        recargoTipo: null,
        estado: 'PENDIENTE',
        sedeId: d.sedeId,
        fechaServicio: new Date(d.altaEn),
      },
    ]);
    expect(filas[0].cantidad.toFixed(2)).toBe('2.00');
    expect(filas[0].precioUnitario.toFixed(2)).toBe('80000.00');
  });
  it('Con traslado', async () => {
    const a = aviso();
    trasladar(a);
    await procesar(a);
    expect(
      (await cargos()).map((c) => [
        c.codigo,
        c.cantidad.toFixed(2),
        c.precioUnitario.toFixed(2),
        c.categoriaImpuesto,
      ]),
    ).toEqual([
      ['G-03', '1.00', '80000.00', 'GENERAL'],
      ['UCI-01', '1.00', '150000.00', 'REDUCIDA'],
    ]);
    expect(await estancias()).toMatchObject([{ noches: 2 }]);
  });
  it('Libera evoluciones', async () => {
    const a = aviso();
    a.datos.tutor.tutorId = TUTOR_ID;
    a.datos.sedeId = SEDE_1;
    const cambio = { clinicaId, usuarioId: USUARIO_1 };
    await t.app.get<TransaccionPort>(TRANSACCION_PORT).ejecutar(async (tx) => {
      await new PrismaConfiguracionFiscalRepository(db).crear(cambio, EMISOR, tx);
      await new PrismaResolucionNumeracionRepository(db).crear(cambio, FACTURA, tx);
    });
    for (let i = 0; i < 3; i++) {
      const e = avisoAtencion();
      e.clinicaId = clinicaId;
      e.eventoId = nuevoId();
      Object.assign(e.datos, {
        tipo: 'EVOLUCION',
        atencionId: randomUUID(),
        sedeId: SEDE_1,
        citaId: null,
        hospitalizacionId: a.datos.hospitalizacionId,
        tutor: a.datos.tutor,
        insumos: [],
        iniciadaEn: '2026-12-03T10:00:00-05:00',
        finalizadaEn: '2026-12-03T10:30:00-05:00',
      });
      const canal = await entregar(t.app.get(AtencionFinalizadaConsumer), e);
      expect(canal.publicaciones).toEqual([]);
    }
    const emitir = (cargoIds: string[]) =>
      request(t.app.getHttpServer())
        .post('/api/facturas')
        .set({ Authorization: t.token(clinicaId), 'X-Sede-Id': SEDE_1 })
        .send({ tutorId: TUTOR_ID, cargoIds });
    const anteriores = await cargos();
    expect(anteriores).toHaveLength(3);
    expect((await emitir(anteriores.map((c) => c.id)).expect(409)).body.codigoError).toBe(
      'HOSPITALIZACION_EN_CURSO',
    );
    await procesar(a);
    const todos = await cargos();
    expect(todos.map((c) => c.origen).sort()).toEqual([
      'ATENCION',
      'ATENCION',
      'ATENCION',
      'ESTANCIA',
    ]);
    const cargoIds = todos.map((c) => c.id);
    const { body } = await emitir(cargoIds).expect(201);
    const lineas = await db.facturaLinea.findMany({
      where: { clinicaId, facturaId: body.facturaId },
    });
    expect(lineas.map((l) => l.cargoId).sort()).toEqual(cargoIds.sort());
  }, 30000);
  it('Reenvío', async () => {
    const a = aviso();
    await procesar(a);
    const inicial = await estancias();
    const filas = await cargos();
    expect(inicial).toHaveLength(1);
    expect(filas).toHaveLength(1);
    await procesar(a);
    const otro = aviso();
    otro.datos.motivoAlta = 'REMISION';
    trasladar(otro);
    await procesar(otro);
    expect(await estancias()).toEqual(inicial);
    expect(await cargos()).toEqual(filas);
  });
  it('Dos altas concurrentes con distintos eventoId se procesan una sola vez por hospitalización', async () => {
    const a = aviso();
    trasladar(a);
    const b = structuredClone(a);
    b.eventoId = nuevoId();
    b.datos.noches.reverse();
    await Promise.all([procesar(a), procesar(b)]);
    expect(await estancias()).toHaveLength(1);
    expect((await cargos()).map((c) => c.origenLinea)).toEqual(
      a.datos.noches.map((n) => n.tramoId),
    );
  }, 30000);
  it('T007 aísla la misma hospitalización entre clínicas', async () => {
    const a = aviso();
    await procesar(a);
    const acceso = t.app.get<EstanciasLiquidadasPort>(ESTANCIAS_LIQUIDADAS_PORT);
    const consultar = (id: string) =>
      t.app
        .get<TransaccionPort>(TRANSACCION_PORT)
        .ejecutar((tx) => acceso.liquidada(id, a.datos.hospitalizacionId, tx));
    expect(await consultar(clinicaId)).toBe(true);
    expect(await consultar(otra)).toBe(false);
    const b = aviso(otra);
    b.datos.mascota.nombre = 'Sol';
    await procesar(b);
    expect(await consultar(otra)).toBe(true);
    for (const [id, nombre] of [
      [clinicaId, 'Luna'],
      [otra, 'Sol'],
    ]) {
      expect(await estancias(id)).toMatchObject([{ mascota_nombre: nombre }]);
      expect(await cargos(id)).toMatchObject([{ mascotaNombre: nombre }]);
    }
  });

  conBroker('RabbitMQ', () => {
    let conexion: ConexionRabbit;
    let canal: ConfirmChannel;
    async function hasta(condicion: () => boolean | Promise<boolean>) {
      const limite = performance.now() + 10000;
      while (!(await condicion())) {
        if (performance.now() > limite) throw new Error('Se agotó la espera de la entrega.');
        await esperar(20);
      }
    }
    beforeAll(async () => {
      conexion = new ConexionRabbit(
        {
          databaseUrl: TEST_DATABASE_URL,
          rabbitmqUrl: TEST_RABBITMQ_URL,
          puerto: 3003,
          corsOrigenes: [],
          clientes: [],
        },
        fabricaAmqpReal,
      );
      conexion.onModuleInit();
      await hasta(() => conexion.estaConectada());
      canal = await conexion.crearCanal();
      await canal.consume(colas.principal, (m) => void consumidor.manejarMensaje(canal, m));
    }, 60000);
    afterAll(async () => {
      await conexion?.onModuleDestroy();
    }, 60000);
    async function publicar(a: ReturnType<typeof aviso>) {
      await publicarConfirmado(
        canal,
        'veterinaria.events',
        'agenda.alta.registrada',
        Buffer.from(JSON.stringify(a)),
        { messageId: a.eventoId, persistent: true, contentType: 'application/json' },
      );
      await hasta(async () => !!(await registro(a.eventoId)));
    }
    it('NFR-001 y SC-001 desde la publicación hasta PROCESADO en menos de 5 s', async () => {
      const a = aviso();
      const inicio = performance.now();
      await publicar(a);
      expect(await registro(a.eventoId)).toMatchObject({ estado: 'PROCESADO' });
      expect(performance.now() - inicio).toBeLessThan(5000);
      expect(await estancias()).toHaveLength(1);
      expect(await cargos()).toMatchObject([{ origenLinea: a.datos.noches[0].tramoId }]);
    }, 15000);
    it('Sobre inválido en la DLQ sin estancia ni cargos', async () => {
      const a = aviso();
      Reflect.deleteProperty(a, 'clinicaId');
      await publicar(a);
      expect(await registro(a.eventoId)).toMatchObject({
        estado: 'RECHAZADO',
        codigoError: 'SOBRE_INVALIDO',
      });
      await hasta(async () => {
        const m = await canal.get(colas.dlq, { noAck: false });
        if (!m || m.properties.messageId !== a.eventoId) return false;
        canal.ack(m);
        expect(m.properties.headers).toMatchObject({
          'x-estado': 'RECHAZADO',
          'x-codigo-error': 'SOBRE_INVALIDO',
        });
        expect(m.properties.headers).not.toHaveProperty('x-retry-count');
        return true;
      });
      expect(await estancias()).toEqual([]);
      expect(await cargos()).toEqual([]);
    }, 25000);
  });
});
