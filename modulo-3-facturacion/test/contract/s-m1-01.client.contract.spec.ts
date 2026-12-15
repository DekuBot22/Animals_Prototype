// Feature M3-009
import { HttpService } from '@nestjs/axios';
import {
  fabricaPacientes,
  PacientesHttpClient,
} from '../../src/infrastructure/adapters/out/http/pacientes-http.client';
import {
  autorizacion,
  conSede,
  contexto,
  correlacionId,
  errorApi,
  iniciarProveedor,
} from '../support/consulta-http';
import { tutor } from '../support/pacientes';

const ruta = '/api/tutores/' + tutor.tutorId;
const noExiste = errorApi('TUTOR_NO_ENCONTRADO', ruta);
const caido = {
  http: 424,
  codigo: 'PACIENTES_NO_DISPONIBLE',
  message: 'Pacientes no respondió a tiempo. Intente de nuevo en unos segundos.',
};
let m1: Awaited<ReturnType<typeof iniciarProveedor>>;
let fabrica: ReturnType<typeof fabricaPacientes>;
let cliente: PacientesHttpClient;
beforeAll(async () => {
  m1 = await iniciarProveedor('PACIENTES');
});
afterAll(async () => {
  await m1.cerrar();
});
beforeEach(() => {
  m1.llamadas.length = 0;
  fabrica = fabricaPacientes(contexto, m1.entorno);
  cliente = new PacientesHttpClient(fabrica.para('PACIENTES'));
});
afterEach(() => {
  jest.restoreAllMocks();
  fabrica.onModuleDestroy();
  jest.useRealTimers();
});
const obtener = () => conSede(() => cliente.obtenerTutor(tutor.tutorId));

it('Datos', async () => {
  m1.responder(200, { ...tutor, interno: 'oculto' });
  await expect(obtener()).resolves.toEqual(tutor);
  const llamada = m1.llamadas[0];
  expect(llamada.metodo).toBe('GET');
  expect(llamada.url.pathname + llamada.url.search).toBe(ruta);
  expect(llamada.cabeceras).toMatchObject({
    authorization: autorizacion,
    'x-modulo-cliente': 'FACTURACION',
    'x-correlacion-id': correlacionId,
  });
  expect(llamada.cabeceras).not.toHaveProperty('x-sede-id');
});
it('No existe', async () => {
  m1.responder(404, noExiste);
  for (let i = 0; i < 6; i++)
    await expect(obtener()).rejects.toMatchObject({
      http: 404,
      codigo: noExiste.codigoError,
      message: 'El tutor no existe en la clínica.',
    });
  expect(m1.llamadas).toHaveLength(6);
  expect(fabrica.para('PACIENTES').circuitoAbierto).toBe(false);
});
it('M1 caído', async () => {
  m1.colgar();
  const peticion = jest.spyOn(HttpService.prototype, 'request');
  await expect(obtener()).rejects.toMatchObject(caido);
  expect(peticion).toHaveBeenCalledWith(expect.objectContaining({ timeout: 500 }));
  expect(m1.llamadas).toHaveLength(1);
});
it.each([400, 401, 403, 422, 500, 503])('HTTP %i produce 424', async (estado) => {
  m1.responder(estado, noExiste);
  await expect(obtener()).rejects.toMatchObject(caido);
});
it.each([201, 204, 302])(
  'HTTP %i fuera de contrato produce 424 y cuenta como fallo del circuito',
  async (estado) => {
    m1.responder(estado, tutor);
    for (let i = 0; i < 4; i++) await expect(obtener()).rejects.toMatchObject(caido);
    expect(fabrica.para('PACIENTES').circuitoAbierto).toBe(false);
    await expect(obtener()).rejects.toMatchObject(caido);
    expect(fabrica.para('PACIENTES').circuitoAbierto).toBe(true);
  },
);
it('error de red sin datos supuestos, el cajero puede reintentar', async () => {
  m1.responder(200, tutor);
  await obtener();
  m1.cortarConexion();
  await expect(obtener()).rejects.toMatchObject(caido);
  const nuevo = { ...tutor, telefono: null, direccion: 'Calle 40', email: null };
  m1.responder(200, nuevo);
  await expect(obtener()).resolves.toEqual(nuevo);
  expect(m1.llamadas).toHaveLength(3);
});
it.each([
  'sin JSON',
  {},
  { ...noExiste, mensaje: undefined },
  { ...noExiste, correlacionId: 'x' },
  { ...noExiste, codigoError: 'MASCOTA_NO_ENCONTRADA' },
  { ...noExiste, detalles: 'q' },
  { ...noExiste, detalles: [{ campo: 'q' }] },
  { ...noExiste, detalles: [null] },
  { ...noExiste, ruta: 5 },
])('404 fuera de contrato %j', async (cuerpo) => {
  m1.responder(404, cuerpo);
  await expect(obtener()).rejects.toMatchObject(caido);
});
it.each([
  '{',
  null,
  { ...tutor, ciudad: undefined },
  { ...tutor, tipoDocumento: 'DESCONOCIDO' },
  { ...tutor, numeroDocumento: 10823 },
  { ...tutor, tutorId: 'x' },
  { ...tutor, aceptaRecordatorios: 1 },
])('200 malformado %j', async (cuerpo) => {
  m1.responder(200, cuerpo);
  await expect(obtener()).rejects.toMatchObject(caido);
});
it('al quinto fallo abre y prueba a los 30 s', async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
  m1.responder(503);
  for (let i = 0; i < 4; i++) await expect(obtener()).rejects.toMatchObject(caido);
  expect(fabrica.para('PACIENTES').circuitoAbierto).toBe(false);
  m1.responder(200, { ...tutor, email: undefined });
  await expect(obtener()).rejects.toMatchObject(caido);
  expect(fabrica.para('PACIENTES').circuitoAbierto).toBe(true);
  await jest.advanceTimersByTimeAsync(29999);
  m1.responder(200, tutor);
  await expect(obtener()).rejects.toMatchObject(caido);
  expect(m1.llamadas).toHaveLength(5);
  await jest.advanceTimersByTimeAsync(1);
  await expect(obtener()).resolves.toEqual(tutor);
  expect(m1.llamadas).toHaveLength(6);
  expect(fabrica.para('PACIENTES').circuitoAbierto).toBe(false);
});
