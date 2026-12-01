// Feature M1-003
// Gestionar tutores, de punta a punta: la app de M1 con el módulo REAL del contexto `registro`
// (controller, caso de uso, guards RS256, adaptador del outbox con la fábrica de sobres real) y el
// acceso a datos y el outbox en memoria. Cada escenario de la spec lleva su nombre. Lo que ocurre
// en M2 al recibir el aviso (M2-018) no se puede probar aquí: se prueba que el aviso correcto
// queda escrito en el outbox, en la misma transacción del cambio.
import request from 'supertest';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { crearAppRegistro, type AppRegistro } from '../support/app-registro';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1, USUARIO_1 } from '../support/tokens';

const CLINICA_B = '55555555-5555-4555-8555-555555555555';
const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MENSAJE_DUPLICADO = 'Ya existe un tutor con ese tipo y número de documento.';
const MENSAJE_DOCUMENTO = 'El número no corresponde al tipo de documento.';
const MENSAJE_CORTA = 'La búsqueda necesita al menos 2 caracteres.';
const MENSAJE_NO_ENCONTRADO = 'El tutor no existe en la clínica.';
const MENSAJE_VERSION = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';

let m1: AppRegistro;

const tokenDe = (roles: string[], clinicaId: string | null = CLINICA_A, extra = {}) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1], ...extra }));
const recepcion = (clinicaId = CLINICA_A) => tokenDe(['RECEPCIONISTA'], clinicaId);
const admin = () => tokenDe(['ADMIN_CLINICA']);
const veterinario = () => tokenDe(['VETERINARIO']);
const cajero = () => tokenDe(['CAJERO']);

const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
const buscar = (token: string, consulta = '') =>
  como(token, request(m1.url).get(`/api/tutores${consulta}`));
const registrar = (token: string, cuerpo: object) =>
  como(token, request(m1.url).post('/api/tutores')).send(cuerpo);
const editar = (token: string, id: string, cuerpo: object) =>
  como(token, request(m1.url).put(`/api/tutores/${id}`)).send(cuerpo);

interface TutorApi {
  tutorId: string;
  tipoDocumento: string;
  numeroDocumento: string;
  nombres: string;
  apellidos: string | null;
  nombre: string;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  aceptaRecordatorios: boolean;
  version: number;
  actualizadoEn: string | null;
  mascotasActivas?: number;
}

const ana = (cambios: object = {}) => ({
  tipoDocumento: 'CC',
  numeroDocumento: '1082345678',
  nombres: 'Ana',
  apellidos: 'Pérez',
  email: 'Ana.Perez@Example.com',
  telefono: '3001234567',
  ...cambios,
});
/** Cuerpo de PUT a partir de un tutor leído: todos los campos editables + versión. */
const aEdicion = (t: TutorApi, cambios: object = {}) => ({
  tipoDocumento: t.tipoDocumento,
  numeroDocumento: t.numeroDocumento,
  nombres: t.nombres,
  apellidos: t.apellidos,
  email: t.email,
  telefono: t.telefono,
  direccion: t.direccion,
  ciudad: t.ciudad,
  aceptaRecordatorios: t.aceptaRecordatorios,
  version: t.version,
  ...cambios,
});
/** Registra y devuelve el tutor completo leído de la búsqueda. */
async function registrarOk(token: string, cuerpo: object = ana()): Promise<TutorApi> {
  const { body } = await registrar(token, cuerpo).expect(201);
  const doc = (cuerpo as { numeroDocumento: string }).numeroDocumento;
  const encontrados = await buscar(token, `?q=${encodeURIComponent(doc)}`).expect(200);
  const tutor = (encontrados.body.items as TutorApi[]).find((t) => t.tutorId === body.tutorId);
  if (!tutor) throw new Error('El tutor registrado no aparece en la búsqueda');
  return tutor;
}
const eventos = () => m1.outbox.filas.filter((f) => f.tipoEvento === 'TUTOR_ACTUALIZADO');
let documento = 1_000_000_000;
const documentoNuevo = () => String(++documento);

