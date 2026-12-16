// Feature M3-008
// Feature M3-012
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DependenciaNoDisponibleError } from '../../src/domain/errors/error-dominio';
import { ProductoNoEncontradoError } from '../../src/domain/errors/producto-no-encontrado.error';
import { prepararAppFacturas } from '../support/facturar-cuenta';
import { farmaciaSimulada } from '../support/farmacia';
import { pacientesSimulados } from '../support/pacientes';
import { SEDE_1, SEDE_2 } from '../support/tokens';
import { bolsa, item, pedido } from '../support/venta-mostrador';
const ruta = '/api/ventas-mostrador';
const farmacia = farmaciaSimulada();
const pacientes = pacientesSimulados();
let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
let id: string;
const http = () => request(t.app.getHttpServer());
const cabeceras = () => ({
  Authorization: t.token(id, 'CAJERO', [SEDE_1, SEDE_2]),
  'X-Sede-Id': SEDE_1,
});
const abrir = () =>
  http().post('/api/cajas/sesiones').set(cabeceras()).send({ baseInicial: '0' }).expect(201);
const vender = (cuerpo: object = pedido) => http().post(ruta).set(cabeceras()).send(cuerpo);
const estado = async () => ({
  ventas: t.ventas.filas.filter((v) => v.clinicaId === id),
  cargos: t.almacen.cargos.filter((c) => c.clinicaId === id),
  facturas: t.almacen.facturas.filter((f) => f.clinicaId === id),
  lineas: t.almacen.lineas.filter((l) => l.clinicaId === id),
  avisos: t.ventas.outbox.filas.filter((f) => f.sobre.clinicaId === id),
  numero: (await t.fiscal.accesoNumeracion.listar(id))[0]?.ultimoNumero,
});
const vacio = { ventas: [], cargos: [], facturas: [], lineas: [], avisos: [], numero: 0 };
beforeAll(async () => {
  t = await prepararAppFacturas({ pacientes, farmacia });
  await t.iniciar();
}, 60000);
afterAll(async () => {
  await t?.cerrar();
}, 30000);
beforeEach(() => {
  id = randomUUID();
  farmacia.obtenerProducto.mockReset().mockResolvedValue(bolsa);
});
afterEach(() => {
  jest.restoreAllMocks();
  expect(pacientes.obtenerTutor).not.toHaveBeenCalled();
});
it('Sin caja', async () => {
  for (const sede of [SEDE_1, SEDE_2]) {
    if (sede === SEDE_2) await abrir();
    const { body } = await vender().set('X-Sede-Id', sede).expect(409);
    expect(body).toMatchObject({
      codigoError: 'CAJA_NO_ABIERTA',
      mensaje: 'El usuario no tiene una caja abierta en la sede.',
    });
  }
  expect(farmacia.obtenerProducto).not.toHaveBeenCalled();
});
it('exige CAJERO y sede permitida', async () => {
  const post = () => http().post(ruta).send(pedido);
  await post().expect(401);
  expect(
    (
      await post()
        .set('Authorization', t.token(id, 'ADMIN_CLINICA'))
        .set('X-Sede-Id', SEDE_1)
        .expect(403)
    ).body.codigoError,
  ).toBe('PROHIBIDO');
  for (const sede of [undefined, SEDE_2]) {
    const p = post().set('Authorization', t.token(id));
    if (sede) p.set('X-Sede-Id', sede);
    expect((await p.expect(403)).body.codigoError).toBe('SEDE_NO_PERMITIDA');
  }
});
it('valida antes de la caja', async () => {
  for (const entrada of [
    {},
    { items: 1 },
    { items: [item, item] },
    { items: [{ ...item, cantidad: 2 }] },
    { ...pedido, adquiriente: { tipo: 'TUTOR' } },
  ]) {
    expect((await vender(entrada).expect(400)).body.codigoError).toBe('DATOS_INVALIDOS');
  }
  expect((await vender({ items: [] }).expect(400)).body).toMatchObject({
    codigoError: 'VENTA_SIN_ITEMS',
    mensaje: 'La venta necesita al menos un producto.',
  });
});
it('CONFIGURACION_FISCAL_INCOMPLETA sin emisor', async () => {
  await abrir();
  expect((await vender().expect(409)).body.codigoError).toBe('CONFIGURACION_FISCAL_INCOMPLETA');
  expect((await estado()).cargos).toEqual([]);
});
describe('con caja abierta y facturación electrónica', () => {
  beforeEach(async () => {
    await t.configurarClinica(id, { electronica: true });
    await abrir();
  });
  it('importe excesivo señala items y revierte toda la venta', async () => {
    const { body } = await vender({ items: [{ ...item, cantidad: '99999999.99' }] }).expect(400);
    expect(body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      detalles: [
        { campo: 'items', problema: 'El total de la factura excede el importe máximo permitido.' },
      ],
    });
    expect(await estado()).toEqual(vacio);
  });
  it('Venta', async () => {
    const correlacionId = randomUUID();
    const { body } = await vender().set('X-Correlacion-Id', correlacionId).expect(201);
    const e = await estado();
    expect(body).toEqual({
      ventaId: e.ventas[0].ventaId,
      factura: {
        facturaId: e.facturas[0].facturaId,
        numero: 'FE-1',
        total: '202300.00',
        saldo: '202300.00',
      },
      advertencias: [],
    });
    expect(e.facturas).toMatchObject([
      {
        adquiriente: { tipo: 'CONSUMIDOR_FINAL', tutorId: null },
        subtotal: '170000.00',
        totalImpuestos: '32300.00',
        totalRecargos: '0.00',
      },
    ]);
    expect(e.cargos).toMatchObject([
      {
        origen: 'VENTA_MOSTRADOR',
        estado: 'FACTURADO',
        origenId: body.ventaId,
        facturaId: body.factura.facturaId,
        recargoValor: null,
      },
    ]);
    expect(e.avisos).toMatchObject([
      {
        sobre: {
          tipoEvento: 'VENTA_MOSTRADOR_REGISTRADA',
          correlacionId,
          datos: { ventaId: body.ventaId, items: [{ ...item, unidad: 'BOLSA' }] },
        },
      },
    ]);
  });
  it('Cobrar la factura de la venta en la misma caja', async () => {
    const { factura } = (await vender().expect(201)).body;
    const rutaFactura = '/api/facturas/' + factura.facturaId;
    const consultar = () => http().get(rutaFactura).set(cabeceras()).expect(200);
    expect((await consultar()).body).toMatchObject({ ...factura, pagos: [] });
    const { body } = await http()
      .post(rutaFactura + '/pagos')
      .set(cabeceras())
      .send({ medio: 'EFECTIVO', valor: factura.saldo, recibido: '210000.00' })
      .expect(201);
    expect(body).toMatchObject({ cambio: '7700.00', saldo: '0.00', estadoPago: 'PAGADA' });
    expect((await consultar()).body).toMatchObject({
      estadoPago: 'PAGADA',
      pagos: [{ pagoId: body.pagoId, sesionCajaId: (await estado()).ventas[0].sesionCajaId }],
    });
    expect((await estado()).avisos).toHaveLength(1);
  });
  it('Requiere receta', async () => {
    farmacia.obtenerProducto.mockResolvedValue({ ...bolsa, requiereReceta: true });
    expect((await vender().expect(409)).body).toMatchObject({
      codigoError: 'PRODUCTO_REQUIERE_RECETA',
      mensaje: 'El producto requiere receta: se entrega por Farmacia.',
    });
    expect(await estado()).toEqual(vacio);
  });
  it('Sin existencia', async () => {
    farmacia.obtenerProducto.mockResolvedValue({ ...bolsa, existenciaSede: '0' });
    expect((await vender().expect(201)).body.advertencias).toEqual([
      { productoId: item.productoId, codigo: 'EXISTENCIA_INSUFICIENTE' },
    ]);
    expect((await estado()).avisos).toHaveLength(1);
  });
  it('M4 caído', async () => {
    farmacia.obtenerProducto.mockRejectedValue(
      new DependenciaNoDisponibleError('FARMACIA_NO_DISPONIBLE'),
    );
    expect((await vender().expect(424)).body).toMatchObject({
      codigoError: 'FARMACIA_NO_DISPONIBLE',
      mensaje: 'Farmacia no respondió a tiempo. Intente de nuevo en unos segundos.',
    });
    expect(await estado()).toEqual(vacio);
  });
  it('PRODUCTO_NO_ENCONTRADO', async () => {
    farmacia.obtenerProducto.mockRejectedValue(new ProductoNoEncontradoError());
    expect((await vender().expect(404)).body.codigoError).toBe('PRODUCTO_NO_ENCONTRADO');
    expect(await estado()).toEqual(vacio);
  });
  const empresa = {
    tipo: 'OTRO',
    tipoDocumento: 'NIT',
    numeroDocumento: '900012345',
    nombre: 'Criadero SAS',
    email: 'compras@example.org',
    direccion: 'Calle 7',
    ciudad: 'Bogotá',
  };
  it('Con NIT', async () => {
    const { body } = await vender({ ...pedido, adquiriente: empresa }).expect(201);
    const detalle = await http()
      .get('/api/facturas/' + body.factura.facturaId)
      .set(cabeceras())
      .expect(200);
    expect(detalle.body.adquiriente).toMatchObject({ ...empresa, tutorId: null });
  });
  it('Datos incompletos', async () => {
    for (const campo of ['numeroDocumento', 'email']) {
      expect(
        (await vender({ ...pedido, adquiriente: { ...empresa, [campo]: '' } }).expect(409)).body
          .codigoError,
      ).toBe('DATOS_ADQUIRIENTE_INCOMPLETOS');
      expect(await estado()).toEqual(vacio);
    }
  });
  it('SIN_RESOLUCION_VIGENTE al agotarse entre comprobación y bloqueo', async () => {
    jest.spyOn(t.fiscal.accesoNumeracion, 'bloquearActiva').mockResolvedValueOnce(null);
    expect((await vender().expect(409)).body.codigoError).toBe('SIN_RESOLUCION_VIGENTE');
    expect(await estado()).toEqual(vacio);
  });
  it('NFR-001 revierte incluso la numeración si falla el outbox', async () => {
    jest.spyOn(t.ventas.outbox, 'agregar').mockRejectedValueOnce(new Error('fallo de escritura'));
    await vender().expect(422);
    expect(await estado()).toEqual(vacio);
    expect((await vender().expect(201)).body.factura.numero).toBe('FE-1');
  });
});
it('OpenAPI publica rol, cabecera, ejemplos y errores', async () => {
  const op = (await http().get('/docs-json').expect(200)).body.paths[ruta].post;
  expect(op.description).toContain('CAJERO');
  expect(op.parameters).toContainEqual(
    expect.objectContaining({ name: 'X-Sede-Id', required: true }),
  );
  expect(op.responses[201].content['application/json'].example.factura.total).toBe('202300.00');
  for (const status of [400, 401, 403, 404, 409, 424]) expect(op.responses[status]).toBeDefined();
});
