// Feature M2-004
// Feature M2-005
import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import {
  AUTORIZACION,
  CORRELACION,
  errorApi,
  iniciarStubPacientes,
  responder,
  SERVICIO_AGENDA,
  SERVICIO_ID,
  SERVICIO_M1,
  SIN_PACIENTES,
} from '../support/pacientes';

let resolver: (url: URL, res: ServerResponse) => void;
let stub: Awaited<ReturnType<typeof iniciarStubPacientes>>;
const rutaServicio = '/api/servicios/' + SERVICIO_ID;

beforeEach(async () => {
  resolver = (_, res) => responder(res, 200, SERVICIO_M1);
  stub = await iniciarStubPacientes((url, res) => resolver(url, res));
});

afterEach(async () => {
  await stub?.cerrar();
});

it('Agendables incluye los seis servicios con su duración y envía los filtros y las cabeceras', async () => {
  const items = Array.from({ length: 6 }, (_, i) => ({
    ...SERVICIO_M1,
    servicioId: randomUUID(),
    codigo: 'CONS-' + (i + 1),
    duracionMin: (i + 1) * 5,
  }));
  resolver = (url, res) =>
    responder(res, 200, url.pathname === rutaServicio ? SERVICIO_M1 : { items });
  await stub.enPeticion(async () => {
    await expect(stub.cliente.listarServicios({ q: 'cons', agendable: true })).resolves.toEqual({
      items: items.map(({ servicioId, codigo, nombre, duracionMin }) => ({
        servicioId,
        codigo,
        nombre,
        duracionMin,
      })),
    });
    await expect(stub.cliente.obtenerServicio(SERVICIO_ID)).resolves.toEqual({
      ...SERVICIO_AGENDA,
      agendable: true,
    });
  });
  expect(stub.peticiones.map(({ url }) => url.pathname)).toEqual(['/api/servicios', rutaServicio]);
  expect(Object.fromEntries(stub.peticiones[0].url.searchParams)).toEqual({
    q: 'cons',
    agendable: 'true',
  });
  for (const { headers } of stub.peticiones) {
    expect(headers).toMatchObject({
      authorization: AUTORIZACION,
      'x-modulo-cliente': 'AGENDA',
      'x-correlacion-id': CORRELACION,
    });
  }
});

it.each([true, false])(
  'conserva agendable=%s en el detalle sin copiar precios',
  async (agendable) => {
    resolver = (_, res) => responder(res, 200, { ...SERVICIO_M1, agendable });
    await expect(stub.enPeticion(() => stub.cliente.obtenerServicio(SERVICIO_ID))).resolves.toEqual(
      {
        ...SERVICIO_AGENDA,
        agendable,
      },
    );
  },
);

it.each([undefined, null, 'false', 0])(
  'traduce a 424 agendable inválido (%s) en el detalle',
  async (agendable) => {
    resolver = (_, res) => responder(res, 200, { ...SERVICIO_M1, agendable });
    await expect(
      stub.enPeticion(() => stub.cliente.obtenerServicio(SERVICIO_ID)),
    ).rejects.toMatchObject(SIN_PACIENTES);
  },
);

it('Archivado conserva SERVICIO_NO_ENCONTRADO', async () => {
  resolver = (_, res) =>
    responder(
      res,
      404,
      errorApi('SERVICIO_NO_ENCONTRADO', 'El servicio no existe o está archivado.', rutaServicio),
    );
  await expect(
    stub.enPeticion(() => stub.cliente.obtenerServicio(SERVICIO_ID)),
  ).rejects.toMatchObject({
    http: 404,
    codigo: 'SERVICIO_NO_ENCONTRADO',
    message: 'El servicio no existe o está archivado.',
  });
  expect(stub.peticiones).toHaveLength(1);
  expect(stub.base.circuitoAbierto).toBe(false);
});

it('M1 caído devuelve 424 cuando el catálogo excede el timeout', async () => {
  resolver = () => undefined;
  await expect(
    stub.enPeticion(() => stub.cliente.listarServicios({ agendable: true })),
  ).rejects.toMatchObject(SIN_PACIENTES);
});

it('traduce HTTP 503 a 424', async () => {
  resolver = (_, res) => responder(res, 503, {});
  await expect(
    stub.enPeticion(() => stub.cliente.obtenerServicio(SERVICIO_ID)),
  ).rejects.toMatchObject(SIN_PACIENTES);
});

it('acepta una categoría desconocida y campos de precio ajenos a Agenda en el catálogo paginado', async () => {
  const servicio = {
    ...SERVICIO_M1,
    categoria: 'NUEVA_CATEGORIA',
    categoriaImpuesto: 'NUEVO_IMPUESTO',
    precioBase: 60000,
    preciosPorTamano: null,
  };
  const paginacion = { pagina: 2, tamanoPagina: 10, total: 11 };
  resolver = (_, res) => responder(res, 200, { items: [servicio], ...paginacion });
  await expect(stub.enPeticion(() => stub.cliente.listarServicios())).resolves.toEqual({
    items: [{ servicioId: SERVICIO_ID, ...SERVICIO_AGENDA }],
    ...paginacion,
  });
});

it.each([
  ['items ausente', {}],
  ['servicioId que no es UUID', { items: [{ ...SERVICIO_M1, servicioId: 'abc' }] }],
  ['duracionMin igual a cero', { items: [{ ...SERVICIO_M1, duracionMin: 0 }] }],
  ['duracionMin negativa', { items: [{ ...SERVICIO_M1, duracionMin: -1 }] }],
  ['duracionMin fraccionaria', { items: [{ ...SERVICIO_M1, duracionMin: 12.5 }] }],
  ['código ausente', { items: [{ ...SERVICIO_M1, codigo: undefined }] }],
  ['nombre ausente', { items: [{ ...SERVICIO_M1, nombre: undefined }] }],
  ['paginación incompleta', { items: [SERVICIO_M1], pagina: 1 }],
  ['tamaño de página inválido', { items: [SERVICIO_M1], pagina: 1, tamanoPagina: 101, total: 1 }],
])('traduce a 424 un catálogo con %s', async (_, cuerpo) => {
  resolver = (_url, res) => responder(res, 200, cuerpo);
  await expect(stub.enPeticion(() => stub.cliente.listarServicios())).rejects.toMatchObject(
    SIN_PACIENTES,
  );
});
