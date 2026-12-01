// Feature M1-005
// Registrar fallecimiento, de punta a punta: la app de M1 con el módulo REAL del contexto `registro`
// (controllers, casos de uso, guards RS256, adaptador del outbox con la fábrica de sobres real) y el
// catálogo de M1-001, con el acceso a datos y el outbox en memoria. Cada escenario de la spec lleva
// su nombre. Lo que hace M2 al recibir el aviso (M2-011: cancelar las citas) no se puede probar
// aquí: se prueba que el aviso correcto queda en el outbox, en la misma transacción del cambio, y
// que cumple el contrato (test/contract/mascota-inactivada.publicacion.spec.ts).
import request from 'supertest';
import { fechaLocal } from '../../src/domain/model/shared/fechas';
import { crearAppRegistro, type AppRegistro } from '../support/app-registro';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1, USUARIO_1 } from '../support/tokens';

const CLINICA_B = '55555555-5555-4555-8555-555555555555';
const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MENSAJE_FECHA = 'La fecha debe estar entre el nacimiento y hoy.';
const MENSAJE_FALLECIDA = 'La mascota está registrada como fallecida.';
const MENSAJE_MASCOTA = 'La mascota no existe en la clínica.';
const MENSAJE_VERSION = 'Otra persona modificó el recurso; recárguelo y vuelva a intentar.';
const ZONA = 'America/Bogota';

let m1: AppRegistro;
let canino: string;
let caninoB: string;

const tokenDe = (roles: string[], clinicaId: string | null = CLINICA_A, extra = {}) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1], ...extra }));
const recepcion = (clinicaId = CLINICA_A) => tokenDe(['RECEPCIONISTA'], clinicaId);
const veterinario = (extra = {}) => tokenDe(['VETERINARIO'], CLINICA_A, extra);
const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
const registrar = (token: string, cuerpo: object) =>
  como(token, request(m1.url).post('/api/mascotas')).send(cuerpo);
const deTutor = (token: string, tutorId: string) =>
  como(token, request(m1.url).get(`/api/tutores/${tutorId}/mascotas`));
const fallecer = (token: string, id: string, cuerpo: object) =>
  como(token, request(m1.url).post(`/api/mascotas/${id}/fallecimiento`)).send(cuerpo);

/** `YYYY-MM-DD` de hoy ± `dias` en la zona de la clínica. */
const dia = (dias: number) => fechaLocal(new Date(Date.now() + dias * 86_400_000), ZONA);

interface FichaApi {
  mascotaId: string;
  numeroHistoria: string;
  nombre: string;
  estado: string;
  version: number;
  actualizadoEn: string | null;
  fallecimiento: {
    fecha: string;
    causa: string | null;
    registradoPor: string | null;
    registradaEn: string | null;
  } | null;
}

let documento = 2_000_000_000;
async function tutorNuevo(clinicaId = CLINICA_A): Promise<string> {
  const res = await como(recepcion(clinicaId), request(m1.url).post('/api/tutores'))
    .send({
      tipoDocumento: 'CC',
      numeroDocumento: String(++documento),
      nombres: 'Ana',
      apellidos: 'Pérez',
    })
    .expect(201);
  return res.body.tutorId;
}
/** Registra una mascota y devuelve su ficha leída de la lista del tutor. */
async function mascotaNueva(
  tutorId: string,
  cambios: object = {},
  clinicaId = CLINICA_A,
): Promise<FichaApi> {
  const { body } = await registrar(recepcion(clinicaId), {
    tutorId,
    nombre: 'Luna',
    especieId: clinicaId === CLINICA_A ? canino : caninoB,
    sexo: 'HEMBRA',
    esterilizado: false,
    tamano: 'MEDIANO',
    fechaNacimiento: '2024-03-10',
    ...cambios,
  }).expect(201);
  return fichaDe(tutorId, body.mascotaId, clinicaId);
}
async function fichaDe(tutorId: string, mascotaId: string, clinicaId = CLINICA_A) {
  const lista = await deTutor(recepcion(clinicaId), tutorId).expect(200);
  return (lista.body.items as FichaApi[]).find((m) => m.mascotaId === mascotaId)!;
}
const avisos = () => m1.outbox.filas.filter((f) => f.tipoEvento === 'MASCOTA_INACTIVADA');

