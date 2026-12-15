// Feature M3-001
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { NumeracionService } from '../../src/application/services/configuracion/numeracion.service';
import { TarifasImpuestoService } from '../../src/application/services/configuracion/tarifas-impuesto.service';
import {
  TRANSACCION_PORT,
  type TransaccionPort,
} from '../../src/domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import {
  conClinica,
  EMISOR,
  FACTURA,
  HOY,
  prepararAppFiscal,
  relojFijo,
} from '../support/configuracion-fiscal';

const EMISOR_URL = '/admin/configuracion-fiscal';
const IMPUESTOS_URL = '/admin/impuestos';
const NUMERACIONES_URL = '/admin/numeraciones';

let fiscal: Awaited<ReturnType<typeof prepararAppFiscal>>;
let ahora: Date;
let clinicaId: string;
let admin: string;

beforeAll(async () => {
  fiscal = await prepararAppFiscal({ ahora: () => ahora });
  await fiscal.iniciar();
});
afterAll(async () => {
  await fiscal?.cerrar();
});
beforeEach(() => {
  ahora = relojFijo();
  clinicaId = randomUUID();
  admin = fiscal.token(clinicaId);
});

const http = () => request(fiscal.app.getHttpServer());
const guardarEmisor = (datos: object = EMISOR) =>
  http().put(EMISOR_URL).set('Authorization', admin).send(datos);
const guardarTarifa = (parcial: Record<string, unknown> = {}) =>
  http()
    .post(IMPUESTOS_URL)
    .set('Authorization', admin)
    .send({ categoria: 'GENERAL', porcentaje: '20', vigenteDesde: HOY, ...parcial });
const altaNumeracion = (datos: object = FACTURA) =>
  http().post(NUMERACIONES_URL).set('Authorization', admin).send(datos);
const listado = (ruta: string) => http().get(ruta).set('Authorization', admin);
const enClinica = <T>(trabajo: () => T) =>
  conClinica(fiscal.app.get(ContextoPeticionService), trabajo, clinicaId);
const tarifas = () => fiscal.app.get(TarifasImpuestoService);
const siguiente = (fecha = HOY) =>
  enClinica(() =>
    fiscal.app
      .get<TransaccionPort>(TRANSACCION_PORT)
      .ejecutar((tx) =>
        fiscal.app.get(NumeracionService).siguiente(clinicaId, 'FACTURA', fecha, tx),
      ),
  );

it('Emisor: guarda y recupera datos, actualiza con versión y queda listo con numeración y tarifas', async () => {
  const vacio = await listado(EMISOR_URL).expect(404);
  expect(vacio.body.codigoError).toBe('CONFIGURACION_FISCAL_NO_ENCONTRADA');
  expect((await guardarEmisor().expect(200)).body).toEqual({ ...EMISOR, version: 1 });
  expect((await listado(EMISOR_URL).expect(200)).body).toEqual({ ...EMISOR, version: 1 });
  expect((await guardarEmisor(EMISOR).expect(409)).body.codigoError).toBe('VERSION_EN_CONFLICTO');
  expect(
    (await guardarEmisor({ ...EMISOR, version: 1, razonSocial: 'Patitas Norte' }).expect(200)).body,
  ).toMatchObject({ razonSocial: 'Patitas Norte', version: 2 });
  expect((await guardarEmisor({ ...EMISOR, version: 1 }).expect(409)).body.codigoError).toBe(
    'VERSION_EN_CONFLICTO',
  );
  await altaNumeracion().expect(201);
  await expect(
    enClinica(() => tarifas().verificarPuedeFacturar(clinicaId)),
  ).resolves.toBeUndefined();
});

it('NIT inválido: devuelve el código y mensaje de la spec', async () => {
  const { body } = await guardarEmisor({ ...EMISOR, digitoVerificacion: '5' }).expect(400);
  expect(body).toMatchObject({
    codigoError: 'NIT_INVALIDO',
    mensaje: 'El NIT o su dígito de verificación no son válidos.',
  });
});

it.each([
  ['version 1.5', { ...EMISOR, version: 1.5 }, 'version'],
  ['razón social con solo espacios', { ...EMISOR, razonSocial: '   ' }, 'razonSocial'],
  ['cuerpo vacío', {}, 'razonSocial'],
] as const)('Emisor rechaza %s como DATOS_INVALIDOS', async (_caso, datos, campo) => {
  const { body } = await guardarEmisor(datos).expect(400);
  expect(body).toMatchObject({
    codigoError: 'DATOS_INVALIDOS',
    detalles: expect.arrayContaining([expect.objectContaining({ campo })]),
  });
});

