// Feature M2-003
import type { ServerResponse } from 'node:http';
import {
  AUTORIZACION,
  CORRELACION,
  errorApi,
  FICHA_PACIENTE,
  iniciarStubPacientes,
  MASCOTA_ID,
  PAGINA_PACIENTES,
  responder,
  SERVICIO_ID,
  SIN_PACIENTES,
  TUTOR,
  TUTOR_ID,
} from '../support/pacientes';

let resolver: (url: URL, res: ServerResponse) => void;
let stub: Awaited<ReturnType<typeof iniciarStubPacientes>>;
const consulta = { q: 'lun', pagina: 1, tamanoPagina: 20 };
const rutaFicha = '/api/pacientes/' + MASCOTA_ID;

beforeEach(async () => {
  resolver = (url, res) => {
    if (url.pathname === rutaFicha) responder(res, 200, FICHA_PACIENTE);
    else if (url.pathname === '/api/tutores/' + TUTOR_ID) responder(res, 200, TUTOR);
    else responder(res, 200, PAGINA_PACIENTES);
  };
  stub = await iniciarStubPacientes((url, res) => resolver(url, res));
});

afterEach(async () => {
  await stub?.cerrar();
});

it('Búsqueda devuelve las dos mascotas, sus tutores y sus estados', async () => {
  await expect(stub.enPeticion(() => stub.cliente.buscarMascotas(consulta))).resolves.toEqual(
    PAGINA_PACIENTES,
  );
  expect(stub.peticiones[0].url.pathname).toBe('/api/pacientes');
  expect(Object.fromEntries(stub.peticiones[0].url.searchParams)).toEqual({
    q: 'lun',
    pagina: '1',
    tamanoPagina: '20',
  });
});

it('Ficha trae la alergia a penicilina, tutor, contacto y aceptaRecordatorios', async () => {
  await expect(stub.enPeticion(() => stub.cliente.obtenerFicha(MASCOTA_ID))).resolves.toEqual(
    FICHA_PACIENTE,
  );
  expect(stub.peticiones.map(({ url }) => url.pathname)).toEqual([rutaFicha]);
});

it('Tutor consulta la ruta de M1 y conserva el código de negocio cuando falta', async () => {
  const ruta = '/api/tutores/' + TUTOR_ID;
  await expect(stub.enPeticion(() => stub.cliente.obtenerTutor(TUTOR_ID))).resolves.toEqual(TUTOR);
  resolver = (_, res) =>
    responder(res, 404, errorApi('TUTOR_NO_ENCONTRADO', 'El tutor no existe en la clínica.', ruta));
  await expect(stub.enPeticion(() => stub.cliente.obtenerTutor(TUTOR_ID))).rejects.toMatchObject({
    http: 404,
    codigo: 'TUTOR_NO_ENCONTRADO',
    message: 'El tutor no existe en la clínica.',
  });
  expect(stub.peticiones.map(({ url }) => url.pathname)).toEqual([ruta, ruta]);
});

it('No existe conserva el 404, sin reintentar ni abrir el circuito', async () => {
  resolver = (_, res) =>
    responder(
      res,
      404,
      errorApi('MASCOTA_NO_ENCONTRADA', 'La mascota no existe en la clínica.', rutaFicha),
    );
  for (let i = 1; i <= 6; i++) {
    await expect(
      stub.enPeticion(() => stub.cliente.obtenerFicha(MASCOTA_ID)),
    ).rejects.toMatchObject({
      http: 404,
      codigo: 'MASCOTA_NO_ENCONTRADA',
      message: 'La mascota no existe en la clínica.',
    });
    expect(stub.peticiones).toHaveLength(i);
    expect(stub.base.circuitoAbierto).toBe(false);
  }
});

it('M1 caído traduce el timeout predeterminado de 500 ms a 424', async () => {
  resolver = (_, res) => {
    const demora = setTimeout(() => responder(res, 200, PAGINA_PACIENTES), 650);
    res.once('close', () => clearTimeout(demora));
  };
  await expect(stub.enPeticion(() => stub.cliente.buscarMascotas(consulta))).rejects.toMatchObject(
    SIN_PACIENTES,
  );
  expect(stub.peticiones).toHaveLength(1);
});

it.each([403, 500])('interpreta HTTP %d como 424', async (estado) => {
  resolver = (_, res) =>
    responder(res, estado, errorApi('ERROR_INTERNO', 'Dato interno', rutaFicha));
  await expect(stub.enPeticion(() => stub.cliente.obtenerFicha(MASCOTA_ID))).rejects.toMatchObject(
    SIN_PACIENTES,
  );
});

it('traduce el error de red a 424', async () => {
  resolver = (_, res) => res.destroy();
  await expect(stub.enPeticion(() => stub.cliente.obtenerFicha(MASCOTA_ID))).rejects.toMatchObject(
    SIN_PACIENTES,
  );
});

