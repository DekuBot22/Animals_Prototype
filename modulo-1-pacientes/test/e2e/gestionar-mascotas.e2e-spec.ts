// Feature M1-004
// Gestionar mascotas, de punta a punta: la app de M1 con el módulo REAL del contexto `registro`
// (controllers de tutores y mascotas, casos de uso, guards RS256, adaptador del outbox con la
// fábrica de sobres real) y el catálogo de M1-001 (especies y razas, sembrado por su propia API).
// El acceso a datos, el contador del número de historia y el outbox van en memoria. Cada escenario
// de la spec lleva su nombre. Lo que hace M2 al recibir el aviso (M2-018) no se puede probar aquí:
// se prueba que el aviso correcto queda en el outbox, en la misma transacción del cambio.
import request from 'supertest';
import { MODULO } from '../../src/infrastructure/config/modulo.config';
import { fechaLocal } from '../../src/domain/model/shared/fechas';
import { crearAppRegistro, type AppRegistro } from '../support/app-registro';
import { unaMascota } from '../support/mascota-ejemplo';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1, USUARIO_1 } from '../support/tokens';

const CLINICA_B = '55555555-5555-4555-8555-555555555555';
const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MENSAJE_RAZA = 'La raza no pertenece a la especie.';
const MENSAJE_MICROCHIP = 'Ya existe una mascota con ese microchip.';
const MENSAJE_FALLECIDA = 'La mascota está registrada como fallecida.';
const MENSAJE_MASCOTA = 'La mascota no existe en la clínica.';
const MENSAJE_TUTOR = 'El tutor no existe en la clínica.';
const MENSAJE_ESPECIE = 'La especie no existe en la clínica.';
const MENSAJE_VERSION = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';

let m1: AppRegistro;
let canino: string;
let felino: string;
let labrador: string;
let persa: string;
let caninoB: string;

const tokenDe = (roles: string[], clinicaId: string | null = CLINICA_A, extra = {}) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1], ...extra }));
const recepcion = (clinicaId = CLINICA_A) => tokenDe(['RECEPCIONISTA'], clinicaId);
const admin = (clinicaId = CLINICA_A) => tokenDe(['ADMIN_CLINICA'], clinicaId);
const veterinario = () => tokenDe(['VETERINARIO']);
const cajero = () => tokenDe(['CAJERO']);

const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
const registrar = (token: string, cuerpo: object) =>
  como(token, request(m1.url).post('/api/mascotas')).send(cuerpo);
const editar = (token: string, id: string, cuerpo: object) =>
  como(token, request(m1.url).put(`/api/mascotas/${id}`)).send(cuerpo);
const deTutor = (token: string, tutorId: string) =>
  como(token, request(m1.url).get(`/api/tutores/${tutorId}/mascotas`));
const cambiarTutor = (token: string, id: string, cuerpo: object) =>
  como(token, request(m1.url).patch(`/api/mascotas/${id}/tutor`)).send(cuerpo);
const buscarTutores = (token: string, q: string) =>
  como(token, request(m1.url).get(`/api/tutores?q=${encodeURIComponent(q)}`));

interface MascotaApi {
  mascotaId: string;
  tutorId: string;
  numeroHistoria: string;
  nombre: string;
  especieId: string;
  razaId: string | null;
  sexo: string;
  fechaNacimiento: string | null;
  fechaNacimientoEstimada: boolean;
  edad: { anios: number; meses: number; aproximada: boolean } | null;
  color: string | null;
  microchip: string | null;
  esterilizado: boolean;
  tamano: string;
  pesoKg: string | null;
  alergias: string | null;
  condicionesCronicas: string | null;
  alertaComportamiento: string | null;
  alertas: Array<{ tipo: string; descripcion: string }>;
  estado: string;
  version: number;
  actualizadoEn: string | null;
  historialDeTutor?: Array<Record<string, string>>;
}

let documento = 1_000_000_000;
async function tutorNuevo(
  nombres = 'Ana',
  clinicaId = CLINICA_A,
  extra: object = {},
): Promise<{ tutorId: string; version: number }> {
  const res = await como(recepcion(clinicaId), request(m1.url).post('/api/tutores'))
    .send({
      tipoDocumento: 'CC',
      numeroDocumento: String(++documento),
      nombres,
      apellidos: 'Pérez',
      email: `${nombres.toLowerCase()}@example.com`,
      telefono: '3001234567',
      ...extra,
    })
    .expect(201);
  return res.body;
}

const luna = (tutorId: string, cambios: object = {}) => ({
  tutorId,
  nombre: 'Luna',
  especieId: canino,
  sexo: 'HEMBRA',
  esterilizado: false,
  tamano: 'MEDIANO',
  pesoKg: '12',
  ...cambios,
});
/** Cuerpo de PUT a partir de una mascota leída: todos los campos editables + versión. */
const aEdicion = (m: MascotaApi, cambios: object = {}) => ({
  nombre: m.nombre,
  especieId: m.especieId,
  razaId: m.razaId,
  sexo: m.sexo,
  fechaNacimiento: m.fechaNacimiento,
  fechaNacimientoEstimada: m.fechaNacimientoEstimada,
  color: m.color,
  microchip: m.microchip,
  esterilizado: m.esterilizado,
  tamano: m.tamano,
  pesoKg: m.pesoKg,
  alergias: m.alergias,
  condicionesCronicas: m.condicionesCronicas,
  alertaComportamiento: m.alertaComportamiento,
  version: m.version,
  ...cambios,
});
/** Registra y devuelve la mascota completa leída de la lista del tutor. */
async function registrarOk(
  tutorId: string,
  cambios: object = {},
  token = recepcion(),
): Promise<MascotaApi> {
  const { body } = await registrar(token, luna(tutorId, cambios)).expect(201);
  const lista = await deTutor(token, tutorId).expect(200);
  const m = (lista.body.items as MascotaApi[]).find((x) => x.mascotaId === body.mascotaId);
  if (!m) throw new Error('La mascota registrada no aparece en la lista del tutor');
  return m;
}
const avisos = () => m1.outbox.filas.filter((f) => f.tipoEvento === 'TUTOR_ACTUALIZADO');
let chip = 985_112_000_000_000;
const microchipNuevo = () => String(++chip);
const mascotasActivas = async (tutorId: string, q: string) => {
  const res = await buscarTutores(recepcion(), q).expect(200);
  return (res.body.items as Array<{ tutorId: string; mascotasActivas: number }>).find(
    (t) => t.tutorId === tutorId,
  )!.mascotasActivas;
};