beforeAll(async () => {
  m1 = await crearAppRegistro();
  const idsDe = async (clinicaId: string) => {
    const r = await como(
      tokenDe(['ADMIN_CLINICA'], clinicaId),
      request(m1.url).get('/api/especies'),
    ).expect(200);
    return (r.body.items as Array<{ codigo: string; especieId: string }>).find(
      (e) => e.codigo === 'CANINO',
    )!.especieId;
  };
  canino = await idsDe(CLINICA_A);
  caninoB = await idsDe(CLINICA_B);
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

describe('Historia 1: se registra el fallecimiento', () => {
  it('Registro: Luna «Activa» con fecha de ayer queda «Fallecida», se publica MASCOTA_INACTIVADA y la ficha guarda quién y cuándo', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana);
    const ayer = dia(-1);

    const res = await fallecer(recepcion(), luna.mascotaId, {
      fecha: ayer,
      causa: 'Insuficiencia renal',
      version: luna.version,
    }).expect(200);
    expect(res.body).toEqual({ mascotaId: luna.mascotaId, estado: 'FALLECIDA', version: 2 });

    const ficha = await fichaDe(ana, luna.mascotaId);
    expect(ficha).toMatchObject({ estado: 'FALLECIDA', version: 2 });
    expect(ficha.fallecimiento).toEqual({
      fecha: ayer,
      causa: 'Insuficiencia renal',
      registradoPor: USUARIO_1,
      registradaEn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T[\d:]{8}-05:00$/),
    });
    expect(m1.mascotas.auditoria.get(luna.mascotaId)!.actualizadoPor).toBe(USUARIO_1);

    // El aviso que M2 (M2-011) usa para cancelar las citas futuras: uno solo, con la mascota y la fecha.
    expect(avisos()).toHaveLength(1);
    const aviso = avisos()[0];
    expect(aviso.routingKey).toBe('pacientes.mascota.inactivada');
    expect(aviso.sobre.clinicaId).toBe(CLINICA_A);
    expect(aviso.sobre.datos).toEqual({
      mascotaId: luna.mascotaId,
      nombre: 'Luna',
      motivo: 'FALLECIMIENTO',
      fecha: ayer,
      registradaEn: ficha.fallecimiento!.registradaEn,
    });
  });

  it('el veterinario también lo registra y el responsable es quien tiene el token; la causa es opcional', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana);
    await fallecer(veterinario({ sub: '99999999-9999-4999-8999-999999999999' }), luna.mascotaId, {
      fecha: dia(0),
      version: luna.version,
    }).expect(200);
    const ficha = await fichaDe(ana, luna.mascotaId);
    expect(ficha.fallecimiento).toMatchObject({ fecha: dia(0), causa: null });
    expect(ficha.fallecimiento!.registradoPor).not.toBeNull();
    expect(avisos()).toHaveLength(1);
  });

  it('Fecha imposible: una mascota nacida en 2024 con fallecimiento en 2023 se rechaza y no cambia ni publica nada', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana, { fechaNacimiento: '2024-03-10' });
    const res = await fallecer(recepcion(), luna.mascotaId, {
      fecha: '2023-12-31',
      version: luna.version,
    }).expect(400);
    expect(res.body).toMatchObject({
      codigoError: 'FECHA_FALLECIMIENTO_INVALIDA',
      mensaje: MENSAJE_FECHA,
    });
    expect(await fichaDe(ana, luna.mascotaId)).toMatchObject({ estado: 'ACTIVA', version: 1 });
    expect(avisos()).toEqual([]);
  });

  it('Fecha imposible: una fecha futura también se rechaza; hoy y el día del nacimiento valen', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana, { fechaNacimiento: dia(-30) });
    const manana = await fallecer(recepcion(), luna.mascotaId, {
      fecha: dia(1),
      version: 1,
    }).expect(400);
    expect(manana.body.codigoError).toBe('FECHA_FALLECIMIENTO_INVALIDA');
    await fallecer(recepcion(), luna.mascotaId, { fecha: dia(-30), version: 1 }).expect(200);
    const nube = await mascotaNueva(ana, { nombre: 'Nube' });
    await fallecer(recepcion(), nube.mascotaId, { fecha: dia(0), version: 1 }).expect(200);
  });

  it('una mascota sin fecha de nacimiento acepta cualquier fecha pasada', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana, { fechaNacimiento: undefined });
    await fallecer(recepcion(), luna.mascotaId, { fecha: '2001-05-05', version: 1 }).expect(200);
  });

  it('Doble registro: una mascota ya «Fallecida» se rechaza con MASCOTA_FALLECIDA y no se envía otro aviso', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana);
    await fallecer(recepcion(), luna.mascotaId, { fecha: dia(-1), version: 1 }).expect(200);
    expect(avisos()).toHaveLength(1);

    for (const version of [1, 2]) {
      const res = await fallecer(veterinario(), luna.mascotaId, { fecha: dia(0), version }).expect(
        409,
      );
      expect(res.body).toMatchObject({
        codigoError: 'MASCOTA_FALLECIDA',
        mensaje: MENSAJE_FALLECIDA,
      });
    }
    expect(avisos()).toHaveLength(1);
    expect((await fichaDe(ana, luna.mascotaId)).fallecimiento!.fecha).toBe(dia(-1));
  });
});

