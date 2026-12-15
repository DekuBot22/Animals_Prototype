// Feature M3-002
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { RecargosService } from '../../src/application/services/configuracion/recargos.service';
import type { CategoriaServicio } from '../../src/domain/model/configuracion/regla-recargo';
import { prepararAppFiscal } from '../support/configuracion-fiscal';
import { NOCHE, FESTIVO, recargosEnMemoria } from '../support/recargos';

const ruta = '/admin/recargos';
const memoria = recargosEnMemoria();
let fiscal: Awaited<ReturnType<typeof prepararAppFiscal>>;
let clinicaId: string;
let admin: string;
beforeAll(async () => {
  fiscal = await prepararAppFiscal(undefined, undefined, memoria);
  await fiscal.iniciar();
}, 60000);
afterAll(async () => {
  await fiscal?.cerrar();
}, 60000);
beforeEach(() => {
  clinicaId = randomUUID();
  admin = fiscal.token(clinicaId);
});
const http = () => request(fiscal.app.getHttpServer());
const guardar = (datos: object = NOCHE, tipo = 'NOCTURNO') =>
  http()
    .put(ruta + '/' + tipo)
    .set('Authorization', admin)
    .send(datos);
const listar = (token = admin) => http().get(ruta).set('Authorization', token);
const simular = (fechaHora: string, categoriaServicio = 'URGENCIA', token = admin) =>
  http()
    .get(ruta + '/simulacion')
    .set('Authorization', token)
    .query({ fechaHora, categoriaServicio });
const calcular = (fecha: string, categoria: CategoriaServicio = 'URGENCIA') =>
  fiscal.app.get(RecargosService).recargo(clinicaId, categoria, new Date(fecha), 'America/Bogota');
const sinRecargo = { tipo: null, porcentaje: '0.00' };
const nocturno = { tipo: 'NOCTURNO', porcentaje: '30.00' };

it('Simulación', async () => {
  await guardar().expect(200);
  const antes = (await listar().expect(200)).body;
  const crear = jest.spyOn(memoria.reglas, 'crear');
  const actualizar = jest.spyOn(memoria.reglas, 'actualizar');
  try {
    await simular('2026-12-22T06:30:00-05:00', 'CONSULTA').expect(200, nocturno);
    expect(crear).not.toHaveBeenCalled();
    expect(actualizar).not.toHaveBeenCalled();
    await listar().expect(200, antes);
  } finally {
    crear.mockRestore();
    actualizar.mockRestore();
  }
});
it('NFR-001 la simulación usa la zona del token aunque difiera del offset recibido', async () => {
  await guardar().expect(200);
  const fecha = '2026-12-22T11:30:00Z';
  await simular(fecha).expect(200, nocturno);
  await simular(
    fecha,
    'URGENCIA',
    fiscal.token(clinicaId, 'ADMIN_CLINICA', undefined, 'Europe/Madrid'),
  ).expect(200, sinRecargo);
});
it.each(['2026-12-22T06:30:00', '2026-02-30T00:00:00Z', '2026-12-22T06:30:00+25:00'])(
  'Rechaza fecha sin offset o inválida %s',
  async (fecha) => {
    expect((await simular(fecha).expect(400)).body.codigoError).toBe('DATOS_INVALIDOS');
  },
);
it.each(['PRODUCTO', 'ESTANCIA', 'OTRA'])(
  'Simulación rechaza %s antes de invocar el servicio',
  async (categoria) => {
    const consulta = jest.spyOn(fiscal.app.get(RecargosService), 'recargo');
    try {
      expect((await simular('2026-12-22T06:30:00Z', categoria).expect(400)).body.codigoError).toBe(
        'DATOS_INVALIDOS',
      );
      expect(consulta).not.toHaveBeenCalled();
    } finally {
      consulta.mockRestore();
    }
  },
);

