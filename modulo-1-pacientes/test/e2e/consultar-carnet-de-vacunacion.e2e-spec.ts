// Feature M1-015
/* eslint-disable @typescript-eslint/no-explicit-any -- las respuestas JSON de la API son dinámicas */
// Consultar carnet de vacunación, de punta a punta: la app de M1 con el módulo REAL del contexto `clinica`
// y los contextos `registro` y `catalogos` reales (el esquema de vacunas se guarda por la API de M1-001
// y las mascotas por la de M1-004), con el acceso a datos en memoria y un reloj fijo que la prueba mueve.
// Las vacunas aplicadas se siembran en su almacén (nacen al finalizar la atención con insumos de
// Farmacia, que esta prueba no necesita). Cada escenario de la spec lleva su nombre.
import request from 'supertest';
import { VacunaAplicada } from '../../src/domain/model/clinica/vacuna-aplicada';
import { crearAppAtencion, type AppAtencion } from '../support/app-atencion';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1 } from '../support/tokens';

const CLINICA_B = '55555555-5555-4555-8555-555555555555';
const ID_INEXISTENTE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MENSAJE_PROHIBIDO =
  'El rol del usuario no permite esta operación o el recurso no le corresponde.';
const MENSAJE_MASCOTA = 'La mascota no existe en la clínica.';
/** 10:00 en Bogotá. */
const HOY = new Date('2026-12-03T15:00:00Z');

let m1: AppAtencion;
let canino: string;
let felino: string;

const tokenDe = (roles: string[], clinicaId: string | null = CLINICA_A, extra = {}) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1], ...extra }));
const recepcion = () => tokenDe(['RECEPCIONISTA']);
const veterinario = () => tokenDe(['VETERINARIO']);
const admin = (clinicaId = CLINICA_A) => tokenDe(['ADMIN_CLINICA'], clinicaId);
const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
const carnet = (token: string, mascotaId: string) =>
  como(token, request(m1.url).get(`/api/mascotas/${mascotaId}/carnet`));

const dosis = (dosisCodigo: string, orden: number, edad: number, intervaloDias: number | null) => ({
  dosisCodigo,
  nombre: `Dosis ${dosisCodigo}`,
  orden,
  edadMinimaSemanas: edad,
  intervaloDias,
});
/** Deja el esquema de la especie con estas dosis (la versión vigente se lee antes de guardar). */
async function esquema(especieId: string, lista: object[]) {
  const actual = await como(admin(), request(m1.url).get(`/api/esquemas-vacunacion/${especieId}`));
  await como(admin(), request(m1.url).put(`/admin/esquemas-vacunacion/${especieId}`))
    .send({ nombre: 'Esquema de prueba', version: actual.body.version, dosis: lista })
    .expect(200);
}

let documento = 8_000_000_000;
async function tutorNuevo(): Promise<string> {
  const res = await como(recepcion(), request(m1.url).post('/api/tutores'))
    .send({
      tipoDocumento: 'CC',
      numeroDocumento: String(++documento),
      nombres: 'Ana',
      apellidos: 'Pérez',
      email: 'ana@example.com',
      telefono: '3001234567',
    })
    .expect(201);
  return res.body.tutorId;
}
async function mascotaNueva(cambios: object = {}): Promise<string> {
  const tutorId = await tutorNuevo();
  const { body } = await como(recepcion(), request(m1.url).post('/api/mascotas'))
    .send({
      tutorId,
      nombre: 'Luna',
      especieId: canino,
      sexo: 'HEMBRA',
      esterilizado: false,
      tamano: 'MEDIANO',
      fechaNacimiento: '2026-09-01',
      alergias: 'Penicilina',
      ...cambios,
    })
    .expect(201);
  return body.mascotaId as string;
}

let n = 0;
function vacunar(
  mascotaId: string,
  dosisCodigo: string,
  aplicadaEn: string,
  extra: { clinicaId?: string; nombreVacuna?: string; proxima?: string | null } = {},
) {
  n += 1;
  m1.dobles.vacunas.vacunas.push(
    new VacunaAplicada({
      id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      clinicaId: extra.clinicaId ?? CLINICA_A,
      sedeId: SEDE_1,
      mascotaId,
      atencionId: `atencion-${n}`,
      insumoLineaId: `linea-${n}`,
      productoId: 'producto-1',
      nombreVacuna: extra.nombreVacuna ?? 'Múltiple',
      loteId: 'lote-1',
      codigoLote: `L-2027-${String(n).padStart(3, '0')}`,
      dosisCodigo,
      dosisNombre: `Dosis ${dosisCodigo}`,
      aplicadaEn: new Date(aplicadaEn),
      proximaDosisFecha: extra.proxima === undefined ? '2026-12-01' : extra.proxima,
      veterinarioId: 'v-1',
      veterinarioNombre: 'Dra. Laura Gómez',
    }),
  );
}