describe('Validación del cuerpo', () => {
  it('sin fecha, con una fecha irreal o mal formada, o sin versión: DATOS_INVALIDOS (400) y nada cambia', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana);
    const cuerpos: object[] = [
      { version: 1 },
      { fecha: '', version: 1 },
      { fecha: '2026-02-30', version: 1 },
      { fecha: '04/12/2026', version: 1 },
      { fecha: 20261204, version: 1 },
      { fecha: dia(-1) },
      { fecha: dia(-1), version: 0 },
      { fecha: dia(-1), version: '1' },
      { fecha: dia(-1), version: 1, extra: true },
      { fecha: dia(-1), version: 1, estado: 'ACTIVA' },
    ];
    for (const cuerpo of cuerpos) {
      const res = await fallecer(recepcion(), luna.mascotaId, cuerpo).expect(400);
      expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    }
    expect(await fichaDe(ana, luna.mascotaId)).toMatchObject({ estado: 'ACTIVA', version: 1 });
    expect(avisos()).toEqual([]);
  });

  it('la causa admite hasta 500 caracteres, se recorta y en blanco es ausente', async () => {
    const ana = await tutorNuevo();
    const larga = await mascotaNueva(ana, { nombre: 'Larga' });
    const res = await fallecer(recepcion(), larga.mascotaId, {
      fecha: dia(-1),
      causa: 'a'.repeat(501),
      version: 1,
    }).expect(400);
    expect(res.body.codigoError).toBe('DATOS_INVALIDOS');
    await fallecer(recepcion(), larga.mascotaId, {
      fecha: dia(-1),
      causa: ` ${'a'.repeat(500)} `,
      version: 1,
    }).expect(200);
    expect((await fichaDe(ana, larga.mascotaId)).fallecimiento!.causa).toHaveLength(500);
    const vacia = await mascotaNueva(ana, { nombre: 'Vacia' });
    await fallecer(recepcion(), vacia.mascotaId, {
      fecha: dia(-1),
      causa: '   ',
      version: 1,
    }).expect(200);
    expect((await fichaDe(ana, vacia.mascotaId)).fallecimiento!.causa).toBeNull();
  });
});

describe('Errores, roles y aislamiento', () => {
  it('una mascota inexistente, de otra clínica o con un id mal formado es MASCOTA_NO_ENCONTRADA (404)', async () => {
    const eva = await tutorNuevo(CLINICA_B);
    const deB = await mascotaNueva(eva, {}, CLINICA_B);
    for (const id of [ID_INEXISTENTE, 'no-es-uuid', deB.mascotaId]) {
      const res = await fallecer(recepcion(), id, { fecha: dia(-1), version: 1 }).expect(404);
      expect(res.body).toMatchObject({
        codigoError: 'MASCOTA_NO_ENCONTRADA',
        mensaje: MENSAJE_MASCOTA,
      });
    }
    // La de la otra clínica sigue activa y sin aviso.
    expect((await fichaDe(eva, deB.mascotaId, CLINICA_B)).estado).toBe('ACTIVA');
    expect(avisos()).toEqual([]);
  });

  it('una versión vieja es VERSION_EN_CONFLICTO (409) y no se publica nada', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana);
    const res = await fallecer(recepcion(), luna.mascotaId, { fecha: dia(-1), version: 5 }).expect(
      409,
    );
    expect(res.body).toMatchObject({
      codigoError: 'VERSION_EN_CONFLICTO',
      mensaje: MENSAJE_VERSION,
    });
    m1.mascotas.conflictosPendientes = 1;
    await fallecer(recepcion(), luna.mascotaId, { fecha: dia(-1), version: 1 }).expect(409);
    expect(await fichaDe(ana, luna.mascotaId)).toMatchObject({ estado: 'ACTIVA', version: 1 });
    expect(avisos()).toEqual([]);
  });

  it('solo recepción y veterinaria: administración y caja reciben PROHIBIDO (403); sin token, NO_AUTENTICADO (401)', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana);
    for (const roles of [['ADMIN_CLINICA'], ['CAJERO']]) {
      const res = await fallecer(tokenDe(roles), luna.mascotaId, {
        fecha: dia(-1),
        version: 1,
      }).expect(403);
      expect(res.body.codigoError).toBe('PROHIBIDO');
    }
    const sinClinica = await fallecer(
      tokenDe(['SUPERADMIN', 'RECEPCIONISTA'], null),
      luna.mascotaId,
      {
        fecha: dia(-1),
        version: 1,
      },
    ).expect(403);
    expect(sinClinica.body.codigoError).toBe('PROHIBIDO');
    const sinToken = await request(m1.url)
      .post(`/api/mascotas/${luna.mascotaId}/fallecimiento`)
      .send({ fecha: dia(-1), version: 1 })
      .expect(401);
    expect(sinToken.body.codigoError).toBe('NO_AUTENTICADO');
    expect((await fichaDe(ana, luna.mascotaId)).estado).toBe('ACTIVA');
    expect(avisos()).toEqual([]);
  });

  it('no depende de la sede activa: funciona sin X-Sede-Id y con un token sin sedes', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana);
    await fallecer(tokenDe(['VETERINARIO'], CLINICA_A, { sedes: [] }), luna.mascotaId, {
      fecha: dia(-1),
      version: 1,
    }).expect(200);
  });
});