beforeAll(async () => {
  m1 = await crearAppRegistro();
  // Las especies por defecto las siembra la propia API de M1-001 en el primer acceso.
  const idsDe = async (token: string) => {
    const r = await como(token, request(m1.url).get('/api/especies')).expect(200);
    const por = (codigo: string) =>
      (r.body.items as Array<{ codigo: string; especieId: string }>).find(
        (e) => e.codigo === codigo,
      )!.especieId;
    return { canino: por('CANINO'), felino: por('FELINO') };
  };
  ({ canino, felino } = await idsDe(admin()));
  caninoB = (await idsDe(admin(CLINICA_B))).canino;
  const raza = async (especieId: string, nombre: string) =>
    (
      await como(admin(), request(m1.url).post(`/admin/especies/${especieId}/razas`))
        .send({ nombre })
        .expect(201)
    ).body.razaId as string;
  labrador = await raza(canino, 'Labrador');
  persa = await raza(felino, 'Persa');
});
afterAll(async () => {
  await m1.app.close();
});
beforeEach(() => {
  m1.tutores.tutores.clear();
  m1.tutores.auditoria.clear();
  m1.tutores.conflictosPendientes = 0;
  m1.mascotas.mascotas.clear();
  m1.mascotas.auditoria.clear();
  m1.mascotas.historial = [];
  m1.mascotas.contadores.clear();
  m1.mascotas.conflictosPendientes = 0;
  m1.mascotas.falloAlAgregarHistorial = null;
  m1.consecutivo.llamadas = 0;
  m1.outbox.filas = [];
  m1.outbox.falloAlAgregar = null;
});