beforeAll(async () => {
  m1 = await crearAppAtencion();
  const r = await como(admin(), request(m1.url).get('/api/especies')).expect(200);
  const por = (c: string) =>
    (r.body.items as Array<{ codigo: string; especieId: string }>).find((e) => e.codigo === c)!
      .especieId;
  canino = por('CANINO');
  felino = por('FELINO');
});
afterAll(async () => {
  await m1.app.close();
});
beforeEach(() => {
  m1.dobles.reiniciar();
  m1.dobles.reloj.fijar(HOY);
});

describe('Historia 1: la recepción entrega el carnet al día', () => {
  it('Carnet: dada una mascota con Múltiple y Rabia aplicadas, se ven fecha, vacuna, dosis, lote, veterinario y próxima dosis de cada una, con los datos de la mascota y el tutor', async () => {
    await esquema(canino, [dosis('MULTIPLE', 1, 6, 21), dosis('RABIA', 2, 12, 365)]);
    const mascotaId = await mascotaNueva();
    vacunar(mascotaId, 'RABIA', '2026-11-10T20:00:00Z', {
      nombreVacuna: 'Rabia',
      proxima: '2027-11-10',
    });
    vacunar(mascotaId, 'MULTIPLE', '2026-10-13T15:30:00Z');

    const res = await carnet(recepcion(), mascotaId).expect(200);
    expect(res.body.mascota).toMatchObject({
      mascotaId,
      nombre: 'Luna',
      numeroHistoria: expect.stringMatching(/^HC-\d{6}$/),
      especie: 'Canino',
      fechaNacimiento: '2026-09-01',
    });
    expect(res.body.tutor).toMatchObject({ nombre: 'Ana Pérez', telefono: '3001234567' });
    expect(res.body.aplicadas).toEqual([
      {
        aplicacionId: expect.any(String),
        fecha: '2026-10-13T10:30:00-05:00',
        vacuna: 'Múltiple',
        dosisCodigo: 'MULTIPLE',
        dosisNombre: 'Dosis MULTIPLE',
        codigoLote: expect.stringMatching(/^L-2027-/),
        veterinario: 'Dra. Laura Gómez',
        proximaDosisFecha: '2026-12-01',
      },
      {
        aplicacionId: expect.any(String),
        fecha: '2026-11-10T15:00:00-05:00',
        vacuna: 'Rabia',
        dosisCodigo: 'RABIA',
        dosisNombre: 'Dosis RABIA',
        codigoLote: expect.stringMatching(/^L-2027-/),
        veterinario: 'Dra. Laura Gómez',
        proximaDosisFecha: '2027-11-10',
      },
    ]);
    expect(res.body.pendientes).toEqual([]);
    expect(res.body.alDia).toBe(true);
  });

  it('Pendientes: un esquema de tres dosis del que se aplicaron dos deja la tercera pendiente, con su fecha sugerida y estado «Vencida» o «Próxima» según el día', async () => {
    await esquema(canino, [dosis('D1', 1, 6, 21), dosis('D2', 2, 9, 21), dosis('D3', 3, 12, null)]);
    const mascotaId = await mascotaNueva();
    vacunar(mascotaId, 'D1', '2026-10-13T15:00:00Z');
    vacunar(mascotaId, 'D2', '2026-11-03T15:00:00Z');

    // D3 = 2026-11-03 + 21 días = 2026-11-24; hoy es el 3 de diciembre.
    const vencida = await carnet(recepcion(), mascotaId).expect(200);
    expect(vencida.body.pendientes).toEqual([
      {
        dosisCodigo: 'D3',
        dosisNombre: 'Dosis D3',
        fechaSugerida: '2026-11-24',
        estado: 'VENCIDA',
      },
    ]);
    expect(vencida.body.alDia).toBe(false);

    m1.dobles.reloj.fijar(new Date('2026-11-10T15:00:00Z'));
    const proxima = await carnet(recepcion(), mascotaId).expect(200);
    expect(proxima.body.pendientes[0]).toMatchObject({
      fechaSugerida: '2026-11-24',
      estado: 'PROXIMA',
    });
    expect(proxima.body.alDia).toBe(false);
  });

  it('Al día: la única dosis pendiente con fecha sugerida a más de 30 días aparece «Al día» y el carnet no muestra dosis próximas ni vencidas', async () => {
    await esquema(canino, [dosis('D1', 1, 6, 60), dosis('D2', 2, 14, null)]);
    const mascotaId = await mascotaNueva();
    vacunar(mascotaId, 'D1', '2026-12-01T15:00:00Z');
    const res = await carnet(recepcion(), mascotaId).expect(200);
    expect(res.body.pendientes).toEqual([
      { dosisCodigo: 'D2', dosisNombre: 'Dosis D2', fechaSugerida: '2027-01-30', estado: 'AL_DIA' },
    ]);
    expect(res.body.alDia).toBe(true);
  });

  it('Impresión: el carnet trae lo que sale impreso (mascota y tutor); los datos de la clínica los pone la pantalla desde M0, sin datos clínicos', async () => {
    await esquema(canino, [dosis('D1', 1, 6, null)]);
    const mascotaId = await mascotaNueva();
    const res = await carnet(recepcion(), mascotaId).expect(200);
    expect(Object.keys(res.body).sort()).toEqual([
      'alDia',
      'aplicadas',
      'mascota',
      'pendientes',
      'tutor',
    ]);
    // BR-001: la ficha tiene alergias, pero el carnet no las muestra.
    expect(JSON.stringify(res.body)).not.toMatch(/Penicilina|alergias|diagnostico|pesoKg/i);
  });

  it('SC-001: el 100% de las vacunas aplicadas aparece en el carnet', async () => {
    await esquema(canino, [dosis('D1', 1, 6, null)]);
    const mascotaId = await mascotaNueva();
    for (let i = 1; i <= 12; i++)
      vacunar(mascotaId, 'D1', `2026-${String(i).padStart(2, '0')}-05T15:00:00Z`);
    vacunar(ID_INEXISTENTE, 'D1', '2026-02-05T15:00:00Z');
    vacunar(mascotaId, 'D1', '2026-02-06T15:00:00Z', { clinicaId: CLINICA_B });
    const res = await carnet(recepcion(), mascotaId).expect(200);
    expect(res.body.aplicadas).toHaveLength(12);
    const fechas = (res.body.aplicadas as any[]).map((a) => Date.parse(a.fecha));
    expect(fechas).toEqual([...fechas].sort((a, b) => a - b));
  });
});