beforeAll(async () => {
  m1 = await crearAppRegistro();
});
afterAll(async () => {
  await m1.app.close();
});
beforeEach(() => {
  m1.tutores.tutores.clear();
  m1.tutores.auditoria.clear();
  m1.tutores.conflictosPendientes = 0;
  m1.outbox.filas = [];
  m1.outbox.falloAlAgregar = null;
});

describe('Historia 1: la recepcionista registra y busca tutores', () => {
  it('Registro: un documento nuevo queda guardado sin autorización de recordatorios (FR-004, SC-002)', async () => {
    const res = await registrar(recepcion(), ana()).expect(201);
    expect(res.body).toEqual({ tutorId: expect.any(String), version: 1 });

    const guardado = (await buscar(recepcion(), '?q=1082345678').expect(200)).body.items[0];
    expect(guardado).toMatchObject({
      tutorId: res.body.tutorId,
      tipoDocumento: 'CC',
      numeroDocumento: '1082345678',
      nombres: 'Ana',
      apellidos: 'Pérez',
      nombre: 'Ana Pérez',
      email: 'ana.perez@example.com',
      telefono: '3001234567',
      aceptaRecordatorios: false,
      mascotasActivas: 0,
    });
    expect(m1.outbox.filas).toHaveLength(0);
  });

  it('Registro: queda con autorización solo si la recepcionista la marca (FR-004)', async () => {
    const res = await registrar(recepcion(), ana({ aceptaRecordatorios: true })).expect(201);
    const tutor = m1.tutores.tutores.get(res.body.tutorId)!;
    expect(tutor.aceptaRecordatorios).toBe(true);
  });

  it('SC-002: el 100% de los tutores creados sin marcar la autorización queda sin autorización', async () => {
    for (let i = 0; i < 12; i += 1) {
      const cuerpo = ana({ numeroDocumento: documentoNuevo() });
      if (i % 3 === 0) delete (cuerpo as Record<string, unknown>).email;
      await registrar(recepcion(), cuerpo).expect(201);
    }
    const todos = [...m1.tutores.tutores.values()];
    expect(todos).toHaveLength(12);
    expect(todos.every((t) => t.aceptaRecordatorios === false)).toBe(true);
  });

  it('Registro: guarda quién lo creó (FR-006)', async () => {
    const res = await registrar(recepcion(), ana()).expect(201);
    expect(m1.tutores.auditoria.get(res.body.tutorId)).toEqual({
      creadoPor: USUARIO_1,
      actualizadoPor: USUARIO_1,
    });
  });

  it('Documento repetido: se rechaza con el aviso y se puede abrir el existente buscándolo por documento', async () => {
    const primero = await registrarOk(recepcion());
    const res = await registrar(recepcion(), ana({ nombres: 'Otra' })).expect(409);
    expect(res.body).toMatchObject({
      codigoError: 'DOCUMENTO_DUPLICADO',
      mensaje: MENSAJE_DUPLICADO,
    });
    // El detalle no trae el documento (NFR-001); el existente se abre buscando por su número.
    expect(JSON.stringify(res.body)).not.toContain('1082345678');
    const abierto = (await buscar(recepcion(), '?q=1082345678').expect(200)).body.items;
    expect(abierto.map((t: TutorApi) => t.tutorId)).toEqual([primero.tutorId]);
  });

  it('SC-001: el 0% de las clínicas tiene dos tutores con el mismo documento (altas simultáneas)', async () => {
    const respuestas = await Promise.all(
      Array.from({ length: 8 }, () => registrar(recepcion(), ana())),
    );
    expect(respuestas.filter((r) => r.status === 201)).toHaveLength(1);
    expect(respuestas.filter((r) => r.status === 409)).toHaveLength(7);
    expect(m1.tutores.tutores.size).toBe(1);
  });

  it('BR-002: otra clínica puede registrar a la misma persona por separado', async () => {
    await registrar(recepcion(CLINICA_A), ana()).expect(201);
    await registrar(recepcion(CLINICA_B), ana()).expect(201);
    expect(m1.tutores.tutores.size).toBe(2);
    const deB = (await buscar(recepcion(CLINICA_B), '?q=1082345678').expect(200)).body;
    expect(deB.total).toBe(1);
  });

  it('Empresa como tutor: con NIT se pide la razón social en lugar de nombres y apellidos', async () => {
    const sinRazon = await registrar(recepcion(), {
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456',
      nombres: '',
    }).expect(400);
    expect(sinRazon.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(sinRazon.body.detalles).toEqual([
      { campo: 'nombres', problema: 'La razón social es obligatoria' },
    ]);

    const conApellidos = await registrar(recepcion(), {
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456',
      nombres: 'Clínica Mascotas SAS',
      apellidos: 'Pérez',
    }).expect(400);
    expect(conApellidos.body.detalles).toEqual([
      { campo: 'apellidos', problema: 'Un NIT lleva solo la razón social' },
    ]);

    const empresa = await registrarOk(recepcion(), {
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456',
      nombres: 'Clínica Mascotas SAS',
    });
    expect(empresa).toMatchObject({ apellidos: null, nombre: 'Clínica Mascotas SAS' });
  });

  it('Empresa como tutor: una persona sin apellidos se rechaza', async () => {
    const res = await registrar(recepcion(), ana({ apellidos: undefined })).expect(400);
    expect(res.body.detalles).toEqual([
      { campo: 'apellidos', problema: 'Los apellidos son obligatorios' },
    ]);
  });

  it.each([
    ['CC', '12AB'],
    ['CC', '1234'],
    ['CC', '12345678901'],
    ['NIT', '12345678'],
    ['NIT', '12345678901'],
    ['CE', 'AB1'],
    ['PASAPORTE', 'AB 12345'],
    ['PPT', 'A'.repeat(21)],
  ])(
    'Documento con formato inválido: %s con "%s" se rechaza con DOCUMENTO_INVALIDO',
    async (tipoDocumento, numeroDocumento) => {
      const cuerpo =
        tipoDocumento === 'NIT'
          ? { tipoDocumento, numeroDocumento, nombres: 'Empresa SAS' }
          : ana({ tipoDocumento, numeroDocumento });
      const res = await registrar(recepcion(), cuerpo).expect(400);
      expect(res.body).toMatchObject({
        codigoError: 'DOCUMENTO_INVALIDO',
        mensaje: MENSAJE_DOCUMENTO,
      });
      expect(JSON.stringify(res.body)).not.toContain(numeroDocumento);
      expect(m1.tutores.tutores.size).toBe(0);
    },
  );

  it.each([
    ['CC', '12345'],
    ['CC', '1234567890'],
    ['CE', 'ab12'],
    ['PASAPORTE', 'AB1234567'],
    ['PPT', '1234567890123456789A'],
  ])(
    'FR-002: %s con "%s" es válido (los alfanuméricos se guardan en mayúsculas)',
    async (tipo, numero) => {
      const res = await registrar(
        recepcion(),
        ana({ tipoDocumento: tipo, numeroDocumento: numero }),
      ).expect(201);
      expect(m1.tutores.tutores.get(res.body.tutorId)!.documento.numero).toBe(numero.toUpperCase());
    },
  );

  it('FR-002: un tipo de documento desconocido o un número ausente es DATOS_INVALIDOS', async () => {
    const tipo = await registrar(recepcion(), ana({ tipoDocumento: 'DNI' })).expect(400);
    expect(tipo.body.codigoError).toBe('DATOS_INVALIDOS');
    const sinNumero = await registrar(recepcion(), { tipoDocumento: 'CC', nombres: 'Ana' }).expect(
      400,
    );
    expect(sinNumero.body.codigoError).toBe('DATOS_INVALIDOS');
  });

  it.each([
    ['email', 'sin-arroba', 'El correo no tiene un formato válido'],
    ['email', 'a@b', 'El correo no tiene un formato válido'],
    ['telefono', '123456', 'El teléfono debe tener de 7 a 15 dígitos'],
    ['telefono', '1234567890123456', 'El teléfono debe tener de 7 a 15 dígitos'],
    ['telefono', '300-123-4567', 'El teléfono debe tener de 7 a 15 dígitos'],
  ])('FR-003: %s "%s" se rechaza con DATOS_INVALIDOS', async (campo, valor, problema) => {
    const res = await registrar(recepcion(), ana({ [campo]: valor })).expect(400);
    expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    expect(res.body.detalles).toEqual(expect.arrayContaining([{ campo, problema }]));
  });

  it.each(['7654321', '123456789012345'])(
    'FR-003: un teléfono de %s es válido',
    async (telefono) => {
      await registrar(recepcion(), ana({ telefono })).expect(201);
    },
  );

  it('FR-003: correo y teléfono son opcionales (vacío se guarda como ausente)', async () => {
    const res = await registrar(recepcion(), ana({ email: '', telefono: '  ' })).expect(201);
    const t = m1.tutores.tutores.get(res.body.tutorId)!;
    expect([t.email, t.telefono]).toEqual([null, null]);
  });

  it('un campo desconocido o de otro tipo es DATOS_INVALIDOS (nunca 5xx)', async () => {
    await registrar(recepcion(), ana({ clinicaId: CLINICA_B })).expect(400);
    await registrar(recepcion(), ana({ aceptaRecordatorios: 'si' })).expect(400);
    await registrar(recepcion(), ana({ numeroDocumento: 1082345678 })).expect(400);
    await registrar(recepcion(), ana({ email: 42 })).expect(400);
  });

  it('el espacio de los extremos se recorta y la clínica sale del token', async () => {
    const res = await registrar(
      recepcion(),
      ana({ nombres: '  Ana  ', numeroDocumento: ' 55555 ' }),
    ).expect(201);
    const t = m1.tutores.tutores.get(res.body.tutorId)!;
    expect([t.nombres, t.documento.numero, t.clinicaId]).toEqual(['Ana', '55555', CLINICA_A]);
  });

  it('FR-005: busca por nombre, apellido o documento con al menos 2 caracteres', async () => {
    await registrar(recepcion(), ana()).expect(201);
    await registrar(
      recepcion(),
      ana({ numeroDocumento: '1090000001', nombres: 'Luis', apellidos: 'Gómez' }),
    ).expect(201);
    const ids = async (q: string) =>
      (
        (await buscar(recepcion(), `?q=${encodeURIComponent(q)}`).expect(200)).body
          .items as TutorApi[]
      ).map((t) => t.nombre);
    expect(await ids('Ana')).toEqual(['Ana Pérez']);
    expect(await ids('Pérez')).toEqual(['Ana Pérez']);
    expect(await ids('1082345678')).toEqual(['Ana Pérez']);
    expect(await ids('108')).toEqual(['Ana Pérez']);
    expect(await ids('Luis Gómez')).toEqual(['Luis Gómez']);
    expect(await ids('no existe')).toEqual([]);
  });

  it('FR-005: menos de 2 caracteres es BUSQUEDA_MUY_CORTA (también ausente o en blanco)', async () => {
    for (const consulta of ['?q=a', '?q=%20a%20', '?q=', '', '?q=%20%20']) {
      const res = await buscar(recepcion(), consulta).expect(400);
      expect(res.body).toMatchObject({ codigoError: 'BUSQUEDA_MUY_CORTA', mensaje: MENSAJE_CORTA });
    }
    await buscar(recepcion(), '?q=ab').expect(200);
  });

  it('la búsqueda se pagina y solo trae tutores de la clínica del token', async () => {
    for (let i = 0; i < 5; i += 1) {
      await registrar(
        recepcion(),
        ana({ numeroDocumento: documentoNuevo(), nombres: `Ana ${i}` }),
      ).expect(201);
    }
    await registrar(recepcion(CLINICA_B), ana({ numeroDocumento: documentoNuevo() })).expect(201);
    const p1 = (await buscar(recepcion(), '?q=Ana&pagina=1&tamanoPagina=2').expect(200)).body;
    const p3 = (await buscar(recepcion(), '?q=Ana&pagina=3&tamanoPagina=2').expect(200)).body;
    expect(p1).toMatchObject({ pagina: 1, tamanoPagina: 2, total: 5 });
    expect(p1.items).toHaveLength(2);
    expect(p3.items).toHaveLength(1);
    await buscar(recepcion(), '?q=Ana&tamanoPagina=101').expect(400);
    await buscar(recepcion(), '?q=Ana&pagina=0').expect(400);
  });
});

describe('Historia 2: la recepcionista actualiza datos y autorizaciones', () => {
  it('Retirar autorización: se desmarca y se publica un TUTOR_ACTUALIZADO con la autorización en falso', async () => {
    const tutor = await registrarOk(recepcion(), ana({ aceptaRecordatorios: true }));
    const res = await editar(
      recepcion(),
      tutor.tutorId,
      aEdicion(tutor, { aceptaRecordatorios: false }),
    ).expect(200);
    expect(res.body).toMatchObject({
      tutorId: tutor.tutorId,
      aceptaRecordatorios: false,
      version: 2,
    });

    expect(eventos()).toHaveLength(1);
    const evento = eventos()[0];
    expect(evento.routingKey).toBe('pacientes.tutor.actualizado');
    const sobre = evento.sobre as {
      moduloOrigen: string;
      clinicaId: string;
      datos: Record<string, unknown>;
    };
    expect(sobre.moduloOrigen).toBe('PACIENTES');
    expect(sobre.clinicaId).toBe(CLINICA_A);
    expect(sobre.datos.motivo).toBe('DATOS_DE_CONTACTO');
    expect(sobre.datos.tutor).toMatchObject({ tutorId: tutor.tutorId, aceptaRecordatorios: false });
    expect(sobre.datos.actualizadoEn).toBe(res.body.actualizadoEn);
  });

  it('Retirar autorización: marcarla de nuevo también publica el aviso', async () => {
    const tutor = await registrarOk(recepcion());
    await editar(recepcion(), tutor.tutorId, aEdicion(tutor, { aceptaRecordatorios: true })).expect(
      200,
    );
    const datos = eventos()[0].sobre.datos as { tutor: { aceptaRecordatorios: boolean } };
    expect(datos.tutor.aceptaRecordatorios).toBe(true);
  });

  it('FR-004: si el PUT no trae la autorización se conserva la actual, no se retira en silencio', async () => {
    const tutor = await registrarOk(recepcion(), ana({ aceptaRecordatorios: true }));
    const { aceptaRecordatorios: _omitida, ...sinAutorizacion } = aEdicion(tutor, {
      direccion: 'Calle 1',
    });
    const res = await editar(recepcion(), tutor.tutorId, sinAutorizacion).expect(200);
    expect(res.body.aceptaRecordatorios).toBe(true);
    expect(eventos()).toHaveLength(0);
  });

  it('Cambio de correo: se publica el aviso con el correo nuevo', async () => {
    const tutor = await registrarOk(recepcion(), ana({ aceptaRecordatorios: true }));
    await editar(
      recepcion(),
      tutor.tutorId,
      aEdicion(tutor, { email: 'ana.nueva@example.com' }),
    ).expect(200);
    expect(eventos()).toHaveLength(1);
    const datos = eventos()[0].sobre.datos as {
      tutor: { email: string; aceptaRecordatorios: boolean };
    };
    expect(datos.tutor).toMatchObject({
      email: 'ana.nueva@example.com',
      aceptaRecordatorios: true,
    });
  });

  it.each([
    ['nombres', { nombres: 'Anita' }],
    ['apellidos', { apellidos: 'Pérez Gómez' }],
    ['teléfono', { telefono: '3109876543' }],
    ['documento', { numeroDocumento: '1082345679' }],
    ['tipo de documento', { tipoDocumento: 'CE', numeroDocumento: 'AB12345' }],
  ])('FR-007: cambiar %s publica el aviso', async (_nombre, cambio) => {
    const tutor = await registrarOk(recepcion());
    await editar(recepcion(), tutor.tutorId, aEdicion(tutor, cambio)).expect(200);
    expect(eventos()).toHaveLength(1);
  });

  it('Cambio sin efecto en contacto: corregir solo la dirección no publica ningún aviso', async () => {
    const tutor = await registrarOk(recepcion());
    const res = await editar(
      recepcion(),
      tutor.tutorId,
      aEdicion(tutor, { direccion: 'Calle 1 # 2-3', ciudad: 'Santa Marta' }),
    ).expect(200);
    expect(res.body).toMatchObject({
      direccion: 'Calle 1 # 2-3',
      ciudad: 'Santa Marta',
      version: 2,
    });
    expect(eventos()).toHaveLength(0);
  });

  it('Cambio sin efecto en contacto: guardar sin cambiar nada tampoco publica', async () => {
    const tutor = await registrarOk(recepcion());
    await editar(recepcion(), tutor.tutorId, aEdicion(tutor)).expect(200);
    expect(eventos()).toHaveLength(0);
  });

  it('Edición concurrente: la segunda con la versión vieja se rechaza con VERSION_EN_CONFLICTO', async () => {
    const tutor = await registrarOk(recepcion());
    await editar(recepcion(), tutor.tutorId, aEdicion(tutor, { telefono: '3100000001' })).expect(
      200,
    );
    const segunda = await editar(
      admin(),
      tutor.tutorId,
      aEdicion(tutor, { telefono: '3100000002' }),
    ).expect(409);
    expect(segunda.body).toMatchObject({
      codigoError: 'VERSION_EN_CONFLICTO',
      mensaje: MENSAJE_VERSION,
    });
    expect(m1.tutores.tutores.get(tutor.tutorId)!.telefono).toBe('3100000001');
    expect(eventos()).toHaveLength(1);
  });

  it('Edición concurrente: si otra persona guarda entre la lectura y la escritura, también es VERSION_EN_CONFLICTO y no deja aviso', async () => {
    const tutor = await registrarOk(recepcion());
    m1.tutores.conflictosPendientes = 1;
    await editar(recepcion(), tutor.tutorId, aEdicion(tutor, { email: 'otro@example.com' })).expect(
      409,
    );
    expect(eventos()).toHaveLength(0);
  });

  it('T026: el aviso se escribe en la MISMA transacción: si el outbox falla, el cambio no se guarda', async () => {
    const tutor = await registrarOk(recepcion());
    m1.outbox.falloAlAgregar = new Error('outbox caído');
    const res = await editar(
      recepcion(),
      tutor.tutorId,
      aEdicion(tutor, { email: 'nuevo@example.com' }),
    );
    expect(res.status).toBe(422);
    expect(m1.tutores.tutores.get(tutor.tutorId)).toMatchObject({
      email: 'ana.perez@example.com',
      version: 1,
    });
    expect(eventos()).toHaveLength(0);
  });

  it('un tutor que no existe, de otra clínica o con id mal formado es TUTOR_NO_ENCONTRADO', async () => {
    const tutor = await registrarOk(recepcion());
    for (const [token, id] of [
      [recepcion(), ID_INEXISTENTE],
      [recepcion(), 'no-es-uuid'],
      [recepcion(CLINICA_B), tutor.tutorId],
    ] as const) {
      const res = await editar(token, id, aEdicion(tutor)).expect(404);
      expect(res.body).toMatchObject({
        codigoError: 'TUTOR_NO_ENCONTRADO',
        mensaje: MENSAJE_NO_ENCONTRADO,
      });
    }
  });

  it('cambiar el documento a uno que ya es de otro tutor es DOCUMENTO_DUPLICADO y no deja aviso', async () => {
    await registrarOk(recepcion(), ana({ numeroDocumento: '1090000001' }));
    const tutor = await registrarOk(recepcion());
    const res = await editar(
      recepcion(),
      tutor.tutorId,
      aEdicion(tutor, { numeroDocumento: '1090000001' }),
    ).expect(409);
    expect(res.body).toMatchObject({
      codigoError: 'DOCUMENTO_DUPLICADO',
      mensaje: MENSAJE_DUPLICADO,
    });
    expect(eventos()).toHaveLength(0);
  });

  it('editar con un documento mal formado es DOCUMENTO_INVALIDO y con datos incompletos DATOS_INVALIDOS', async () => {
    const tutor = await registrarOk(recepcion());
    const doc = await editar(
      recepcion(),
      tutor.tutorId,
      aEdicion(tutor, { numeroDocumento: '12AB' }),
    ).expect(400);
    expect(doc.body.codigoError).toBe('DOCUMENTO_INVALIDO');
    const datos = await editar(recepcion(), tutor.tutorId, aEdicion(tutor, { nombres: '' })).expect(
      400,
    );
    expect(datos.body.codigoError).toBe('DATOS_INVALIDOS');
    const sinVersion = { ...aEdicion(tutor), version: undefined };
    await editar(recepcion(), tutor.tutorId, sinVersion).expect(400);
  });

  it('un administrador también edita; guardar el mismo documento del propio tutor no es duplicado', async () => {
    const tutor = await registrarOk(recepcion());
    await editar(admin(), tutor.tutorId, aEdicion(tutor, { ciudad: 'Bogotá' })).expect(200);
  });
});

describe('Casos límite', () => {
  it('La búsqueda ignora tildes y mayúsculas', async () => {
    await registrar(recepcion(), ana({ nombres: 'José Ángel', apellidos: 'Muñoz Pérez' })).expect(
      201,
    );
    for (const q of ['jose angel', 'JOSÉ ÁNGEL', 'muñoz', 'munoz', 'PEREZ', 'Perez', 'pérez']) {
      const res = await buscar(recepcion(), `?q=${encodeURIComponent(q)}`).expect(200);
      expect(res.body.total).toBe(1);
    }
  });

  it('Un tutor no se borra: no existe ninguna operación de borrado y el tutor sigue en la búsqueda', async () => {
    const tutor = await registrarOk(recepcion());
    await como(recepcion(), request(m1.url).delete(`/api/tutores/${tutor.tutorId}`)).expect(404);
    await como(recepcion(), request(m1.url).patch(`/api/tutores/${tutor.tutorId}`)).expect(404);
    expect((await buscar(recepcion(), '?q=Ana').expect(200)).body.total).toBe(1);
  });

  it('El veterinario puede buscar y ver tutores, pero no crearlos ni editarlos', async () => {
    const tutor = await registrarOk(recepcion());
    const visto = await buscar(veterinario(), '?q=Ana').expect(200);
    expect(visto.body.items[0]).toMatchObject({ tutorId: tutor.tutorId, nombre: 'Ana Pérez' });
    expect(
      (await registrar(veterinario(), ana({ numeroDocumento: '1090000009' })).expect(403)).body
        .codigoError,
    ).toBe('PROHIBIDO');
    expect(
      (await editar(veterinario(), tutor.tutorId, aEdicion(tutor)).expect(403)).body.codigoError,
    ).toBe('PROHIBIDO');
    expect(m1.tutores.tutores.size).toBe(1);
  });

  it('FR-001: el administrador de clínica busca, registra y edita', async () => {
    const tutor = await registrarOk(admin());
    await editar(admin(), tutor.tutorId, aEdicion(tutor, { telefono: '3100000003' })).expect(200);
    await buscar(admin(), '?q=Ana').expect(200);
  });

  it('Cambiar el documento está permitido y queda auditado: quién y cuándo; el aviso lleva el documento nuevo', async () => {
    const tutor = await registrarOk(recepcion(), ana({ numeroDocumento: '1082345678' }));
    const otraRecepcionista = firmarToken(
      m1.par,
      claimsBase({
        sub: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        roles: ['RECEPCIONISTA'],
        sedes: [SEDE_1],
      }),
    );
    const res = await editar(
      otraRecepcionista,
      tutor.tutorId,
      aEdicion(tutor, { numeroDocumento: '1082345679' }),
    ).expect(200);
    expect(res.body.numeroDocumento).toBe('1082345679');
    expect(m1.tutores.auditoria.get(tutor.tutorId)).toEqual({
      creadoPor: USUARIO_1,
      actualizadoPor: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    });
    expect(
      (eventos()[0].sobre.datos as { tutor: { numeroDocumento: string } }).tutor.numeroDocumento,
    ).toBe('1082345679');
  });
});

describe('Roles y autenticación', () => {
  it('sin token es NO_AUTENTICADO', async () => {
    expect((await request(m1.url).get('/api/tutores?q=ab').expect(401)).body.codigoError).toBe(
      'NO_AUTENTICADO',
    );
    await request(m1.url).post('/api/tutores').send(ana()).expect(401);
  });

  it('un rol sin acceso (cajero) no busca, registra ni edita', async () => {
    const tutor = await registrarOk(recepcion());
    await buscar(cajero(), '?q=Ana').expect(403);
    await registrar(cajero(), ana({ numeroDocumento: '1090000008' })).expect(403);
    await editar(cajero(), tutor.tutorId, aEdicion(tutor)).expect(403);
  });

  it('un superadministrador sin clínica recibe PROHIBIDO', async () => {
    const token = tokenDe(['SUPERADMIN', 'RECEPCIONISTA'], null);
    await buscar(token, '?q=Ana').expect(403);
  });

  it('no exige la sede activa (el plan dice «Sede activa: No»)', async () => {
    const sinSedes = firmarToken(m1.par, claimsBase({ roles: ['RECEPCIONISTA'], sedes: [] }));
    await registrar(sinSedes, ana()).expect(201);
  });
});

describe('NFR-001: privacidad', () => {
  it('un fallo inesperado no devuelve el documento ni el correo del tutor', async () => {
    const tutor = await registrarOk(recepcion());
    m1.outbox.falloAlAgregar = new Error(`falla con ${tutor.numeroDocumento} y ${tutor.email}`);
    const res = await editar(
      recepcion(),
      tutor.tutorId,
      aEdicion(tutor, { telefono: '3100000004' }),
    );
    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).not.toContain(tutor.numeroDocumento);
    expect(JSON.stringify(res.body)).not.toContain('example.com');
  });
});