describe('Historia 1: la recepcionista registra una mascota', () => {
  it('Registro: Luna, hembra, mediana, 12 kg queda «Activa» con el siguiente número de historia (HC-000124)', async () => {
    const ana = await tutorNuevo();
    m1.mascotas.contadores.set(`${CLINICA_A}|HISTORIA`, 123);
    const res = await registrar(recepcion(), luna(ana.tutorId)).expect(201);
    expect(res.body).toEqual({
      mascotaId: expect.any(String),
      numeroHistoria: 'HC-000124',
      version: 1,
    });

    const ficha = (await deTutor(recepcion(), ana.tutorId).expect(200)).body.items[0] as MascotaApi;
    expect(ficha).toMatchObject({
      mascotaId: res.body.mascotaId,
      tutorId: ana.tutorId,
      numeroHistoria: 'HC-000124',
      nombre: 'Luna',
      especieId: canino,
      sexo: 'HEMBRA',
      tamano: 'MEDIANO',
      pesoKg: '12.00',
      esterilizado: false,
      estado: 'ACTIVA',
      version: 1,
      razaId: null,
      alertas: [],
      edad: null,
    });
    expect(ficha.actualizadoEn).toMatch(/-05:00$/);
    expect(m1.outbox.filas).toHaveLength(0);
    expect(m1.mascotas.auditoria.get(ficha.mascotaId)).toEqual({
      creadoPor: USUARIO_1,
      actualizadoPor: USUARIO_1,
    });
  });

  it('Registro: con raza, fecha de nacimiento, microchip, color y alertas, todo queda guardado', async () => {
    const ana = await tutorNuevo();
    const microchip = microchipNuevo();
    const m = await registrarOk(ana.tutorId, {
      razaId: labrador,
      fechaNacimiento: '2023-05-14',
      fechaNacimientoEstimada: true,
      color: 'Café con blanco',
      microchip,
      esterilizado: true,
      tamano: 'GRANDE',
      pesoKg: '28.55',
      alergias: 'Penicilina',
      condicionesCronicas: 'Displasia de cadera',
      alertaComportamiento: 'Muerde al manipular las patas',
    });
    expect(m).toMatchObject({
      razaId: labrador,
      fechaNacimiento: '2023-05-14',
      fechaNacimientoEstimada: true,
      color: 'Café con blanco',
      microchip,
      esterilizado: true,
      tamano: 'GRANDE',
      pesoKg: '28.55',
    });
  });

  it('FR-002 / SC-001: los números salen consecutivos, sin huecos ni repetidos, y cada clínica lleva el suyo', async () => {
    const ana = await tutorNuevo();
    const otra = await tutorNuevo('Eva', CLINICA_B);
    const numeros: string[] = [];
    for (const nombre of ['Luna', 'Nube', 'Sol']) {
      const r = await registrar(recepcion(), luna(ana.tutorId, { nombre })).expect(201);
      numeros.push(r.body.numeroHistoria);
    }
    expect(numeros).toEqual(['HC-000001', 'HC-000002', 'HC-000003']);
    const deB = await registrar(
      recepcion(CLINICA_B),
      luna(otra.tutorId, { especieId: caninoB }),
    ).expect(201);
    expect(deB.body.numeroHistoria).toBe('HC-000001');
  });

  it('SC-001: 25 registros a la vez reciben 25 números distintos y seguidos', async () => {
    const ana = await tutorNuevo();
    const respuestas = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        registrar(recepcion(), luna(ana.tutorId, { nombre: `Mascota ${i}` })).expect(201),
      ),
    );
    const numeros = respuestas
      .map((r) => Number(String(r.body.numeroHistoria).slice(3)))
      .sort((a, b) => a - b);
    expect(numeros).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
  });

  it('SC-001: un registro rechazado no gasta número: el siguiente sigue sin hueco', async () => {
    const ana = await tutorNuevo();
    const microchip = microchipNuevo();
    await registrar(recepcion(), luna(ana.tutorId, { microchip })).expect(201);
    await registrar(recepcion(), luna(ana.tutorId, { microchip })).expect(409);
    await registrar(recepcion(), luna(ana.tutorId, { pesoKg: '0' })).expect(400);
    await registrar(recepcion(), luna(ana.tutorId, { razaId: persa })).expect(400);
    const siguiente = await registrar(recepcion(), luna(ana.tutorId)).expect(201);
    expect(siguiente.body.numeroHistoria).toBe('HC-000002');
  });

  it('NFR-001: el número lo asigna el contador transaccional (una consulta del contador por alta)', async () => {
    const ana = await tutorNuevo();
    await registrar(recepcion(), luna(ana.tutorId)).expect(201);
    expect(m1.consecutivo.llamadas).toBe(1);
    expect(m1.mascotas.contadores.get(`${CLINICA_A}|HISTORIA`)).toBe(1);
  });

  it('Raza de otra especie: la raza Persa (Felino) con un Canino se rechaza con «La raza no pertenece a la especie»', async () => {
    const ana = await tutorNuevo();
    const res = await registrar(recepcion(), luna(ana.tutorId, { razaId: persa })).expect(400);
    expect(res.body).toMatchObject({ codigoError: 'RAZA_NO_CORRESPONDE', mensaje: MENSAJE_RAZA });
    expect(m1.mascotas.mascotas.size).toBe(0);
    await registrar(recepcion(), luna(ana.tutorId, { razaId: labrador })).expect(201);
    await registrar(recepcion(), luna(ana.tutorId, { especieId: felino, razaId: persa })).expect(
      201,
    );
  });

  it('una raza que no existe es 404 RAZA_NO_ENCONTRADA; una raza desactivada no se ofrece (DATOS_INVALIDOS)', async () => {
    const ana = await tutorNuevo();
    const sinRaza = await registrar(
      recepcion(),
      luna(ana.tutorId, { razaId: ID_INEXISTENTE }),
    ).expect(404);
    expect(sinRaza.body.codigoError).toBe('RAZA_NO_ENCONTRADA');
    const vieja = (
      await como(admin(), request(m1.url).post(`/admin/especies/${canino}/razas`))
        .send({ nombre: 'Raza vieja' })
        .expect(201)
    ).body;
    await como(admin(), request(m1.url).put(`/admin/razas/${vieja.razaId}`))
      .send({ nombre: 'Raza vieja', activa: false, version: vieja.version })
      .expect(200);
    const res = await registrar(recepcion(), luna(ana.tutorId, { razaId: vieja.razaId })).expect(
      400,
    );
    expect(res.body).toMatchObject({
      codigoError: 'DATOS_INVALIDOS',
      detalles: [{ campo: 'razaId', problema: 'La raza está inactiva' }],
    });
  });

  it('Microchip repetido: otra mascota con 985112003456789 se rechaza con «Ya existe una mascota con ese microchip»', async () => {
    const ana = await tutorNuevo();
    const carlos = await tutorNuevo('Carlos');
    await registrar(recepcion(), luna(ana.tutorId, { microchip: '985112003456789' })).expect(201);
    const res = await registrar(
      recepcion(),
      luna(carlos.tutorId, { nombre: 'Rocky', microchip: '985112003456789' }),
    ).expect(409);
    expect(res.body).toMatchObject({
      codigoError: 'MICROCHIP_DUPLICADO',
      mensaje: MENSAJE_MICROCHIP,
    });
    expect(JSON.stringify(res.body)).not.toContain('985112003456789');
    expect(m1.mascotas.mascotas.size).toBe(1);
  });

  it('el microchip es único por clínica: otra clínica puede registrar el mismo; sin microchip se pueden varias', async () => {
    const ana = await tutorNuevo();
    const eva = await tutorNuevo('Eva', CLINICA_B);
    await registrar(recepcion(), luna(ana.tutorId, { microchip: '985112003456789' })).expect(201);
    await registrar(
      recepcion(CLINICA_B),
      luna(eva.tutorId, { especieId: caninoB, microchip: '985112003456789' }),
    ).expect(201);
    await registrar(recepcion(), luna(ana.tutorId)).expect(201);
    await registrar(recepcion(), luna(ana.tutorId, { microchip: null })).expect(201);
  });

  it.each([
    ['microchip de 14 dígitos', { microchip: '98511200345678' }, 'microchip'],
    ['microchip con letras', { microchip: '98511200345678A' }, 'microchip'],
    ['peso 0', { pesoKg: '0' }, 'pesoKg'],
    ['peso 1000', { pesoKg: '1000' }, 'pesoKg'],
    ['peso con 3 decimales', { pesoKg: '12.345' }, 'pesoKg'],
    ['peso negativo', { pesoKg: '-1' }, 'pesoKg'],
    ['peso como número JSON', { pesoKg: 12 }, 'pesoKg'],
    ['fecha de nacimiento inexistente', { fechaNacimiento: '2026-02-30' }, 'fechaNacimiento'],
    ['sexo desconocido', { sexo: 'X' }, 'sexo'],
    ['tamaño desconocido', { tamano: 'ENORME' }, 'tamano'],
    ['esterilizado ausente', { esterilizado: undefined }, 'esterilizado'],
    ['nombre en blanco', { nombre: '   ' }, 'nombre'],
  ])(
    'FR-003: %s se rechaza con DATOS_INVALIDOS y el campo marcado',
    async (_caso, cambios, campo) => {
      const ana = await tutorNuevo();
      const res = await registrar(recepcion(), luna(ana.tutorId, cambios)).expect(400);
      expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
      expect(JSON.stringify(res.body.detalles)).toContain(campo);
      expect(m1.mascotas.mascotas.size).toBe(0);
    },
  );

  it('FR-003: la fecha de nacimiento no puede ser futura (mañana se rechaza, hoy se acepta)', async () => {
    const ana = await tutorNuevo();
    const hoy = fechaLocal(new Date(), 'America/Bogota');
    const manana = fechaLocal(new Date(Date.now() + 36 * 3600_000), 'America/Bogota');
    const res = await registrar(recepcion(), luna(ana.tutorId, { fechaNacimiento: manana })).expect(
      400,
    );
    expect(res.body.detalles).toEqual([
      { campo: 'fechaNacimiento', problema: 'La fecha de nacimiento no puede ser futura' },
    ]);
    await registrar(recepcion(), luna(ana.tutorId, { fechaNacimiento: hoy })).expect(201);
  });

  it('FR-003: el peso en los extremos (0.01 y 999.99) se acepta', async () => {
    const ana = await tutorNuevo();
    expect((await registrarOk(ana.tutorId, { pesoKg: '0.01' })).pesoKg).toBe('0.01');
    expect((await registrarOk(ana.tutorId, { pesoKg: '999.99' })).pesoKg).toBe('999.99');
  });

  it('FR-003: el tutor y la especie deben existir en la clínica (404), también si son de otra clínica', async () => {
    const ana = await tutorNuevo();
    const eva = await tutorNuevo('Eva', CLINICA_B);
    const sinTutor = await registrar(recepcion(), luna(ID_INEXISTENTE)).expect(404);
    expect(sinTutor.body).toMatchObject({
      codigoError: 'TUTOR_NO_ENCONTRADO',
      mensaje: MENSAJE_TUTOR,
    });
    await registrar(recepcion(), luna(eva.tutorId)).expect(404);
    const sinEspecie = await registrar(
      recepcion(),
      luna(ana.tutorId, { especieId: ID_INEXISTENTE }),
    ).expect(404);
    expect(sinEspecie.body).toMatchObject({
      codigoError: 'ESPECIE_NO_ENCONTRADA',
      mensaje: MENSAJE_ESPECIE,
    });
    await registrar(recepcion(), luna(ana.tutorId, { especieId: caninoB })).expect(404);
    expect(m1.mascotas.contadores.size).toBe(0);
  });

  it('FR-003: una especie desactivada no se ofrece para mascotas nuevas', async () => {
    const ana = await tutorNuevo();
    const reptil = (
      await como(admin(), request(m1.url).get('/api/especies?incluirInactivas=true')).expect(200)
    ).body.items.find((e: { codigo: string }) => e.codigo === 'REPTIL');
    await como(admin(), request(m1.url).put(`/admin/especies/${reptil.especieId}`))
      .send({ nombre: reptil.nombre, activa: false, version: reptil.version })
      .expect(200);
    const res = await registrar(
      recepcion(),
      luna(ana.tutorId, { especieId: reptil.especieId }),
    ).expect(400);
    expect(res.body.detalles).toEqual([
      { campo: 'especieId', problema: 'La especie está inactiva' },
    ]);
    await como(admin(), request(m1.url).put(`/admin/especies/${reptil.especieId}`))
      .send({ nombre: reptil.nombre, activa: true, version: reptil.version + 1 })
      .expect(200);
  });

  it('los ids mal formados o campos que no existen en el cuerpo son DATOS_INVALIDOS', async () => {
    const ana = await tutorNuevo();
    expect((await registrar(recepcion(), luna('no-es-uuid')).expect(400)).body.codigoError).toBe(
      'DATOS_INVALIDOS',
    );
    expect(
      (await registrar(recepcion(), luna(ana.tutorId, { especieId: 'x' })).expect(400)).body
        .codigoError,
    ).toBe('DATOS_INVALIDOS');
    await registrar(recepcion(), luna(ana.tutorId, { numeroHistoria: 'HC-999999' })).expect(400);
    await registrar(recepcion(), luna(ana.tutorId, { estado: 'FALLECIDA' })).expect(400);
    await registrar(recepcion(), luna(ana.tutorId, { clinicaId: CLINICA_B })).expect(400);
  });

  it('FR-001: el veterinario y el administrador también registran; el cajero no', async () => {
    const ana = await tutorNuevo();
    await registrar(veterinario(), luna(ana.tutorId)).expect(201);
    await registrar(admin(), luna(ana.tutorId)).expect(201);
    await registrar(cajero(), luna(ana.tutorId)).expect(403);
  });

  it('T017: la búsqueda de tutores trae mascotasActivas con el dato real (antes siempre 0)', async () => {
    const ana = await tutorNuevo('Ana');
    const carlos = await tutorNuevo('Carlos');
    expect(await mascotasActivas(ana.tutorId, 'Ana')).toBe(0);
    await registrar(recepcion(), luna(ana.tutorId)).expect(201);
    await registrar(recepcion(), luna(ana.tutorId, { nombre: 'Nube' })).expect(201);
    await registrar(recepcion(), luna(carlos.tutorId, { nombre: 'Rocky' })).expect(201);
    expect(await mascotasActivas(ana.tutorId, 'Ana')).toBe(2);
    expect(await mascotasActivas(carlos.tutorId, 'Carlos')).toBe(1);
    const veterinaria = await buscarTutores(veterinario(), 'Ana').expect(200);
    expect(veterinaria.body.items[0].mascotasActivas).toBe(2);
  });

  it('T017: una mascota fallecida no cuenta como activa', async () => {
    const ana = await tutorNuevo('Ana');
    const activa = await registrarOk(ana.tutorId);
    const fallecida = await registrarOk(ana.tutorId, { nombre: 'Nube' });
    m1.mascotas.mascotas.set(
      fallecida.mascotaId,
      unaMascota({ ...m1.mascotas.mascotas.get(fallecida.mascotaId)!, estado: 'FALLECIDA' }),
    );
    expect(await mascotasActivas(ana.tutorId, 'Ana')).toBe(1);
    expect(activa.estado).toBe('ACTIVA');
  });
});