it('Numeración: queda activa y los primeros números son FE-1 y FE-2', async () => {
  const { body } = await altaNumeracion().expect(201);
  expect((await listado(NUMERACIONES_URL).expect(200)).body.items).toEqual([
    { ...FACTURA, ...body, activa: true, ultimoNumero: null, tieneClaveTecnica: false },
  ]);
  await expect(siguiente()).resolves.toEqual({
    resolucionId: body.resolucionId,
    prefijo: 'FE',
    numero: 1,
  });
  await expect(siguiente()).resolves.toMatchObject({ prefijo: 'FE', numero: 2 });
  expect((await listado(NUMERACIONES_URL).expect(200)).body.items[0].ultimoNumero).toBe(2);
});

it('Nueva numeración: desactiva la anterior de Factura y conserva la de Nota crédito', async () => {
  const anterior = (await altaNumeracion().expect(201)).body.resolucionId;
  const nota = (
    await altaNumeracion({
      tipoDocumento: 'NOTA_CREDITO',
      prefijo: 'NC',
      rangoDesde: 1,
      rangoHasta: 10,
    }).expect(201)
  ).body.resolucionId;
  const nueva = (await altaNumeracion({ ...FACTURA, prefijo: 'FB' }).expect(201)).body.resolucionId;
  const { body } = await listado(NUMERACIONES_URL).expect(200);
  const estados = Object.fromEntries(
    body.items.map((fila: { resolucionId: string; activa: boolean }) => [
      fila.resolucionId,
      fila.activa,
    ]),
  );
  expect(estados).toEqual({ [anterior]: false, [nueva]: true, [nota]: true });
});

it.each([
  ['prefijo en minúsculas', { prefijo: 'fe' }],
  ['prefijo de cinco letras', { prefijo: 'ABCDE' }],
  ['rango desde cero', { rangoDesde: 0 }],
  ['rango desde mayor que rango hasta', { rangoDesde: 5001 }],
  ['nota crédito vencida', { tipoDocumento: 'NOTA_CREDITO', vigenteHasta: '2026-12-30' }],
] as const)('Numeración rechaza %s como RESOLUCION_INVALIDA', async (_caso, datos) => {
  const { body } = await altaNumeracion({ ...FACTURA, ...datos }).expect(400);
  expect(body.codigoError).toBe('RESOLUCION_INVALIDA');
});

it('Numeración rechaza el inicio de vigencia posterior al fin e identifica el campo', async () => {
  const { body } = await altaNumeracion({
    ...FACTURA,
    vigenteDesde: HOY,
    vigenteHasta: '2026-12-30',
  }).expect(400);
  expect(body).toMatchObject({
    codigoError: 'RESOLUCION_INVALIDA',
    detalles: [
      {
        campo: 'vigenteHasta',
        problema: 'El fin de la vigencia debe ser igual o posterior al inicio.',
      },
    ],
  });
});

it.each(['FACTURA', 'NOTA_CREDITO'] as const)(
  'Vigencia futura: %s rechaza el día siguiente según la fecha local y conserva la numeración vigente',
  async (tipoDocumento) => {
    const { body: anterior } = await altaNumeracion({ ...FACTURA, tipoDocumento }).expect(201);
    const { body } = await altaNumeracion({
      ...FACTURA,
      tipoDocumento,
      prefijo: 'FB',
      vigenteDesde: '2027-01-01',
    }).expect(400);
    expect(body.codigoError).toBe('RESOLUCION_INVALIDA');
    expect((await listado(NUMERACIONES_URL).expect(200)).body.items).toEqual([
      expect.objectContaining({ resolucionId: anterior.resolucionId, activa: true }),
    ]);
  },
);

it.each([
  ['numeroResolucion', 'ABC'],
  ['numeroResolucion', ''],
  ['numeroResolucion', '9'.repeat(21)],
  ['claveTecnica', ''],
  ['claveTecnica', 'X'.repeat(201)],
  ['claveTecnica', ' clave'],
  ['claveTecnica', 'clave '],
])('Numeración devuelve DATOS_INVALIDOS en %s con valor inválido «%s»', async (campo, valor) => {
  const { body } = await altaNumeracion({ ...FACTURA, [campo]: valor }).expect(400);
  expect(body).toMatchObject({
    codigoError: 'DATOS_INVALIDOS',
    detalles: expect.arrayContaining([expect.objectContaining({ campo })]),
  });
});