it('Nocturno', async () => {
  await guardar().expect(200);
  const fecha = '2026-12-22T22:55:00-05:00';
  expect((await calcular(fecha))?.porcentaje.toFixed(2)).toBe('30.00');
  await simular(fecha).expect(200, nocturno);
});
it('Ambos', async () => {
  await guardar().expect(200);
  await guardar(FESTIVO, 'FESTIVO').expect(200);
  const fecha = '2026-12-25T23:00:00-05:00';
  expect((await calcular(fecha))?.porcentaje.toFixed(2)).toBe('30.00');
  await simular(fecha).expect(200, nocturno);
  await guardar({ ...FESTIVO, porcentaje: '30.01', version: 1 }, 'FESTIVO').expect(200);
  expect((await calcular(fecha))?.tipo).toBe('FESTIVO');
  await simular(fecha).expect(200, { tipo: 'FESTIVO', porcentaje: '30.01' });
  await simular('2026-12-26T00:00:00-05:00').expect(200, nocturno);
});
it('El cero activo conserva su tipo y se distingue de una regla ausente', async () => {
  const fecha = '2026-12-22T22:55:00-05:00';
  await simular(fecha).expect(200, sinRecargo);
  await guardar({ ...NOCHE, porcentaje: '0' }).expect(200);
  await simular(fecha).expect(200, { tipo: 'NOCTURNO', porcentaje: '0.00' });
});
it('Usa la hora local incluso con un desplazamiento histórico que incluye segundos', async () => {
  await guardar().expect(200);
  await simular('1890-01-01T04:00:00Z').expect(200, nocturno);
});
it('Categoría excluida', async () => {
  await guardar({ ...NOCHE, categoriasServicio: ['URGENCIA'] }).expect(200);
  const fecha = '2026-12-22T23:00:00-05:00';
  expect(await calcular(fecha, 'VACUNACION')).toBeNull();
  await simular(fecha, 'VACUNACION').expect(200, sinRecargo);
});
it('Horas inválidas', async () => {
  const { body } = await guardar({ ...NOCHE, horaFin: '19:00' }).expect(400);
  expect(body).toMatchObject({
    codigoError: 'RECARGO_INVALIDO',
    mensaje: 'La regla de recargo no es válida (horas, porcentaje o categorías).',
  });
  await listar().expect(200, { items: [] });
});
it('Desactivar', async () => {
  await guardar().expect(200);
  const fecha = '2026-12-22T23:00:00-05:00';
  const anterior = await calcular(fecha);
  await guardar({ ...NOCHE, activa: false, version: 1 }).expect(200);
  expect(await calcular(fecha)).toBeNull();
  await simular(fecha).expect(200, sinRecargo);
  expect(anterior?.porcentaje.toFixed(2)).toBe('30.00');
});
it('Lista sin siembra, dos versiones independientes, sin filtrar datos a otra clínica', async () => {
  await listar().expect(200, { items: [] });
  const primera = { ...NOCHE, ...nocturno, version: 1 };
  await guardar().expect(200, primera);
  await listar().expect(200, { items: [primera] });
  await guardar(FESTIVO, 'FESTIVO').expect(200);
  const segunda = { ...FESTIVO, tipo: 'FESTIVO', porcentaje: '25.00', version: 1 };
  await listar().expect(200, { items: [primera, segunda] });
  await listar(fiscal.token(randomUUID())).expect(200, { items: [] });
  await guardar({ ...FESTIVO, version: 1, incluyeDomingos: true }, 'FESTIVO').expect(200, {
    ...segunda,
    version: 2,
    incluyeDomingos: true,
  });
  await listar().expect(200, {
    items: [primera, { ...segunda, version: 2, incluyeDomingos: true }],
  });
});
it('Versión sin fila, omitida o anterior da conflicto', async () => {
  const conflicto = async (datos: object) =>
    expect((await guardar(datos).expect(409)).body.codigoError).toBe('VERSION_EN_CONFLICTO');
  await conflicto({ ...NOCHE, version: 1 });
  await guardar().expect(200);
  await conflicto(NOCHE);
  await conflicto({ ...NOCHE, version: 0 });
  await conflicto({ ...NOCHE, version: 2147483648 });
  await guardar({ ...NOCHE, version: 1 }).expect(200);
  await conflicto({ ...NOCHE, version: 1 });
});
it.each([
  ['NOCTURNO', { horaInicio: '7:00' }],
  ['NOCTURNO', { horaInicio: '24:00' }],
  ['NOCTURNO', { horaFin: '00:60' }],
  ['NOCTURNO', { horaFin: undefined }],
  ['NOCTURNO', { incluyeDomingos: false }],
  ['NOCTURNO', { activa: undefined }],
  ['NOCTURNO', { categoriasServicio: undefined }],
  ['NOCTURNO', { categoriasServicio: ['PRODUCTO'] }],
  ['NOCTURNO', { porcentaje: undefined }],
  ['NOCTURNO', { porcentaje: 1 }],
  ['NOCTURNO', { porcentaje: '1e2' }],
  ['NOCTURNO', { version: null }],
  ['NOCTURNO', { otra: true }],
  ['OTRO', {}],
  ['FESTIVO', { incluyeDomingos: undefined }],
  ['FESTIVO', { horaInicio: '10:00' }],
  ['FESTIVO', { horaFin: null }],
] as const)('Datos inválidos en %s %j', async (tipo, parcial) => {
  const { body } = await guardar(
    { ...(tipo === 'FESTIVO' ? FESTIVO : NOCHE), ...parcial },
    tipo,
  ).expect(400);
  expect(body.codigoError).toBe('DATOS_INVALIDOS');
  expect(body.detalles.length).toBeGreaterThan(0);
});
it.each([[], ['URGENCIA', 'URGENCIA']].map((categoriasServicio) => ({ categoriasServicio })))(
  'Categorías vacías o repetidas %j',
  async (parcial) => {
    expect((await guardar({ ...NOCHE, ...parcial }).expect(400)).body.codigoError).toBe(
      'RECARGO_INVALIDO',
    );
  },
);
it.each(['-0.01', '100.01', '0.000'])('Porcentaje inválido %s', async (porcentaje) => {
  expect((await guardar({ ...NOCHE, porcentaje }).expect(400)).body).toMatchObject({
    codigoError: 'PORCENTAJE_INVALIDO',
    mensaje: 'El porcentaje debe estar entre 0 y 100 con máximo 2 decimales.',
  });
});
it('Exige autenticación y ADMIN_CLINICA en las tres rutas', async () => {
  for (const operacion of [
    () => http().get(ruta),
    () =>
      http()
        .put(ruta + '/NOCTURNO')
        .send(NOCHE),
    () => http().get(ruta + '/simulacion'),
  ]) {
    await operacion().expect(401);
    await operacion().set('Authorization', fiscal.token(clinicaId, 'CAJERO')).expect(403);
  }
});
it('OpenAPI documenta autorización, rol, cabeceras, ejemplos y errores', async () => {
  const { body } = await http().get('/docs-json').expect(200);
  for (const [path, metodo] of [
    [ruta, 'get'],
    [ruta + '/{tipo}', 'put'],
    [ruta + '/simulacion', 'get'],
  ]) {
    const op = body.paths[path][metodo];
    expect(op.description).toContain('ADMIN_CLINICA');
    expect(op.security).toContainEqual({ bearer: [] });
    expect(op.parameters).toContainEqual(expect.objectContaining({ name: 'X-Correlacion-Id' }));
    expect(op.responses['200'].content['application/json'].example).toBeDefined();
    expect(op.responses['403'].description).toContain('PROHIBIDO');
  }
  expect(body.paths[ruta + '/{tipo}'].put.responses['409'].description).toContain(
    'VERSION_EN_CONFLICTO',
  );
});