describe('Historia 2: la ficha se mantiene al día y muestra alertas', () => {
  it('Alerta visible: una mascota sin alertas recibe la alergia a penicilina y aparece como alerta para todos los roles', async () => {
    const ana = await tutorNuevo();
    const m = await registrarOk(ana.tutorId);
    expect(m.alertas).toEqual([]);
    const res = await editar(
      recepcion(),
      m.mascotaId,
      aEdicion(m, { alergias: 'Penicilina' }),
    ).expect(200);
    expect(res.body).toMatchObject({
      mascotaId: m.mascotaId,
      version: 2,
      alergias: 'Penicilina',
      alertas: [{ tipo: 'ALERGIA', descripcion: 'Penicilina' }],
    });
    for (const token of [recepcion(), veterinario(), admin()]) {
      const lista = await deTutor(token, ana.tutorId).expect(200);
      expect(lista.body.items[0].alertas).toEqual([{ tipo: 'ALERGIA', descripcion: 'Penicilina' }]);
    }
  });

  it('SC-002: las tres alertas escritas aparecen todas en la ficha, y borrar el dato quita la alerta', async () => {
    const ana = await tutorNuevo();
    const m = await registrarOk(ana.tutorId, {
      alergias: 'Penicilina',
      condicionesCronicas: 'Insuficiencia renal',
      alertaComportamiento: 'Muerde',
    });
    expect(m.alertas).toEqual([
      { tipo: 'ALERGIA', descripcion: 'Penicilina' },
      { tipo: 'CONDICION_CRONICA', descripcion: 'Insuficiencia renal' },
      { tipo: 'COMPORTAMIENTO', descripcion: 'Muerde' },
    ]);
    const sin = await editar(recepcion(), m.mascotaId, aEdicion(m, { alergias: null })).expect(200);
    expect(sin.body.alertas.map((a: { tipo: string }) => a.tipo)).toEqual([
      'CONDICION_CRONICA',
      'COMPORTAMIENTO',
    ]);
  });

  it('FR-001: el veterinario edita la ficha; se guarda quién la cambió y el número de historia y el tutor no cambian', async () => {
    const ana = await tutorNuevo();
    const m = await registrarOk(ana.tutorId);
    const res = await editar(
      veterinario(),
      m.mascotaId,
      aEdicion(m, { nombre: 'Luna II', pesoKg: '13.5', color: 'Café' }),
    ).expect(200);
    expect(res.body).toMatchObject({
      nombre: 'Luna II',
      pesoKg: '13.50',
      color: 'Café',
      numeroHistoria: m.numeroHistoria,
      tutorId: ana.tutorId,
    });
    expect(m1.mascotas.auditoria.get(m.mascotaId)!.actualizadoPor).toBe(USUARIO_1);
    expect(m1.outbox.filas).toHaveLength(0);
  });

  it('editar reemplaza los datos: un dato opcional que no viene se borra', async () => {
    const ana = await tutorNuevo();
    const m = await registrarOk(ana.tutorId, { color: 'Café', microchip: microchipNuevo() });
    const { color: _c, microchip: _m, ...sinOpcionales } = aEdicion(m);
    const res = await editar(recepcion(), m.mascotaId, sinOpcionales).expect(200);
    expect(res.body).toMatchObject({ color: null, microchip: null });
  });

  it('Mascota fallecida: editarla se rechaza con «La mascota está registrada como fallecida»', async () => {
    const ana = await tutorNuevo();
    const m = await registrarOk(ana.tutorId);
    m1.mascotas.mascotas.set(
      m.mascotaId,
      unaMascota({ ...m1.mascotas.mascotas.get(m.mascotaId)!, estado: 'FALLECIDA' }),
    );
    const res = await editar(recepcion(), m.mascotaId, aEdicion(m, { nombre: 'Otra' })).expect(409);
    expect(res.body).toMatchObject({
      codigoError: 'MASCOTA_FALLECIDA',
      mensaje: MENSAJE_FALLECIDA,
    });
    expect(m1.mascotas.mascotas.get(m.mascotaId)!.nombre).toBe('Luna');
    const lista = await deTutor(recepcion(), ana.tutorId).expect(200);
    expect(lista.body.items[0].estado).toBe('FALLECIDA');
  });

  it('Edición concurrente: la segunda edición con la versión vieja se rechaza con VERSION_EN_CONFLICTO', async () => {
    const ana = await tutorNuevo();
    const m = await registrarOk(ana.tutorId);
    await editar(recepcion(), m.mascotaId, aEdicion(m, { color: 'Café' })).expect(200);
    const res = await editar(veterinario(), m.mascotaId, aEdicion(m, { color: 'Negro' })).expect(
      409,
    );
    expect(res.body).toMatchObject({
      codigoError: 'VERSION_EN_CONFLICTO',
      mensaje: MENSAJE_VERSION,
    });
    expect(m1.mascotas.mascotas.get(m.mascotaId)!.color).toBe('Café');
    m1.mascotas.conflictosPendientes = 1;
    await editar(recepcion(), m.mascotaId, aEdicion(m, { version: 2 })).expect(409);
  });

  it('editar con el microchip de otra mascota se rechaza; con el propio, no', async () => {
    const ana = await tutorNuevo();
    const a = await registrarOk(ana.tutorId, { microchip: microchipNuevo() });
    const b = await registrarOk(ana.tutorId, { nombre: 'Nube' });
    const res = await editar(
      recepcion(),
      b.mascotaId,
      aEdicion(b, { microchip: a.microchip }),
    ).expect(409);
    expect(res.body).toMatchObject({
      codigoError: 'MICROCHIP_DUPLICADO',
      mensaje: MENSAJE_MICROCHIP,
    });
    await editar(recepcion(), a.mascotaId, aEdicion(a, { color: 'Café' })).expect(200);
  });

  it('editar la raza exige que sea de la especie; la raza que se desactivó después se conserva', async () => {
    const ana = await tutorNuevo();
    const m = await registrarOk(ana.tutorId, { razaId: labrador });
    const res = await editar(recepcion(), m.mascotaId, aEdicion(m, { razaId: persa })).expect(400);
    expect(res.body).toMatchObject({ codigoError: 'RAZA_NO_CORRESPONDE', mensaje: MENSAJE_RAZA });
    const ok = await editar(
      recepcion(),
      m.mascotaId,
      aEdicion(m, { especieId: felino, razaId: persa }),
    ).expect(200);
    expect(ok.body).toMatchObject({ especieId: felino, razaId: persa });
  });

  it('MASCOTA_NO_ENCONTRADA: una mascota que no existe, un id mal formado o una de otra clínica', async () => {
    const eva = await tutorNuevo('Eva', CLINICA_B);
    const deB = (
      await registrar(recepcion(CLINICA_B), luna(eva.tutorId, { especieId: caninoB })).expect(201)
    ).body;
    const cuerpo = { ...luna(eva.tutorId), version: 1 } as Record<string, unknown>;
    delete cuerpo.tutorId;
    for (const id of [ID_INEXISTENTE, 'no-es-uuid', deB.mascotaId]) {
      const res = await editar(recepcion(), id, cuerpo).expect(404);
      expect(res.body).toMatchObject({
        codigoError: 'MASCOTA_NO_ENCONTRADA',
        mensaje: MENSAJE_MASCOTA,
      });
    }
  });

  it('el PUT no acepta cambiar el tutor ni el número de historia por el cuerpo', async () => {
    const ana = await tutorNuevo();
    const m = await registrarOk(ana.tutorId);
    await editar(recepcion(), m.mascotaId, aEdicion(m, { tutorId: ana.tutorId })).expect(400);
    await editar(recepcion(), m.mascotaId, aEdicion(m, { numeroHistoria: 'HC-000999' })).expect(
      400,
    );
    await editar(recepcion(), m.mascotaId, aEdicion(m, { version: undefined })).expect(400);
  });

  it('Mascotas de un tutor: lista las suyas por nombre, con las de otro tutor y otra clínica fuera', async () => {
    const ana = await tutorNuevo();
    const carlos = await tutorNuevo('Carlos');
    await registrar(recepcion(), luna(ana.tutorId, { nombre: 'Zeta' })).expect(201);
    await registrar(recepcion(), luna(ana.tutorId, { nombre: 'Alfa' })).expect(201);
    await registrar(recepcion(), luna(carlos.tutorId, { nombre: 'Rocky' })).expect(201);
    const lista = await deTutor(recepcion(), ana.tutorId).expect(200);
    expect(lista.body.items.map((m: MascotaApi) => m.nombre)).toEqual(['Alfa', 'Zeta']);
    expect(Object.keys(lista.body)).toEqual(['items']);
    const sinMascotas = await tutorNuevo('Eva');
    expect((await deTutor(recepcion(), sinMascotas.tutorId).expect(200)).body).toEqual({
      items: [],
    });
  });

  it('Mascotas de un tutor: TUTOR_NO_ENCONTRADO si no existe, no es uuid o es de otra clínica', async () => {
    const eva = await tutorNuevo('Eva', CLINICA_B);
    for (const id of [ID_INEXISTENTE, 'no-es-uuid', eva.tutorId]) {
      const res = await deTutor(recepcion(), id).expect(404);
      expect(res.body).toMatchObject({
        codigoError: 'TUTOR_NO_ENCONTRADO',
        mensaje: MENSAJE_TUTOR,
      });
    }
  });
});