it.each([1, 20])(
  'Numeración acepta el límite de %i dígitos y clave técnica dentro de su límite',
  async (longitud) => {
    await altaNumeracion({
      ...FACTURA,
      numeroResolucion: '9'.repeat(longitud),
      claveTecnica: 'X'.repeat(longitud === 1 ? 1 : 200),
    }).expect(201);
  },
);

it('Siembra: el cajero puede leer los 19.00 y 5.00 y el administrador puede programar', async () => {
  const { body } = await http()
    .get(IMPUESTOS_URL)
    .set('Authorization', fiscal.token(clinicaId, 'CAJERO'))
    .expect(200);
  expect(body.items).toEqual([
    { categoria: 'GENERAL', porcentaje: '19.00', vigenteDesde: HOY },
    { categoria: 'REDUCIDA', porcentaje: '5.00', vigenteDesde: HOY },
  ]);
  await guardarTarifa().expect(201);
  expect((await listado(IMPUESTOS_URL).expect(200)).body.items[0].porcentaje).toBe('20.00');
});

it('Cambio programado: 19 el 31 de diciembre y 20 el 1 de enero sin modificar filas anteriores', async () => {
  await guardarEmisor().expect(200);
  await listado(IMPUESTOS_URL).expect(200);
  const anterior = [...(fiscal.memoria.tarifas.get(clinicaId) ?? [])];
  await guardarTarifa({ vigenteDesde: '2027-01-01' }).expect(201);
  expect(fiscal.memoria.tarifas.get(clinicaId)).toEqual(expect.arrayContaining(anterior));
  await enClinica(async () => {
    expect((await tarifas().porcentaje(clinicaId, 'GENERAL', HOY)).toFixed(2)).toBe('19.00');
    expect((await tarifas().porcentaje(clinicaId, 'GENERAL', '2027-01-01')).toFixed(2)).toBe(
      '20.00',
    );
  });
  ahora = new Date('2027-01-01T05:00:00.000Z');
  const { body } = await listado(IMPUESTOS_URL).expect(200);
  expect(body.items).toEqual([
    { categoria: 'GENERAL', porcentaje: '20.00', vigenteDesde: '2027-01-01' },
    { categoria: 'REDUCIDA', porcentaje: '5.00', vigenteDesde: HOY },
  ]);
});

it('No responsable: las cuatro categorías se liquidan al cero por ciento', async () => {
  await guardarEmisor({ ...EMISOR, responsableIva: false }).expect(200);
  await enClinica(async () => {
    for (const categoria of ['GENERAL', 'REDUCIDA', 'EXENTO', 'EXCLUIDO'] as const) {
      expect((await tarifas().porcentaje(clinicaId, categoria, HOY)).isZero()).toBe(true);
    }
  });
});

it.each(['EXENTO', 'EXCLUIDO'] as const)(
  '%s siempre vale cero y no se configura',
  async (categoria) => {
    await guardarEmisor().expect(200);
    expect((await guardarTarifa({ categoria }).expect(400)).body.codigoError).toBe(
      'DATOS_INVALIDOS',
    );
    expect((await enClinica(() => tarifas().porcentaje(clinicaId, categoria, HOY))).isZero()).toBe(
      true,
    );
    expect(
      (await listado(IMPUESTOS_URL).expect(200)).body.items.map(
        (fila: { categoria: string }) => fila.categoria,
      ),
    ).toEqual(['GENERAL', 'REDUCIDA']);
  },
);

it('Vigencia pasada: rechaza una tarifa que comienza antes de hoy en la clínica', async () => {
  const r = await guardarTarifa({ vigenteDesde: '2026-12-30' }).expect(400);
  expect(r.body.codigoError).toBe('VIGENCIA_INVALIDA');
  await guardarTarifa({ vigenteDesde: HOY }).expect(201);
});