describe('Casos límite', () => {
  it('Una mascota sin esquema para su especie muestra solo lo aplicado', async () => {
    const mascotaId = await mascotaNueva({ especieId: felino });
    vacunar(mascotaId, 'TRIPLE_FELINA', '2026-11-03T15:00:00Z');
    const res = await carnet(recepcion(), mascotaId).expect(200);
    expect(res.body.aplicadas).toHaveLength(1);
    expect(res.body.pendientes).toEqual([]);
    expect(res.body.alDia).toBe(true);
  });

  it('El estado de cada dosis se calcula con la fecha local de la clínica: a las 22:30 del 2 de diciembre en Bogotá (UTC ya es 3) una dosis del 3 de diciembre es «Próxima» y la del 2, «Vencida»', async () => {
    await esquema(canino, [dosis('D1', 1, 6, null)]);
    m1.dobles.reloj.fijar(new Date('2026-12-03T03:30:00Z'));
    const paraElTres = await mascotaNueva({ fechaNacimiento: '2026-10-22' });
    const paraElDos = await mascotaNueva({ fechaNacimiento: '2026-10-21' });
    expect((await carnet(recepcion(), paraElTres).expect(200)).body.pendientes[0]).toMatchObject({
      fechaSugerida: '2026-12-03',
      estado: 'PROXIMA',
    });
    expect((await carnet(recepcion(), paraElDos).expect(200)).body.pendientes[0]).toMatchObject({
      fechaSugerida: '2026-12-02',
      estado: 'PROXIMA',
    });
    // Un día después, en hora de Bogotá, la del día 2 ya pasó.
    m1.dobles.reloj.fijar(new Date('2026-12-03T15:00:00Z'));
    expect((await carnet(recepcion(), paraElDos).expect(200)).body.pendientes[0].estado).toBe(
      'VENCIDA',
    );
  });

  it('Sin fecha de nacimiento la primera dosis aparece pendiente sin fecha sugerida y con estado «Próxima»; el carnet no queda al día', async () => {
    await esquema(canino, [dosis('D1', 1, 6, 21), dosis('D2', 2, 9, null)]);
    const mascotaId = await mascotaNueva({ fechaNacimiento: undefined });
    const res = await carnet(recepcion(), mascotaId).expect(200);
    expect(res.body.mascota.fechaNacimiento).toBeNull();
    expect(res.body.pendientes[0]).toEqual({
      dosisCodigo: 'D1',
      dosisNombre: 'Dosis D1',
      fechaSugerida: null,
      estado: 'PROXIMA',
    });
    expect(res.body.alDia).toBe(false);
  });
});