describe('OpenAPI y contrato', () => {
  it('T031: /docs-json documenta los tres endpoints con sus roles, errores y el evento', async () => {
    const doc = (await request(m1.url).get('/docs-json').expect(200)).body;
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(['/api/tutores', '/api/tutores/{tutorId}']),
    );
    expect(doc.paths['/api/tutores'].get.description).toContain(
      'RECEPCIONISTA, ADMIN_CLINICA, VETERINARIO',
    );
    expect(doc.paths['/api/tutores'].post.description).toContain('RECEPCIONISTA, ADMIN_CLINICA');
    expect(doc.paths['/api/tutores'].get.responses['400'].description).toContain(
      'BUSQUEDA_MUY_CORTA',
    );
    expect(doc.paths['/api/tutores'].post.responses['409'].description).toContain(
      'DOCUMENTO_DUPLICADO',
    );
    expect(doc.paths['/api/tutores/{tutorId}'].put.description).toContain(
      'pacientes.tutor.actualizado',
    );
    expect(doc.paths['/api/tutores/{tutorId}'].put.responses['409'].description).toContain(
      'VERSION_EN_CONFLICTO',
    );
  });

  it('el módulo declara el evento y su routing key (T004)', () => {
    expect(MODULO.eventosPublicados).toContainEqual({
      tipoEvento: 'TUTOR_ACTUALIZADO',
      routingKey: 'pacientes.tutor.actualizado',
    });
  });
});