describe('Reglas: irreversible, historia conservada, un aviso por fallecimiento', () => {
  it('NFR-001 atomicidad: si el aviso no se puede escribir en el outbox, la mascota sigue «Activa»', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana);
    m1.outbox.falloAlAgregar = new Error('outbox caído');
    const res = await fallecer(recepcion(), luna.mascotaId, { fecha: dia(-1), version: 1 });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(res.body)).not.toContain('outbox caído');
    expect(await fichaDe(ana, luna.mascotaId)).toMatchObject({
      estado: 'ACTIVA',
      version: 1,
      fallecimiento: null,
    });
    expect(avisos()).toEqual([]);
    // Cuando el outbox vuelve, el mismo registro sale completo.
    m1.outbox.falloAlAgregar = null;
    await fallecer(recepcion(), luna.mascotaId, { fecha: dia(-1), version: 1 }).expect(200);
    expect(avisos()).toHaveLength(1);
  });

  it('BR-001 no hay «deshacer»: una fallecida no se edita, no cambia de tutor y no hay ruta que la reactive ni la borre', async () => {
    const ana = await tutorNuevo();
    const eva = await tutorNuevo();
    const luna = await mascotaNueva(ana);
    await fallecer(recepcion(), luna.mascotaId, { fecha: dia(-1), version: 1 }).expect(200);

    const edicion = {
      nombre: 'Luna 2',
      especieId: canino,
      sexo: 'HEMBRA',
      esterilizado: false,
      tamano: 'MEDIANO',
      version: 2,
    };
    const editar = await como(recepcion(), request(m1.url).put(`/api/mascotas/${luna.mascotaId}`))
      .send(edicion)
      .expect(409);
    expect(editar.body.codigoError).toBe('MASCOTA_FALLECIDA');
    const cambiar = await como(
      recepcion(),
      request(m1.url).patch(`/api/mascotas/${luna.mascotaId}/tutor`),
    )
      .send({ tutorId: eva, version: 2 })
      .expect(409);
    expect(cambiar.body.codigoError).toBe('MASCOTA_FALLECIDA');
    for (const metodo of ['delete', 'patch', 'put'] as const) {
      const res = await como(
        recepcion(),
        request(m1.url)[metodo](`/api/mascotas/${luna.mascotaId}/fallecimiento`),
      ).send({});
      expect([404, 405]).toContain(res.status);
    }
    expect(await fichaDe(ana, luna.mascotaId)).toMatchObject({
      estado: 'FALLECIDA',
      nombre: 'Luna',
    });
  });

  it('BR-002: la fallecida conserva su ficha, su número de historia y sigue en la lista de su tutor; ya no cuenta como activa', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana);
    const nube = await mascotaNueva(ana, { nombre: 'Nube' });
    const activas = async () => {
      const res = await como(recepcion(), request(m1.url).get('/api/tutores?q=Ana')).expect(200);
      return (res.body.items as Array<{ tutorId: string; mascotasActivas: number }>).find(
        (t) => t.tutorId === ana,
      )!.mascotasActivas;
    };
    expect(await activas()).toBe(2);
    await fallecer(recepcion(), luna.mascotaId, { fecha: dia(-1), version: 1 }).expect(200);

    expect(await activas()).toBe(1);
    const lista = (await deTutor(recepcion(), ana).expect(200)).body.items as FichaApi[];
    expect(lista.map((m) => [m.nombre, m.estado, m.numeroHistoria])).toEqual([
      ['Luna', 'FALLECIDA', luna.numeroHistoria],
      ['Nube', 'ACTIVA', nube.numeroHistoria],
    ]);
    // El veterinario también la consulta.
    const vet = await deTutor(veterinario(), ana).expect(200);
    expect(
      (vet.body.items as FichaApi[]).find((m) => m.nombre === 'Luna')!.fallecimiento,
    ).not.toBeNull();
    // El número de historia de la fallecida no se reutiliza.
    const otra = await mascotaNueva(ana, { nombre: 'Otra' });
    expect(otra.numeroHistoria).not.toBe(luna.numeroHistoria);
  });

  it('SC-001: cada fallecimiento registrado envía exactamente un aviso, también con dos envíos a la vez', async () => {
    const ana = await tutorNuevo();
    const nombres = ['A', 'B', 'C', 'D', 'E'];
    const mascotas = [];
    for (const nombre of nombres) mascotas.push(await mascotaNueva(ana, { nombre }));
    for (const m of mascotas) {
      await fallecer(recepcion(), m.mascotaId, { fecha: dia(-1), version: 1 }).expect(200);
    }
    expect(avisos()).toHaveLength(5);
    expect(
      new Set(avisos().map((a) => (a.sobre.datos as { mascotaId: string }).mascotaId)).size,
    ).toBe(5);

    // Doble clic: dos peticiones simultáneas con la misma versión; solo una gana y publica.
    const luna = await mascotaNueva(ana, { nombre: 'Luna' });
    const [r1, r2] = await Promise.all([
      fallecer(recepcion(), luna.mascotaId, { fecha: dia(-1), version: 1 }),
      fallecer(veterinario(), luna.mascotaId, { fecha: dia(-1), version: 1 }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    expect(
      avisos().filter((a) => (a.sobre.datos as { mascotaId: string }).mascotaId === luna.mascotaId),
    ).toHaveLength(1);
  });

  it('SC-002: una fallecida ya no admite cambios de ficha (la agenda y las atenciones nuevas dependen de este estado)', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana);
    await fallecer(recepcion(), luna.mascotaId, { fecha: dia(-1), version: 1 }).expect(200);
    expect((await fichaDe(ana, luna.mascotaId)).estado).toBe('FALLECIDA');
    expect(avisos()[0].sobre.datos).toMatchObject({ motivo: 'FALLECIMIENTO' });
  });

  it('el aviso lleva el offset de la clínica del token, no el de la máquina', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana);
    await fallecer(
      tokenDe(['RECEPCIONISTA'], CLINICA_A, { zonaHoraria: 'America/Mexico_City' }),
      luna.mascotaId,
      {
        fecha: dia(-1),
        version: 1,
      },
    ).expect(200);
    const sobre = avisos()[0].sobre;
    expect(sobre.zonaHoraria).toBe('America/Mexico_City');
    expect(sobre.ocurridoEn).toMatch(/-0[56]:00$/);
    expect((sobre.datos as { registradaEn: string }).registradaEn).toBe(sobre.ocurridoEn);
  });
});

