// Feature M3-013
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  TRANSMITIR_FACTURA_ELECTRONICA,
  type TransmitirFacturaElectronicaUseCase,
} from '../../src/domain/ports/in/facturas/transmitir-factura-electronica.use-case';
import { FallaComunicacion } from '../../src/domain/ports/out/facturas/proveedor-factura-electronica.port';
import { SimuladorProveedorFe } from '../../src/infrastructure/adapters/out/facturas/simulador-proveedor-fe';
import { relojFijo } from '../support/configuracion-fiscal';
import { prepararAppFacturas, TUTOR_ID } from '../support/facturar-cuenta';
import { farmaciaSimulada } from '../support/farmacia';
import { pacientesSimulados, tutor } from '../support/pacientes';
import { SEDE_1 } from '../support/tokens';
import { bolsa, pedido } from '../support/venta-mostrador';

const pacientes = pacientesSimulados();
const farmacia = farmaciaSimulada();
const simulador = new SimuladorProveedorFe();
const proveedor = { enviar: jest.fn(simulador.enviar.bind(simulador)) };
const correo = { enviar: jest.fn() };
let t: Awaited<ReturnType<typeof prepararAppFacturas>>;
let proceso: TransmitirFacturaElectronicaUseCase;
let ahora: Date;
let clinica: string;
const http = () => request(t.app.getHttpServer());
const admin = () => ({ Authorization: t.token(clinica, 'ADMIN_CLINICA') });
const cajero = () => ({ Authorization: t.token(clinica) });
const sede = () => ({ ...cajero(), 'X-Sede-Id': SEDE_1 });
const panel = () => http().get('/api/transmisiones').set(admin());
const estado = (id: string) =>
  http()
    .get('/api/facturas/' + id + '/transmision')
    .set(cajero());
const reintentar = (id: string) =>
  http()
    .post('/api/transmisiones/' + id + '/reintentar')
    .set(admin());
