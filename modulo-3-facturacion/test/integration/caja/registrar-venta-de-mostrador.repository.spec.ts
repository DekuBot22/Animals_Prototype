// Feature M3-008
import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import request from 'supertest';
import { RelevoOutboxService } from '../../../src/application/services/relevo-outbox.service';
import { fechaConOffset } from '../../../src/domain/model/shared/fechas';
import {
  SESION_CAJA_REPOSITORY,
  type SesionCajaRepositoryPort,
} from '../../../src/domain/ports/out/caja/sesion-caja.repository.port';
import {
  VENTA_MOSTRADOR_REPOSITORY,
  type VentaMostradorRepositoryPort,
} from '../../../src/domain/ports/out/caja/venta-mostrador.repository.port';
import { OUTBOX_PORT } from '../../../src/domain/ports/out/outbox.port';
import {
  TRANSACCION_PORT,
  type TransaccionPort,
} from '../../../src/domain/ports/out/transaccion.port';
import {
  ConexionRabbit,
  fabricaAmqpReal,
} from '../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { PublicadorRabbit } from '../../../src/infrastructure/adapters/out/messaging/publicador-rabbit';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { clienteDe } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { EMISOR, FACTURA, relojFijo } from '../../support/configuracion-fiscal';
import { prepararAppFacturas } from '../../support/facturar-cuenta';
import { farmaciaSimulada } from '../../support/farmacia';
import {
  describeConBaseDeDatos,
  TEST_DATABASE_URL,
  TEST_RABBITMQ_URL,
} from '../../support/integracion';
import { pacientesSimulados } from '../../support/pacientes';
import { SEDE_1, USUARIO_1 } from '../../support/tokens';
import { bolsa, item, pedido } from '../../support/venta-mostrador';

const ruta = 'facturacion.venta-mostrador.registrada';
const intercambio = 'veterinaria.events';
const conRabbit = TEST_RABBITMQ_URL ? it : it.skip;
async function hasta(condicion: () => Promise<boolean>) {
  const limite = Date.now() + 5000;
  while (!(await condicion())) {
    if (Date.now() > limite) throw new Error('Se agotó la espera de la condición de integración.');
    await esperar(20);
  }
}