describe('OpenAPI y contrato', () => {
  it('T019: /docs-json documenta el endpoint con sus roles, errores y el evento', async () => {
    const doc = (await request(m1.url).get('/docs-json').expect(200)).body;
    const ruta = doc.paths['/api/mascotas/{mascotaId}/fallecimiento'];
    expect(ruta.post.description).toContain('RECEPCIONISTA, VETERINARIO');
    expect(ruta.post.description).toContain('MASCOTA_INACTIVADA');
    expect(ruta.post.description).toContain('pacientes.mascota.inactivada');
    expect(ruta.post.responses['400'].description).toContain('FECHA_FALLECIMIENTO_INVALIDA');
    expect(ruta.post.responses['404'].description).toContain('MASCOTA_NO_ENCONTRADA');
    expect(ruta.post.responses['409'].description).toContain('MASCOTA_FALLECIDA');
    expect(ruta.post.responses['409'].description).toContain('VERSION_EN_CONFLICTO');
    expect(Object.keys(ruta)).toEqual(['post']);
    const cuerpo = doc.components.schemas.RegistrarFallecimientoDto;
    expect(cuerpo.required).toEqual(expect.arrayContaining(['fecha', 'version']));
    expect(Object.keys(cuerpo.properties).sort()).toEqual(['causa', 'fecha', 'version']);
    expect(doc.components.schemas.MascotaDto.properties.fallecimiento).toBeDefined();
  });
});