it.each([
  [20, 'DATOS_INVALIDOS'],
  ['veinte', 'DATOS_INVALIDOS'],
  ['-0.01', 'PORCENTAJE_INVALIDO'],
  ['100.01', 'PORCENTAJE_INVALIDO'],
  ['20.000', 'PORCENTAJE_INVALIDO'],
])('Porcentaje %s devuelve %s', async (porcentaje, codigoError) => {
  expect((await guardarTarifa({ porcentaje }).expect(400)).body.codigoError).toBe(codigoError);
});

it('Campos y forma: valida datos obligatorios, fecha local, rango seguro y clave técnica', async () => {
  expect((await guardarEmisor({ ...EMISOR, version: 1 }).expect(409)).body.codigoError).toBe(
    'VERSION_EN_CONFLICTO',
  );
  expect(
    (await guardarEmisor({ ...EMISOR, email: 'sin-arroba' }).expect(400)).body.codigoError,
  ).toBe('DATOS_INVALIDOS');
  await guardarEmisor({ ...EMISOR, facturacionElectronicaActiva: true }).expect(200);
  expect((await altaNumeracion().expect(400)).body.codigoError).toBe('DATOS_INVALIDOS');
  await altaNumeracion({ ...FACTURA, claveTecnica: 'CLAVE-DE-PRUEBA' }).expect(201);
  const listadoNumeracion = await listado(NUMERACIONES_URL).expect(200);
  expect(listadoNumeracion.body.items[0].tieneClaveTecnica).toBe(true);
  expect(listadoNumeracion.text).not.toContain('CLAVE-DE-PRUEBA');
  expect(listadoNumeracion.body.items[0]).not.toHaveProperty('claveTecnica');
  expect(
    (
      await altaNumeracion({
        ...FACTURA,
        claveTecnica: 'prueba',
        rangoHasta: Number.MAX_SAFE_INTEGER + 1,
      }).expect(400)
    ).body.codigoError,
  ).toBe('RESOLUCION_INVALIDA');
  expect(
    (
      await altaNumeracion({
        ...FACTURA,
        claveTecnica: 'prueba',
        vigenteHasta: '2026-12-29',
      }).expect(400)
    ).body.codigoError,
  ).toBe('RESOLUCION_INVALIDA');
  expect(
    (
      await altaNumeracion({
        ...FACTURA,
        claveTecnica: 'prueba',
        fechaResolucion: '2026-02-30',
      }).expect(400)
    ).body.codigoError,
  ).toBe('DATOS_INVALIDOS');
});

it('Autorización: al cajero solo se le permite leer impuestos sin sede', async () => {
  const cajero = fiscal.token(clinicaId, 'CAJERO');
  await http().get(IMPUESTOS_URL).expect(401);
  await http().get(IMPUESTOS_URL).set('Authorization', cajero).expect(200);
  await http().post(IMPUESTOS_URL).set('Authorization', cajero).send({}).expect(403);
  await http().get(EMISOR_URL).set('Authorization', cajero).expect(403);
  await http().put(EMISOR_URL).set('Authorization', cajero).send(EMISOR).expect(403);
  await http().get(NUMERACIONES_URL).set('Authorization', cajero).expect(403);
  await http().post(NUMERACIONES_URL).set('Authorization', cajero).send(FACTURA).expect(403);
});

it('OpenAPI: publica las seis operaciones y documenta seguridad, cabecera, ejemplos, roles y errores', async () => {
  const { body } = await http().get('/docs-json').expect(200);
  for (const [ruta, escritura] of [
    [EMISOR_URL, 'put'],
    [IMPUESTOS_URL, 'post'],
    [NUMERACIONES_URL, 'post'],
  ]) {
    for (const metodo of ['get', escritura]) {
      const operacion = body.paths[ruta][metodo];
      expect(operacion.security).toContainEqual({ bearer: [] });
      expect(operacion.description).toContain('ADMIN_CLINICA');
      expect(operacion.parameters).toContainEqual(
        expect.objectContaining({ name: 'X-Correlacion-Id' }),
      );
      expect(operacion.responses['403']).toHaveProperty('description', 'PROHIBIDO');
      expect(
        operacion.responses[metodo === 'post' ? '201' : '200'].content['application/json'],
      ).toHaveProperty('example');
    }
  }
  expect(body.paths[IMPUESTOS_URL].get.description).toContain('CAJERO');
  expect(body.paths[EMISOR_URL].put.responses['409'].description).toBe('VERSION_EN_CONFLICTO');
});