describe('Historia 3: se cambia el tutor responsable', () => {
  async function lunaDeAna() {
    const ana = await tutorNuevo('Ana');
    const carlos = await tutorNuevo('Carlos', CLINICA_A, {
      aceptaRecordatorios: true,
      email: 'carlos@example.com',
    });
    const m = await registrarOk(ana.tutorId, {
      alergias: 'Penicilina',
      microchip: microchipNuevo(),
    });
    return { ana, carlos, m };
  }

  it('Transferencia: Luna pasa de Ana a Carlos, el historial guarda el cambio y la historia sigue al animal', async () => {
    const { ana, carlos, m } = await lunaDeAna();
    const res = await cambiarTutor(recepcion(), m.mascotaId, {
      tutorId: carlos.tutorId,
      version: m.version,
    }).expect(200);
    expect(res.body).toMatchObject({
      mascotaId: m.mascotaId,
      tutorId: carlos.tutorId,
      numeroHistoria: m.numeroHistoria,
      alergias: 'Penicilina',
      microchip: m.microchip,
      version: 2,
      estado: 'ACTIVA',
    });
    expect(res.body.historialDeTutor).toEqual([
      {
        tutorAnteriorId: ana.tutorId,
        tutorNuevoId: carlos.tutorId,
        cambiadoPor: USUARIO_1,
        cambiadoEn: expect.stringMatching(/-05:00$/),
      },
    ]);
    expect(m1.mascotas.historial).toHaveLength(1);
    expect((await deTutor(recepcion(), ana.tutorId).expect(200)).body.items).toEqual([]);
    const deCarlos = (await deTutor(recepcion(), carlos.tutorId).expect(200)).body
      .items as MascotaApi[];
    expect(deCarlos.map((x) => x.mascotaId)).toEqual([m.mascotaId]);
  });

  it('Transferencia: se publica TUTOR_ACTUALIZADO (CAMBIO_DE_TUTOR) con la mascota y los datos de Carlos, para que M2 avise a Carlos y no a Ana', async () => {
    const { ana, carlos, m } = await lunaDeAna();
    await cambiarTutor(recepcion(), m.mascotaId, {
      tutorId: carlos.tutorId,
      version: m.version,
    }).expect(200);
    expect(avisos()).toHaveLength(1);
    const fila = avisos()[0];
    expect(fila.routingKey).toBe('pacientes.tutor.actualizado');
    expect(fila.sobre).toMatchObject({
      tipoEvento: 'TUTOR_ACTUALIZADO',
      clinicaId: CLINICA_A,
      zonaHoraria: 'America/Bogota',
      moduloOrigen: 'PACIENTES',
    });
    const datos = fila.sobre.datos as {
      motivo: string;
      mascotaId: string;
      tutor: Record<string, unknown>;
      actualizadoEn: string;
    };
    expect(datos.motivo).toBe('CAMBIO_DE_TUTOR');
    expect(datos.mascotaId).toBe(m.mascotaId);
    expect(datos.tutor).toEqual({
      tutorId: carlos.tutorId,
      nombre: 'Carlos Pérez',
      tipoDocumento: 'CC',
      numeroDocumento: m1.tutores.tutores.get(carlos.tutorId)!.documento.numero,
      email: 'carlos@example.com',
      telefono: '3001234567',
      aceptaRecordatorios: true,
    });
    expect(JSON.stringify(datos)).not.toContain(ana.tutorId);
    expect(datos.actualizadoEn).toBe(fila.sobre.ocurridoEn);
  });

  it('T017: tras la transferencia Ana queda con 0 mascotas activas y Carlos con 1', async () => {
    const { ana, carlos, m } = await lunaDeAna();
    expect(await mascotasActivas(ana.tutorId, 'Ana')).toBe(1);
    await cambiarTutor(recepcion(), m.mascotaId, {
      tutorId: carlos.tutorId,
      version: m.version,
    }).expect(200);
    expect(await mascotasActivas(ana.tutorId, 'Ana')).toBe(0);
    expect(await mascotasActivas(carlos.tutorId, 'Carlos')).toBe(1);
    // Un tutor no se borra: Ana sigue existiendo y se encuentra, solo que sin mascotas.
    expect(m1.tutores.tutores.has(ana.tutorId)).toBe(true);
  });

  it('el historial acumula los cambios, del más reciente al más antiguo, y la mascota vuelve a su primer tutor', async () => {
    const { ana, carlos, m } = await lunaDeAna();
    const uno = await cambiarTutor(recepcion(), m.mascotaId, {
      tutorId: carlos.tutorId,
      version: 1,
    }).expect(200);
    await new Promise((r) => setTimeout(r, 5));
    const dos = await cambiarTutor(admin(), m.mascotaId, {
      tutorId: ana.tutorId,
      version: uno.body.version,
    }).expect(200);
    expect(dos.body.tutorId).toBe(ana.tutorId);
    expect(dos.body.historialDeTutor.map((c: Record<string, string>) => c.tutorNuevoId)).toEqual([
      ana.tutorId,
      carlos.tutorId,
    ]);
    expect(avisos()).toHaveLength(2);
  });

  it('solo recepción y administración cambian el tutor: el veterinario y el cajero reciben PROHIBIDO', async () => {
    const { carlos, m } = await lunaDeAna();
    const cuerpo = { tutorId: carlos.tutorId, version: m.version };
    expect(
      (await cambiarTutor(veterinario(), m.mascotaId, cuerpo).expect(403)).body.codigoError,
    ).toBe('PROHIBIDO');
    await cambiarTutor(cajero(), m.mascotaId, cuerpo).expect(403);
    await request(m1.url).patch(`/api/mascotas/${m.mascotaId}/tutor`).send(cuerpo).expect(401);
    expect(avisos()).toHaveLength(0);
    await cambiarTutor(admin(), m.mascotaId, cuerpo).expect(200);
  });

  it('atomicidad: si el aviso no se puede escribir en el outbox, la mascota sigue con su tutor y no queda historial', async () => {
    const { ana, carlos, m } = await lunaDeAna();
    m1.outbox.falloAlAgregar = new Error('el outbox se cayó');
    const res = await cambiarTutor(recepcion(), m.mascotaId, {
      tutorId: carlos.tutorId,
      version: m.version,
    });
    expect(res.status).toBe(422);
    expect(m1.mascotas.mascotas.get(m.mascotaId)).toMatchObject({
      tutorId: ana.tutorId,
      version: 1,
    });
    expect(m1.mascotas.historial).toHaveLength(0);
    expect(avisos()).toHaveLength(0);
    m1.outbox.falloAlAgregar = null;
    await cambiarTutor(recepcion(), m.mascotaId, {
      tutorId: carlos.tutorId,
      version: m.version,
    }).expect(200);
  });

  it('atomicidad: si el historial falla no se publica el aviso y la mascota no cambia', async () => {
    const { ana, carlos, m } = await lunaDeAna();
    m1.mascotas.falloAlAgregarHistorial = new Error('historial caído');
    await cambiarTutor(recepcion(), m.mascotaId, {
      tutorId: carlos.tutorId,
      version: m.version,
    }).expect(422);
    expect(m1.mascotas.mascotas.get(m.mascotaId)!.tutorId).toBe(ana.tutorId);
    expect(avisos()).toHaveLength(0);
  });

  it('Mascota fallecida: no cambia de tutor (MASCOTA_FALLECIDA) y no deja aviso', async () => {
    const { carlos, m } = await lunaDeAna();
    m1.mascotas.mascotas.set(
      m.mascotaId,
      unaMascota({ ...m1.mascotas.mascotas.get(m.mascotaId)!, estado: 'FALLECIDA' }),
    );
    const res = await cambiarTutor(recepcion(), m.mascotaId, {
      tutorId: carlos.tutorId,
      version: 1,
    }).expect(409);
    expect(res.body).toMatchObject({
      codigoError: 'MASCOTA_FALLECIDA',
      mensaje: MENSAJE_FALLECIDA,
    });
    expect(avisos()).toHaveLength(0);
  });

  it('VERSION_EN_CONFLICTO con una versión vieja; MASCOTA_NO_ENCONTRADA y TUTOR_NO_ENCONTRADO (también de otra clínica)', async () => {
    const { carlos, m } = await lunaDeAna();
    const eva = await tutorNuevo('Eva', CLINICA_B);
    await cambiarTutor(recepcion(), m.mascotaId, { tutorId: carlos.tutorId, version: 9 }).expect(
      409,
    );
    const sinMascota = await cambiarTutor(recepcion(), ID_INEXISTENTE, {
      tutorId: carlos.tutorId,
      version: 1,
    }).expect(404);
    expect(sinMascota.body.codigoError).toBe('MASCOTA_NO_ENCONTRADA');
    await cambiarTutor(recepcion(), 'no-es-uuid', { tutorId: carlos.tutorId, version: 1 }).expect(
      404,
    );
    for (const tutorId of [ID_INEXISTENTE, eva.tutorId]) {
      const res = await cambiarTutor(recepcion(), m.mascotaId, { tutorId, version: 1 }).expect(404);
      expect(res.body).toMatchObject({
        codigoError: 'TUTOR_NO_ENCONTRADO',
        mensaje: MENSAJE_TUTOR,
      });
    }
    await cambiarTutor(recepcion(CLINICA_B), m.mascotaId, {
      tutorId: eva.tutorId,
      version: 1,
    }).expect(404);
    expect(avisos()).toHaveLength(0);
  });

  it('transferir a su mismo tutor es DATOS_INVALIDOS y no deja historial ni aviso', async () => {
    const { ana, m } = await lunaDeAna();
    const res = await cambiarTutor(recepcion(), m.mascotaId, {
      tutorId: ana.tutorId,
      version: 1,
    }).expect(400);
    expect(res.body.detalles).toEqual([
      { campo: 'tutorId', problema: 'Ese ya es el tutor de la mascota' },
    ]);
    expect(m1.mascotas.historial).toHaveLength(0);
    expect(avisos()).toHaveLength(0);
  });

  it('el cuerpo exige un tutor uuid y la versión', async () => {
    const { m } = await lunaDeAna();
    await cambiarTutor(recepcion(), m.mascotaId, { version: 1 }).expect(400);
    await cambiarTutor(recepcion(), m.mascotaId, { tutorId: 'x', version: 1 }).expect(400);
    await cambiarTutor(recepcion(), m.mascotaId, { tutorId: ID_INEXISTENTE }).expect(400);
  });
});