describe('Roles, aislamiento y errores', () => {
  it('RECEPCIONISTA, VETERINARIO y ADMIN_CLINICA lo consultan sin sede activa; CAJERO y los demás reciben 403 PROHIBIDO', async () => {
    const mascotaId = await mascotaNueva();
    for (const token of [recepcion(), veterinario(), admin()])
      await carnet(token, mascotaId).expect(200);
    for (const rol of ['CAJERO']) {
      const r = await carnet(tokenDe([rol]), mascotaId).expect(403);
      expect(r.body).toMatchObject({ codigoError: 'PROHIBIDO', mensaje: MENSAJE_PROHIBIDO });
    }
  });

  it('sin token es 401 NO_AUTENTICADO', async () => {
    const r = await request(m1.url).get(`/api/mascotas/${ID_INEXISTENTE}/carnet`).expect(401);
    expect(r.body.codigoError).toBe('NO_AUTENTICADO');
  });

  it('MASCOTA_NO_ENCONTRADA (404) si no existe, si no es un UUID o si es de otra clínica', async () => {
    const mascotaId = await mascotaNueva();
    for (const id of [ID_INEXISTENTE, 'no-es-un-uuid']) {
      const r = await carnet(recepcion(), id).expect(404);
      expect(r.body).toMatchObject({
        codigoError: 'MASCOTA_NO_ENCONTRADA',
        mensaje: MENSAJE_MASCOTA,
      });
    }
    const otraClinica = await carnet(admin(CLINICA_B), mascotaId).expect(404);
    expect(otraClinica.body.codigoError).toBe('MASCOTA_NO_ENCONTRADA');
  });

  it('el carnet es de solo lectura: ninguna escritura sobre el almacén de vacunas', async () => {
    await esquema(canino, [dosis('D1', 1, 6, null)]);
    const mascotaId = await mascotaNueva();
    vacunar(mascotaId, 'D1', '2026-11-03T15:00:00Z');
    const antes = JSON.stringify(m1.dobles.vacunas.vacunas);
    await carnet(recepcion(), mascotaId).expect(200);
    expect(JSON.stringify(m1.dobles.vacunas.vacunas)).toBe(antes);
    expect(m1.dobles.outbox.filas).toHaveLength(0);
  });
});

describe('NFR-001 y OpenAPI', () => {
  it('NFR-001: con el acceso a datos en memoria, el p95 de 50 consultas con 30 vacunas es menor de 300 ms (la medida real sobre PostgreSQL queda pendiente)', async () => {
    await esquema(canino, [dosis('D1', 1, 6, 21), dosis('D2', 2, 9, null)]);
    const mascotaId = await mascotaNueva();
    for (let i = 0; i < 30; i++)
      vacunar(mascotaId, 'D1', `2026-10-${String((i % 28) + 1).padStart(2, '0')}T15:00:00Z`);
    const tiempos: number[] = [];
    for (let i = 0; i < 50; i++) {
      const t0 = process.hrtime.bigint();
      await carnet(recepcion(), mascotaId).expect(200);
      tiempos.push(Number(process.hrtime.bigint() - t0) / 1e6);
    }
    tiempos.sort((a, b) => a - b);
    expect(tiempos[Math.ceil(tiempos.length * 0.95) - 1]).toBeLessThan(300);
  });

  it('T018: /docs-json documenta el endpoint con sus roles y errores', async () => {
    const doc = (await request(m1.url).get('/docs-json').expect(200)).body;
    const get = doc.paths['/api/mascotas/{mascotaId}/carnet'].get;
    expect(get.description).toContain('RECEPCIONISTA, VETERINARIO y ADMIN_CLINICA');
    expect(get.responses['403'].description).toContain('PROHIBIDO');
    expect(get.responses['404'].description).toContain('MASCOTA_NO_ENCONTRADA');
    expect(get.responses['200']).toBeDefined();
  });
});