async function emitir(activa = true) {
  await t.configurarClinica(clinica, { electronica: activa });
  return emitirOtra();
}
async function emitirOtra(): Promise<string> {
  const { cargoId } = t.almacen.agregarCargo(clinica);
  const { body } = await http()
    .post('/api/facturas')
    .set(sede())
    .send({ tutorId: TUTOR_ID, cargoIds: [cargoId] })
    .expect(201);
  return body.facturaId;
}
beforeAll(async () => {
  t = await prepararAppFacturas({
    pacientes,
    farmacia,
    proveedor,
    correo,
    reloj: { ahora: () => ahora },
  });
  await t.iniciar();
  proceso = t.app.get(TRANSMITIR_FACTURA_ELECTRONICA);
}, 60000);
afterAll(async () => {
  await t?.cerrar();
}, 30000);
beforeEach(() => {
  ahora = relojFijo();
  clinica = randomUUID();
  t.transmisiones.filas.length = 0;
  jest.clearAllMocks();
  proveedor.enviar.mockImplementation(simulador.enviar.bind(simulador));
  pacientes.obtenerTutor.mockResolvedValue(tutor);
  farmacia.obtenerProducto.mockResolvedValue(bolsa);
});
it('Aceptada', async () => {
  const id = await emitir();
  const { body } = await estado(id).expect(200);
  expect(body).toMatchObject({
    estado: 'PENDIENTE',
    intentos: 0,
    cufe: expect.stringMatching(/^[a-f0-9]{96}$/),
  });
  await proceso.procesar();
  expect((await estado(id)).body).toMatchObject({
    estado: 'ACEPTADA',
    cufe: body.cufe,
    proximoIntentoEn: null,
  });
  expect(
    (
      await http()
        .get('/api/facturas/' + id)
        .set(admin())
        .expect(200)
    ).body,
  ).toMatchObject({ estadoDian: 'ACEPTADA', cufe: body.cufe });
  expect(correo.enviar).toHaveBeenCalledWith(
    tutor.email,
    expect.objectContaining({ cufe: body.cufe, numero: 'FE-1' }),
  );
});
it('NFR-001: la emisión responde sin llamar al proveedor', async () => {
  await emitir();
  expect(proveedor.enviar).not.toHaveBeenCalled();
});
it('Rechazada', async () => {
  pacientes.obtenerTutor.mockResolvedValue({ ...tutor, numeroDocumento: '123000' });
  const id = await emitir();
  await proceso.procesar();
  expect((await estado(id)).body).toMatchObject({
    estado: 'RECHAZADA',
    mensajes: ['Documento del adquiriente no válido'],
  });
  await reintentar((await panel()).body.items[0].transmisionId).expect(409);
  expect(correo.enviar).not.toHaveBeenCalled();
});
async function agotar(error: Error = new FallaComunicacion()) {
  proveedor.enviar.mockRejectedValue(error);
  const id = await emitir();
  for (const minutos of [1, 2, 4, 8, 16]) {
    await proceso.procesar();
    const { body } = await estado(id);
    expect(Date.parse(body.proximoIntentoEn)).toBe(ahora.getTime() + minutos * 60000);
    ahora = new Date(ahora.getTime() + minutos * 60000 - 1);
    await proceso.procesar();
    expect(proveedor.enviar).toHaveBeenCalledTimes(body.intentos);
    ahora = new Date(ahora.getTime() + 1);
  }
  await proceso.procesar();
  return id;
}
it('Sin conexión', async () => {
  const id = await agotar();
  expect((await estado(id)).body).toMatchObject({
    estado: 'FALLIDA',
    intentos: 5,
    proximoIntentoEn: null,
  });
  await proceso.procesar();
  expect(proveedor.enviar).toHaveBeenCalledTimes(6);
  expect(
    (
      await http()
        .get('/api/facturas/' + id)
        .set(admin())
    ).body.estadoDian,
  ).toBe('FALLIDA');
});
it('Un error inesperado del proveedor suma un reintento por envío y tras seis envíos queda FALLIDA', async () => {
  // `agotar` comprueba tras cada envío que los intentos suben y la espera es 1, 2, 4, 8 y 16 minutos.
  const id = await agotar(new Error('Respuesta ilegible'));
  expect((await estado(id)).body).toMatchObject({
    estado: 'FALLIDA',
    intentos: 5,
    proximoIntentoEn: null,
    mensajes: ['Error del proveedor.'],
  });
  expect(proveedor.enviar).toHaveBeenCalledTimes(6);
});
it('Inactiva', async () => {
  const id = await emitir(false);
  expect((await estado(id)).body).toEqual({
    estado: 'NO_APLICA',
    intentos: 0,
    proximoIntentoEn: null,
    cufe: null,
    mensajes: [],
  });
  expect((await panel()).body.total).toBe(0);
  expect(
    (
      await http()
        .get('/api/facturas/' + id)
        .set(cajero())
    ).body,
  ).toMatchObject({ estadoDian: 'NO_APLICA', cufe: null });
});
it('Reintento', async () => {
  const id = await agotar();
  const { transmisionId } = (await panel()).body.items[0];
  await reintentar(transmisionId).expect(202);
  expect((await estado(id)).body).toMatchObject({ estado: 'PENDIENTE', intentos: 0, mensajes: [] });
  expect(Date.parse((await estado(id)).body.proximoIntentoEn)).toBe(ahora.getTime());
  await reintentar(transmisionId).expect(409);
  proveedor.enviar.mockImplementation(simulador.enviar.bind(simulador));
  await proceso.procesar();
  expect((await estado(id)).body.estado).toBe('ACEPTADA');
});
it('No permitido', async () => {
  await emitir();
  await proceso.procesar();
  const { transmisionId, estado } = (await panel()).body.items[0];
  expect(estado).toBe('ACEPTADA');
  const { body } = await reintentar(transmisionId).expect(409);
  expect(body).toMatchObject({
    codigoError: 'TRANSMISION_NO_PERMITIDA',
    mensaje: 'El documento no tiene una transmisión fallida que reintentar.',
  });
});
it('roles sin sede, identificadores y aislamiento', async () => {
  const id = await emitir();
  const ruta = '/api/facturas/' + id + '/transmision';
  await http().get(ruta).set(admin()).expect(200);
  await http().get(ruta).set('Authorization', t.token(clinica, 'VETERINARIO')).expect(403);
  await http().get('/api/transmisiones').set(cajero()).expect(403);
  await http()
    .post('/api/transmisiones/' + id + '/reintentar')
    .set(cajero())
    .expect(403);
  clinica = randomUUID();
  expect((await panel()).body.total).toBe(0);
  for (const valor of [id, 'invalido', randomUUID()]) {
    expect((await estado(valor).expect(404)).body.codigoError).toBe('FACTURA_NO_ENCONTRADA');
    expect((await reintentar(valor).expect(409)).body.codigoError).toBe('TRANSMISION_NO_PERMITIDA');
  }
});
it('panel con estado, días locales, orden y páginas', async () => {
  await emitir();
  await proceso.procesar();
  ahora = new Date(ahora.getTime() + 3600000);
  const id = await emitirOtra();
  const { body } = await panel().query({ pagina: 1, tamanoPagina: 1 }).expect(200);
  expect(body.total).toBe(2);
  expect(body.items).toEqual([
    expect.objectContaining({
      documentoId: id,
      numero: 'FE-2',
      estado: 'PENDIENTE',
      aceptadaEn: null,
    }),
  ]);
  expect((await panel().query({ pagina: 2, tamanoPagina: 1 })).body.items[0].numero).toBe('FE-1');
  expect((await panel().query({ estado: 'ACEPTADA' })).body.total).toBe(1);
  expect((await panel().query({ desde: '2026-12-31', hasta: '2026-12-31' })).body).toMatchObject({
    total: 1,
    pagina: 1,
    tamanoPagina: 20,
    items: [{ numero: 'FE-1' }],
  });
  for (const filtro of [
    { desde: '2026-02-30' },
    { hasta: 'mal' },
    { estado: 'NO_APLICA' },
    { tamanoPagina: 101 },
    { pagina: 0 },
  ]) {
    expect((await panel().query(filtro).expect(400)).body.codigoError).toBe('DATOS_INVALIDOS');
  }
});
it('POST /api/facturas responde el estado DIAN real: PENDIENTE con la facturación activa y NO_APLICA con la inactiva', async () => {
  const facturar = async () => {
    const { cargoId } = t.almacen.agregarCargo(clinica);
    return (
      await http()
        .post('/api/facturas')
        .set(sede())
        .send({ tutorId: TUTOR_ID, cargoIds: [cargoId] })
        .expect(201)
    ).body;
  };
  await t.configurarClinica(clinica, { electronica: true });
  const activa = await facturar();
  expect(activa.estadoDian).toBe('PENDIENTE');
  expect((await estado(activa.facturaId)).body.estado).toBe('PENDIENTE');
  clinica = randomUUID();
  await t.configurarClinica(clinica, { electronica: false });
  expect((await facturar()).estadoDian).toBe('NO_APLICA');
});
it('venta de mostrador con facturación activa', async () => {
  await t.configurarClinica(clinica, { electronica: true });
  await http().post('/api/cajas/sesiones').set(sede()).send({ baseInicial: '0' }).expect(201);
  const { body } = await http().post('/api/ventas-mostrador').set(sede()).send(pedido).expect(201);
  expect((await estado(body.factura.facturaId)).body.estado).toBe('PENDIENTE');
});
it('OpenAPI documenta las operaciones, los roles y los errores', async () => {
  const { body } = await http().get('/docs-json').expect(200);
  for (const [ruta, metodo, error] of [
    ['facturas/{facturaId}/transmision', 'get', '404'],
    ['transmisiones', 'get', '400'],
    ['transmisiones/{transmisionId}/reintentar', 'post', '409'],
  ]) {
    const op = body.paths['/api/' + ruta][metodo];
    expect(op.description).toContain('ADMIN_CLINICA');
    expect(op.responses[error]).toBeDefined();
    expect(op.parameters).toContainEqual(expect.objectContaining({ name: 'X-Correlacion-Id' }));
  }
});