describe('Casos límite', () => {
  it('La edad se calcula desde la fecha de nacimiento; si es estimada se muestra «aprox.»', async () => {
    const ana = await tutorNuevo();
    const exacta = await registrarOk(ana.tutorId, { fechaNacimiento: '2020-01-15' });
    const estimada = await registrarOk(ana.tutorId, {
      nombre: 'Nube',
      fechaNacimiento: '2020-01-15',
      fechaNacimientoEstimada: true,
    });
    const sinFecha = await registrarOk(ana.tutorId, { nombre: 'Sol' });
    const hoy = fechaLocal(new Date(), 'America/Bogota');
    const [aH, mH, dH] = hoy.split('-').map(Number);
    const meses = (aH - 2020) * 12 + (mH - 1) - (dH < 15 ? 1 : 0);
    expect(exacta.edad).toEqual({
      anios: Math.floor(meses / 12),
      meses: meses % 12,
      aproximada: false,
    });
    expect(estimada.edad).toEqual({
      anios: Math.floor(meses / 12),
      meses: meses % 12,
      aproximada: true,
    });
    expect(sinFecha.edad).toBeNull();
  });

  it('El número de historia nunca se reutiliza, ni siquiera si la mascota fallece', async () => {
    const ana = await tutorNuevo();
    const primera = await registrarOk(ana.tutorId);
    m1.mascotas.mascotas.set(
      primera.mascotaId,
      unaMascota({ ...m1.mascotas.mascotas.get(primera.mascotaId)!, estado: 'FALLECIDA' }),
    );
    const segunda = await registrarOk(ana.tutorId, { nombre: 'Nube' });
    expect(primera.numeroHistoria).toBe('HC-000001');
    expect(segunda.numeroHistoria).toBe('HC-000002');
    // Una mascota no se borra: no existe ninguna operación de borrado.
    for (const ruta of [
      `/api/mascotas/${primera.mascotaId}`,
      `/api/mascotas/${primera.mascotaId}/tutor`,
    ]) {
      const res = await como(admin(), request(m1.url).delete(ruta));
      expect([404, 405]).toContain(res.status);
    }
    expect(m1.mascotas.mascotas.has(primera.mascotaId)).toBe(true);
  });

  it('todos los tamaños (también «no aplica») y los tres sexos se aceptan; el tamaño queda en la ficha para el precio por tamaño', async () => {
    const ana = await tutorNuevo();
    for (const tamano of ['PEQUENO', 'MEDIANO', 'GRANDE', 'GIGANTE', 'NO_APLICA']) {
      expect((await registrarOk(ana.tutorId, { tamano })).tamano).toBe(tamano);
    }
    for (const sexo of ['MACHO', 'HEMBRA', 'DESCONOCIDO']) {
      expect((await registrarOk(ana.tutorId, { sexo })).sexo).toBe(sexo);
    }
  });

  it('el cajero no consulta las mascotas de un tutor; sin token es NO_AUTENTICADO', async () => {
    const ana = await tutorNuevo();
    await deTutor(cajero(), ana.tutorId).expect(403);
    expect(
      (await request(m1.url).get(`/api/tutores/${ana.tutorId}/mascotas`).expect(401)).body
        .codigoError,
    ).toBe('NO_AUTENTICADO');
    await request(m1.url).post('/api/mascotas').send(luna(ana.tutorId)).expect(401);
    await request(m1.url).put(`/api/mascotas/${ID_INEXISTENTE}`).send({}).expect(401);
  });

  it('un superadministrador sin clínica recibe PROHIBIDO y la sede activa no se exige', async () => {
    const ana = await tutorNuevo();
    await registrar(tokenDe(['SUPERADMIN', 'RECEPCIONISTA'], null), luna(ana.tutorId)).expect(403);
    const sinSedes = firmarToken(m1.par, claimsBase({ roles: ['RECEPCIONISTA'], sedes: [] }));
    await registrar(sinSedes, luna(ana.tutorId)).expect(201);
  });
});