describeConBaseDeDatos('Registrar venta de mostrador con PostgreSQL', () => {
  let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
  let prisma: PrismaService;
  let clinicaId: string;
  let sesionCajaId: string;
  const farmacia = farmaciaSimulada();
  const efecto = { ejecutar: jest.fn().mockResolvedValue(undefined) };
  const cabecera = (clinica = clinicaId) => ({
    Authorization: t.token(clinica),
    'X-Sede-Id': SEDE_1,
  });
  const http = () => request(t.app.getHttpServer());
  const vender = (id = clinicaId) =>
    http().post('/api/ventas-mostrador').set(cabecera(id)).send(pedido);
  const porClinica = () => ({ where: { clinicaId } });
  const deOutbox = () => ({ where: { sobre: { path: ['clinicaId'], equals: clinicaId } } });
  const sinVenta = async () => {
    expect(await prisma.ventaMostrador.count(porClinica())).toBe(0);
    expect(await prisma.cargo.count(porClinica())).toBe(0);
    expect(await prisma.factura.count(porClinica())).toBe(0);
    expect(await prisma.facturaLinea.count(porClinica())).toBe(0);
    expect(await prisma.outboxEvento.count(deOutbox())).toBe(0);
    expect((await prisma.resolucionNumeracion.findFirstOrThrow(porClinica())).ultimoNumero).toBe(
      0n,
    );
  };
  beforeAll(async () => {
    t = await prepararAppFacturas({
      databaseUrl: TEST_DATABASE_URL,
      pacientes: pacientesSimulados(),
      farmacia,
      efectos: [efecto],
    });
    await t.iniciar();
    prisma = t.app.get(PrismaService);
  }, 90000);
  afterAll(async () => {
    await t?.cerrar();
  }, 60000);
  beforeEach(async () => {
    clinicaId = randomUUID();
    farmacia.obtenerProducto.mockReset().mockResolvedValue(bolsa);
    efecto.ejecutar.mockClear();
    const marcas = {
      clinicaId,
      creadoPor: USUARIO_1,
      actualizadoPor: USUARIO_1,
      creadoEn: relojFijo(),
      actualizadoEn: relojFijo(),
    };
    await prisma.configuracionFiscal.create({ data: { ...EMISOR, ...marcas } });
    await prisma.resolucionNumeracion.create({
      data: {
        ...FACTURA,
        ...marcas,
        fechaResolucion: new Date(FACTURA.fechaResolucion),
        vigenteDesde: new Date(FACTURA.vigenteDesde),
        vigenteHasta: new Date(FACTURA.vigenteHasta),
        ultimoNumero: 0n,
      },
    });
    sesionCajaId = (
      await http()
        .post('/api/cajas/sesiones')
        .set(cabecera())
        .send({ baseInicial: '0' })
        .expect(201)
    ).body.sesionCajaId;
  }, 30000);
  afterEach(async () => {
    jest.restoreAllMocks();
    if (!prisma || !clinicaId) return;
    await prisma.outboxEvento.deleteMany(deOutbox());
    await prisma.ventaMostrador.deleteMany(porClinica());
    await prisma.facturaLinea.deleteMany(porClinica());
    await prisma.cargo.deleteMany(porClinica());
    await prisma.factura.deleteMany(porClinica());
    await prisma.sesionCaja.deleteMany(porClinica());
    await prisma.resolucionNumeracion.deleteMany(porClinica());
    await prisma.tarifaImpuesto.deleteMany(porClinica());
    await prisma.configuracionFiscal.deleteMany(porClinica());
  }, 30000);
  it('Venta guarda cada cargo facturado, factura y un único sobre con la hora de la transacción', async () => {
    const segundo = { productoId: randomUUID(), cantidad: '0.25' };
    farmacia.obtenerProducto.mockResolvedValueOnce(bolsa).mockResolvedValueOnce({
      ...bolsa,
      productoId: segundo.productoId,
      codigo: 'KG-02',
      unidad: 'KG',
    });
    const { body } = await http()
      .post('/api/ventas-mostrador')
      .set(cabecera())
      .send({ items: [item, segundo] })
      .expect(201);
    const ventas = await prisma.ventaMostrador.findMany(porClinica());
    const facturaId = body.factura.facturaId;
    expect(ventas).toMatchObject([
      { id: body.ventaId, sesionCajaId, facturaId, sedeId: SEDE_1, registradaPor: USUARIO_1 },
    ]);
    const { registradaEn } = ventas[0];
    expect(await prisma.factura.findMany(porClinica())).toMatchObject([
      {
        id: facturaId,
        origen: 'VENTA_MOSTRADOR',
        tipoAdquiriente: 'CONSUMIDOR_FINAL',
        tutorId: null,
        emitidaEn: registradaEn,
      },
    ]);
    const cargos = await prisma.cargo.findMany({ ...porClinica(), orderBy: { codigo: 'asc' } });
    expect(cargos).toHaveLength(2);
    for (const cargo of cargos)
      expect(cargo).toMatchObject({
        origen: 'VENTA_MOSTRADOR',
        origenId: body.ventaId,
        estado: 'FACTURADO',
        facturaId,
        fechaServicio: registradaEn,
        tipo: 'PRODUCTO',
        recargoValor: null,
        mascotaId: null,
        hospitalizacionId: null,
        tutorId: null,
      });
    expect(await prisma.facturaLinea.count(porClinica())).toBe(2);
    expect(await prisma.outboxEvento.findMany(deOutbox())).toMatchObject([
      {
        routingKey: ruta,
        tipoEvento: 'VENTA_MOSTRADOR_REGISTRADA',
        publicadoEn: null,
        sobre: {
          clinicaId,
          moduloOrigen: 'FACTURACION',
          datos: {
            ventaId: body.ventaId,
            sedeId: SEDE_1,
            registradaEn: fechaConOffset(registradaEn, 'America/Bogota'),
            items: [
              { ...item, lineaId: cargos[0].origenLinea, unidad: 'BOLSA' },
              { ...segundo, lineaId: cargos[1].origenLinea, unidad: 'KG' },
            ],
          },
        },
      },
    ]);
  });
  it('NFR-001 revierte cargos, factura, venta, outbox y numeración si falla el efecto', async () => {
    efecto.ejecutar.mockRejectedValueOnce(new Error('Fallo simulado tras emitir'));
    await vender().expect(422);
    expect(efecto.ejecutar).toHaveBeenCalledTimes(1);
    await sinVenta();
    expect((await vender().expect(201)).body.factura.numero).toBe('FE-1');
  });
  it('aislamiento entre clínicas incluso con el mismo cajero y sede', async () => {
    const otra = randomUUID();
    expect((await vender(otra).expect(409)).body.codigoError).toBe('CAJA_NO_ABIERTA');
    expect(farmacia.obtenerProducto).not.toHaveBeenCalled();
    const acceso = t.app.get<VentaMostradorRepositoryPort>(VENTA_MOSTRADOR_REPOSITORY);
    const tx = t.app.get<TransaccionPort>(TRANSACCION_PORT);
    expect(
      await tx.ejecutar((c) => acceso.bloquearAbierta(otra, USUARIO_1, SEDE_1, sesionCajaId, c)),
    ).toBe(false);
    const { body } = await vender().expect(201);
    await http()
      .get('/api/facturas/' + body.factura.facturaId)
      .set(cabecera(otra))
      .expect(404);
    expect(
      await prisma.ventaMostrador.count({ where: { clinicaId: otra, id: body.ventaId } }),
    ).toBe(0);
  });
  it('venta simultánea con el cierre espera al cierre ganador y devuelve CAJA_NO_ABIERTA', async () => {
    const sesiones = t.app.get<SesionCajaRepositoryPort>(SESION_CAJA_REPOSITORY);
    const cerrar = sesiones.cerrar.bind(sesiones);
    let venta: Promise<request.Response> | undefined;
    // Retener el cierre real después del UPDATE. La consulta inicial aún ve ABIERTA.
    // Esperar a observar a la otra transacción bloqueada, sin depender de una pausa fija.
    jest.spyOn(sesiones, 'cerrar').mockImplementationOnce(async (...args) => {
      await cerrar(...args);
      const db = clienteDe(args[4]);
      venta = vender().then((r) => r);
      await hasta(async () => {
        const [fila] = await db.$queryRaw<{ esperando: boolean }[]>`
       SELECT EXISTS (SELECT 1 FROM pg_locks
         WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS esperando`;
        return fila.esperando;
      });
    });
    const cierre = await http()
      .post('/api/cajas/sesiones/' + sesionCajaId + '/cierre')
      .set(cabecera())
      .send({ version: 1, efectivoContado: '0' });
    const respuesta = await venta;
    expect(cierre.status).toBe(200);
    expect(farmacia.obtenerProducto).toHaveBeenCalledTimes(1);
    expect(respuesta?.status).toBe(409);
    expect(respuesta?.body.codigoError).toBe('CAJA_NO_ABIERTA');
    expect((await prisma.sesionCaja.findFirstOrThrow(porClinica())).estado).toBe('CERRADA');
    await sinVenta();
  }, 30000);
  conRabbit(
    'SC-001 el relevo entrega en veterinaria.events el mismo sobre del outbox',
    async () => {
      const conexion = new ConexionRabbit(
        {
          puerto: 3003,
          databaseUrl: TEST_DATABASE_URL,
          rabbitmqUrl: TEST_RABBITMQ_URL,
          clientes: [],
          corsOrigenes: [],
        },
        fabricaAmqpReal,
      );
      try {
        conexion.onModuleInit();
        await hasta(async () => conexion.estaConectada());
        const canal = await conexion.crearCanal();
        const { queue } = await canal.assertQueue('', { exclusive: true });
        await canal.bindQueue(queue, intercambio, ruta);
        await vender().expect(201);
        const fila = await prisma.outboxEvento.findFirstOrThrow(deOutbox());
        const relevo = new RelevoOutboxService(
          t.app.get(TRANSACCION_PORT),
          t.app.get(OUTBOX_PORT),
          new PublicadorRabbit(conexion),
        );
        expect((await relevo.ejecutarCiclo()).fallidos).toBe(0);
        await hasta(async () => {
          const mensaje = await canal.get(queue, { noAck: true });
          if (!mensaje || mensaje.properties.messageId !== fila.eventoId) return false;
          expect(mensaje.fields).toMatchObject({ exchange: intercambio, routingKey: ruta });
          expect(JSON.parse(mensaje.content.toString())).toEqual(fila.sobre);
          return true;
        });
        expect((await prisma.outboxEvento.findFirstOrThrow(deOutbox())).publicadoEn).not.toBeNull();
      } finally {
        await conexion.onModuleDestroy();
      }
    },
    30000,
  );
});