it('Cuerpo malformado en un 200 responde 424', async () => {
  resolver = (_, res) =>
    responder(res, 200, {
      ...FICHA_PACIENTE,
      tutor: { ...FICHA_PACIENTE.tutor, aceptaRecordatorios: 'sí' },
    });
  await expect(stub.enPeticion(() => stub.cliente.obtenerFicha(MASCOTA_ID))).rejects.toMatchObject(
    SIN_PACIENTES,
  );
});

it('rechaza JSON ilegible', async () => {
  resolver = (_, res) => res.writeHead(200).end('{');
  await expect(stub.enPeticion(() => stub.cliente.obtenerFicha(MASCOTA_ID))).rejects.toMatchObject(
    SIN_PACIENTES,
  );
});

it('traduce a 424 un 404 sin mensaje que esErrorApi no reconoce', async () => {
  resolver = (_, res) => responder(res, 404, { codigoError: 'MASCOTA_NO_ENCONTRADA' });
  await expect(stub.enPeticion(() => stub.cliente.obtenerFicha(MASCOTA_ID))).rejects.toMatchObject(
    SIN_PACIENTES,
  );
});

it('conserva el error de negocio de un 404 que esErrorApi reconoce', async () => {
  resolver = (_, res) =>
    responder(res, 404, {
      codigoError: 'MASCOTA_NO_ENCONTRADA',
      mensaje: 'La mascota no existe en la clínica.',
    });
  await expect(stub.enPeticion(() => stub.cliente.obtenerFicha(MASCOTA_ID))).rejects.toMatchObject({
    http: 404,
    codigo: 'MASCOTA_NO_ENCONTRADA',
    message: 'La mascota no existe en la clínica.',
  });
});

it.each([
  ['items ausente', { ...PAGINA_PACIENTES, items: undefined }],
  ['tamanoPagina mayor que 100', { ...PAGINA_PACIENTES, tamanoPagina: 101 }],
  ['más elementos que tamanoPagina', { ...PAGINA_PACIENTES, tamanoPagina: 1 }],
  [
    'estado inválido',
    { ...PAGINA_PACIENTES, items: [{ ...PAGINA_PACIENTES.items[0], estado: 'DESCONOCIDO' }] },
  ],
  [
    'tamaño inválido',
    { ...PAGINA_PACIENTES, items: [{ ...PAGINA_PACIENTES.items[0], tamano: 'DESCONOCIDO' }] },
  ],
])('traduce a 424 una búsqueda con %s', async (_, cuerpo) => {
  resolver = (_url, res) => responder(res, 200, cuerpo);
  await expect(stub.enPeticion(() => stub.cliente.buscarMascotas(consulta))).rejects.toMatchObject(
    SIN_PACIENTES,
  );
});

it('Cinco fallos seguidos abren el circuito compartido antes de la siguiente consulta', async () => {
  resolver = (_, res) => responder(res, 500, {});
  for (let i = 1; i <= 5; i++) {
    const consultar =
      i % 2
        ? () => stub.cliente.obtenerFicha(MASCOTA_ID)
        : () => stub.cliente.obtenerServicio(SERVICIO_ID);
    await expect(stub.enPeticion(async () => consultar())).rejects.toMatchObject(SIN_PACIENTES);
    expect(stub.peticiones).toHaveLength(i);
  }
  await expect(
    stub.enPeticion(() => stub.cliente.listarServicios({ agendable: true })),
  ).rejects.toMatchObject(SIN_PACIENTES);
  expect(stub.peticiones).toHaveLength(5);
  expect(stub.base.circuitoAbierto).toBe(true);
});

it('Las tres cabeceras viajan en cada llamada de S-M1-01', async () => {
  await stub.enPeticion(async () => {
    await stub.cliente.buscarMascotas(consulta);
    await stub.cliente.obtenerFicha(MASCOTA_ID);
    await stub.cliente.obtenerTutor(TUTOR_ID);
  });
  expect(stub.peticiones).toHaveLength(3);
  for (const { headers } of stub.peticiones) {
    expect(headers).toMatchObject({
      authorization: AUTORIZACION,
      'x-modulo-cliente': 'AGENDA',
      'x-correlacion-id': CORRELACION,
    });
  }
});

it('prueba de nuevo a los 30 segundos y vuelve a admitir consultas al recuperarse M1', async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'clearImmediate'] });
  try {
    resolver = (_, res) => responder(res, 500, {});
    const buscar = () => stub.enPeticion(() => stub.cliente.buscarMascotas(consulta));
    for (let i = 0; i < 5; i++) await expect(buscar()).rejects.toMatchObject(SIN_PACIENTES);

    resolver = (_, res) => responder(res, 200, PAGINA_PACIENTES);
    jest.advanceTimersByTime(29_999);
    await expect(buscar()).rejects.toMatchObject(SIN_PACIENTES);
    expect(stub.peticiones).toHaveLength(5);

    jest.advanceTimersByTime(1);
    await expect(buscar()).resolves.toEqual(PAGINA_PACIENTES);
    await expect(buscar()).resolves.toEqual(PAGINA_PACIENTES);
    expect(stub.peticiones).toHaveLength(7);
  } finally {
    jest.useRealTimers();
  }
});