describe('NFR-001 y privacidad', () => {
  it('un fallo inesperado no devuelve el microchip ni los datos de la mascota', async () => {
    const ana = await tutorNuevo();
    const microchip = microchipNuevo();
    const m = await registrarOk(ana.tutorId, { microchip });
    const carlos = await tutorNuevo('Carlos');
    m1.outbox.falloAlAgregar = new Error(`falla con ${microchip} y ${m.nombre}`);
    const res = await cambiarTutor(recepcion(), m.mascotaId, {
      tutorId: carlos.tutorId,
      version: 1,
    });
    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).not.toContain(microchip);
  });
});

describe('OpenAPI y contrato', () => {
  it('T029: /docs-json documenta los cuatro endpoints con sus roles, errores y el evento', async () => {
    const doc = (await request(m1.url).get('/docs-json').expect(200)).body;
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining([
        '/api/mascotas',
        '/api/mascotas/{mascotaId}',
        '/api/mascotas/{mascotaId}/tutor',
        '/api/tutores/{tutorId}/mascotas',
      ]),
    );
    expect(doc.paths['/api/mascotas'].post.description).toContain(
      'RECEPCIONISTA, VETERINARIO, ADMIN_CLINICA',
    );
    expect(doc.paths['/api/mascotas'].post.responses['409'].description).toContain(
      'MICROCHIP_DUPLICADO',
    );
    expect(doc.paths['/api/mascotas'].post.responses['400'].description).toContain(
      'RAZA_NO_CORRESPONDE',
    );
    expect(doc.paths['/api/mascotas/{mascotaId}'].put.responses['409'].description).toContain(
      'MASCOTA_FALLECIDA',
    );
    expect(doc.paths['/api/mascotas/{mascotaId}'].put.responses['409'].description).toContain(
      'VERSION_EN_CONFLICTO',
    );
    expect(doc.paths['/api/tutores/{tutorId}/mascotas'].get.responses['404'].description).toContain(
      'TUTOR_NO_ENCONTRADO',
    );
    const patch = doc.paths['/api/mascotas/{mascotaId}/tutor'].patch;
    expect(patch.description).toContain('RECEPCIONISTA, ADMIN_CLINICA');
    expect(patch.description).toContain('pacientes.tutor.actualizado');
    expect(patch.description).toContain('CAMBIO_DE_TUTOR');
  });

  it('T004: el módulo declara el evento y su routing key', () => {
    expect(MODULO.eventosPublicados).toContainEqual({
      tipoEvento: 'TUTOR_ACTUALIZADO',
      routingKey: 'pacientes.tutor.actualizado',
    });
  });
});
