// Feature M1-006
// Consultar paciente y tutor (S-M1-01), de punta a punta: la app de M1 con el módulo REAL del
// contexto `registro` (guards RS256, validación, filtro de errores, casos de uso) y el acceso a
// datos en memoria. Cada escenario de la spec y cada caso límite lleva su nombre. El contrato campo
// por campo está en `test/contract/s-m1-01.contract.spec.ts`. La búsqueda sobre PostgreSQL real
// (índices, rendimiento) está en `test/integration/registro/consultar-paciente-y-tutor.repository.spec.ts`.
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { crearAppRegistro, type AppRegistro } from '../support/app-registro';
import { unaMascota } from '../support/mascota-ejemplo';
import { claimsBase, CLINICA_A, firmarToken, SEDE_1 } from '../support/tokens';

const CLINICA_B = '55555555-5555-4555-8555-555555555555';
const MENSAJE_MASCOTA = 'La mascota no existe en la clínica.';
const MENSAJE_TUTOR = 'El tutor no existe en la clínica.';

let m1: AppRegistro;
let canino: string;
let caninoB: string;

const tokenDe = (roles: string[], clinicaId: string | null = CLINICA_A) =>
  firmarToken(m1.par, claimsBase({ roles, clinicaId, sedes: [SEDE_1] }));
const como = (token: string, r: request.Test) => r.set('Authorization', `Bearer ${token}`);
const recepcion = (clinicaId = CLINICA_A) => tokenDe(['RECEPCIONISTA'], clinicaId);
const buscar = (q: string, extra = '', token = recepcion()) =>
  como(token, request(m1.url).get(`/api/pacientes?q=${encodeURIComponent(q)}${extra}`));
const ficha = (id: string, token = recepcion()) =>
  como(token, request(m1.url).get(`/api/pacientes/${id}`));
const tutorDe = (id: string, token = recepcion()) =>
  como(token, request(m1.url).get(`/api/tutores/${id}`));

let documento = 1_082_345_000;
async function tutorNuevo(cambios: object = {}, clinicaId = CLINICA_A) {
  const r = await como(recepcion(clinicaId), request(m1.url).post('/api/tutores'))
    .send({
      tipoDocumento: 'CC',
      numeroDocumento: String(++documento),
      nombres: 'Ana',
      apellidos: 'Pérez',
      email: 'ana@example.com',
      telefono: '3001234567',
      ...cambios,
    })
    .expect(201);
  return r.body as { tutorId: string; version: number };
}
let chip = 985_112_000_000_000;
async function mascotaNueva(tutorId: string, cambios: object = {}, clinicaId = CLINICA_A) {
  const r = await como(recepcion(clinicaId), request(m1.url).post('/api/mascotas'))
    .send({
      tutorId,
      nombre: 'Luna',
      especieId: clinicaId === CLINICA_A ? canino : caninoB,
      sexo: 'HEMBRA',
      esterilizado: false,
      tamano: 'MEDIANO',
      microchip: String(++chip),
      ...cambios,
    })
    .expect(201);
  return r.body as { mascotaId: string; numeroHistoria: string; version: number };
}
const nombres = (r: request.Response) =>
  (r.body.items as Array<{ nombre: string }>).map((i) => i.nombre);

beforeAll(async () => {
  m1 = await crearAppRegistro();
  const especie = async (clinicaId: string) =>
    (
      await como(
        tokenDe(['ADMIN_CLINICA'], clinicaId),
        request(m1.url).get('/api/especies'),
      ).expect(200)
    ).body.items.find((e: { codigo: string }) => e.codigo === 'CANINO').especieId as string;
  canino = await especie(CLINICA_A);
  caninoB = await especie(CLINICA_B);
});
afterAll(async () => {
  await m1.app.close();
});
beforeEach(() => {
  m1.tutores.tutores.clear();
  m1.tutores.auditoria.clear();
  m1.mascotas.mascotas.clear();
  m1.mascotas.auditoria.clear();
  m1.mascotas.historial = [];
  m1.mascotas.contadores.clear();
  m1.outbox.filas = [];
});

describe('Historia 1: otros módulos buscan y consultan pacientes', () => {
  it('Búsqueda: dado Luna (tutor Ana Pérez, CC 1082345678), cuando M2 busca «10823», recibe Luna con su tutor', async () => {
    const ana = await tutorNuevo({ numeroDocumento: '1082345678' });
    const luna = await mascotaNueva(ana.tutorId);
    await mascotaNueva(
      (await tutorNuevo({ numeroDocumento: '52987654', nombres: 'Otro' })).tutorId,
      {
        nombre: 'Max',
      },
    );

    const r = await buscar('10823').set('X-Modulo-Cliente', 'AGENDA').expect(200);
    expect(r.body).toEqual({
      items: [
        {
          mascotaId: luna.mascotaId,
          numeroHistoria: luna.numeroHistoria,
          nombre: 'Luna',
          especie: { codigo: 'CANINO', nombre: expect.any(String) },
          raza: null,
          tamano: 'MEDIANO',
          estado: 'ACTIVA',
          tutor: {
            tutorId: ana.tutorId,
            nombre: 'Ana Pérez',
            tipoDocumento: 'CC',
            numeroDocumento: '1082345678',
            telefono: '3001234567',
          },
        },
      ],
      pagina: 1,
      tamanoPagina: 20,
      total: 1,
    });
  });

  it('FR-002: busca por nombre de mascota, nombre del tutor, microchip y número de historia, sin tildes ni mayúsculas', async () => {
    const ana = await tutorNuevo({ nombres: 'María José', apellidos: 'Muñoz' });
    const luna = await mascotaNueva(ana.tutorId, { nombre: 'Ñoño', microchip: '985112003456789' });
    for (const q of [
      'ñoño',
      'NONO',
      'maria jose',
      'MUNOZ',
      '985112003456',
      luna.numeroHistoria.toLowerCase(),
    ]) {
      const r = await buscar(q).expect(200);
      expect({ q, ids: r.body.items.map((i: { mascotaId: string }) => i.mascotaId) }).toEqual({
        q,
        ids: [luna.mascotaId],
      });
    }
    expect((await buscar('inexistente').expect(200)).body).toMatchObject({ items: [], total: 0 });
  });

  it('Ficha con alertas: dado que Luna tiene alergia a penicilina, cuando M2 consulta la ficha, la respuesta incluye la alerta', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana.tutorId, { alergias: 'Penicilina', pesoKg: '12' });
    const r = await ficha(luna.mascotaId).expect(200);
    expect(r.body.mascota).toMatchObject({
      mascotaId: luna.mascotaId,
      nombre: 'Luna',
      estado: 'ACTIVA',
      pesoKg: '12.00',
      alertas: [{ tipo: 'ALERGIA', texto: 'Penicilina' }],
    });
    expect(r.body.tutor).toMatchObject({
      tutorId: ana.tutorId,
      nombre: 'Ana Pérez',
      email: 'ana@example.com',
      aceptaRecordatorios: false,
    });
  });

  it('Mascota de otra clínica: responde «La mascota no existe en la clínica», como si no existiera', async () => {
    const deB = await tutorNuevo({ numeroDocumento: '1082300001' }, CLINICA_B);
    const mascotaB = await mascotaNueva(deB.tutorId, {}, CLINICA_B);
    const real = await ficha(mascotaB.mascotaId, recepcion(CLINICA_B)).expect(200);
    expect(real.body.mascota.mascotaId).toBe(mascotaB.mascotaId);

    const otra = await ficha(mascotaB.mascotaId).expect(404);
    const inexistente = await ficha(randomUUID()).expect(404);
    expect(otra.body).toMatchObject({
      codigoError: 'MASCOTA_NO_ENCONTRADA',
      mensaje: MENSAJE_MASCOTA,
    });
    const sinRuido = (b: Record<string, unknown>) => ({
      ...b,
      fecha: 0,
      correlacionId: 0,
      ruta: 0,
    });
    expect(sinRuido(otra.body)).toEqual(sinRuido(inexistente.body));
  });

  it('Datos de facturación: dado que M3 va a facturar, cuando consulta al tutor, recibe documento, dirección y correo vigentes', async () => {
    const ana = await tutorNuevo({ direccion: 'Calle 1', ciudad: 'Santa Marta' });
    await como(recepcion(), request(m1.url).put(`/api/tutores/${ana.tutorId}`))
      .send({
        tipoDocumento: 'CC',
        numeroDocumento: '1082345999',
        nombres: 'Ana',
        apellidos: 'Pérez',
        email: 'nuevo@example.com',
        direccion: 'Carrera 5 # 6-7',
        ciudad: 'Santa Marta',
        aceptaRecordatorios: true,
        version: ana.version,
      })
      .expect(200);
    const r = await tutorDe(ana.tutorId, tokenDe(['CAJERO'])).expect(200);
    expect(r.body).toEqual({
      tutorId: ana.tutorId,
      tipoDocumento: 'CC',
      numeroDocumento: '1082345999',
      nombre: 'Ana Pérez',
      email: 'nuevo@example.com',
      telefono: null,
      direccion: 'Carrera 5 # 6-7',
      ciudad: 'Santa Marta',
      aceptaRecordatorios: true,
    });
  });
});

describe('Casos límite', () => {
  it('T016: las mascotas FALLECIDA aparecen en la búsqueda y en la ficha con su estado', async () => {
    const ana = await tutorNuevo();
    const rocky = await mascotaNueva(ana.tutorId, { nombre: 'Rocky' });
    await como(
      tokenDe(['VETERINARIO']),
      request(m1.url).post(`/api/mascotas/${rocky.mascotaId}/fallecimiento`),
    )
      .send({ fecha: '2026-01-01', version: rocky.version })
      .expect(200);
    const r = await buscar('rocky').expect(200);
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0].estado).toBe('FALLECIDA');
    expect((await ficha(rocky.mascotaId).expect(200)).body.mascota.estado).toBe('FALLECIDA');
  });

  it('T017: la búsqueda devuelve como máximo 100 resultados por página', async () => {
    const ana = await tutorNuevo();
    for (let i = 0; i < 105; i += 1) {
      const id = randomUUID();
      m1.mascotas.mascotas.set(
        id,
        unaMascota({
          id,
          clinicaId: CLINICA_A,
          tutorId: ana.tutorId,
          especieId: canino,
          nombre: `Masivo ${String(i).padStart(3, '0')}`,
          numeroHistoria: `HC-9${String(i).padStart(5, '0')}`,
          microchip: null,
        }),
      );
    }
    const p1 = await buscar('masivo', '&tamanoPagina=100').expect(200);
    expect(p1.body).toMatchObject({ pagina: 1, tamanoPagina: 100, total: 105 });
    expect(p1.body.items).toHaveLength(100);
    const p2 = await buscar('masivo', '&tamanoPagina=100&pagina=2').expect(200);
    expect(p2.body.items).toHaveLength(5);
    expect(nombres(p2)[0]).toBe('Masivo 100');
    const sinTamano = await buscar('masivo').expect(200);
    expect(sinTamano.body.items).toHaveLength(20);
    const excede = await buscar('masivo', '&tamanoPagina=101').expect(400);
    expect(excede.body.codigoError).toBe('DATOS_INVALIDOS');
  });

  it('T028 (M1-003): tras transferir a Luna de Ana a Carlos, Ana deja de aparecer en la búsqueda por mascota y Carlos aparece', async () => {
    const ana = await tutorNuevo({ nombres: 'Ana', apellidos: 'Pérez' });
    const carlos = await tutorNuevo({ nombres: 'Carlos', apellidos: 'Gómez' });
    const luna = await mascotaNueva(ana.tutorId);
    const antes = await buscar('perez').expect(200);
    expect(antes.body.items.map((i: { tutor: { tutorId: string } }) => i.tutor.tutorId)).toEqual([
      ana.tutorId,
    ]);

    await como(recepcion(), request(m1.url).patch(`/api/mascotas/${luna.mascotaId}/tutor`))
      .send({ tutorId: carlos.tutorId, version: luna.version })
      .expect(200);

    expect((await buscar('perez').expect(200)).body).toMatchObject({ items: [], total: 0 });
    const conCarlos = await buscar('gomez').expect(200);
    expect(conCarlos.body.items).toHaveLength(1);
    expect(conCarlos.body.items[0]).toMatchObject({
      mascotaId: luna.mascotaId,
      numeroHistoria: luna.numeroHistoria,
      tutor: { tutorId: carlos.tutorId, nombre: 'Carlos Gómez' },
    });
    // La ficha también ya muestra al tutor nuevo, y Ana sigue existiendo como tutor.
    expect((await ficha(luna.mascotaId).expect(200)).body.tutor.tutorId).toBe(carlos.tutorId);
    await tutorDe(ana.tutorId).expect(200);
  });

  it('T028 (M1-003): un tutor cuya única mascota falleció solo aparece con ella como FALLECIDA, nunca como dueño de una activa', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana.tutorId);
    await como(recepcion(), request(m1.url).post(`/api/mascotas/${luna.mascotaId}/fallecimiento`))
      .send({ fecha: '2026-01-01', version: luna.version })
      .expect(200);
    const r = await buscar('perez').expect(200);
    expect(r.body.items.map((i: { estado: string }) => i.estado)).toEqual(['FALLECIDA']);
  });

  it('un texto con comodines (% _) se busca literalmente y no trae todo', async () => {
    const ana = await tutorNuevo();
    await mascotaNueva(ana.tutorId, { nombre: 'Luna' });
    expect((await buscar('%%').expect(200)).body.total).toBe(0);
    expect((await buscar('__').expect(200)).body.total).toBe(0);
  });
});

describe('Requisitos: aislamiento, solo lectura y roles', () => {
  it('SC-002: ninguna consulta expone datos de otra clínica (búsqueda por nombre, documento y microchip, ficha y tutor)', async () => {
    const deB = await tutorNuevo({ numeroDocumento: '1082300002', nombres: 'Beatriz' }, CLINICA_B);
    const mascotaB = await mascotaNueva(
      deB.tutorId,
      { nombre: 'Solo B', microchip: '985112000000999' },
      CLINICA_B,
    );
    const deA = await tutorNuevo({ numeroDocumento: '1082300003' });
    await mascotaNueva(deA.tutorId, { nombre: 'Solo A' });

    for (const q of [
      'Solo B',
      '1082300002',
      '985112000000999',
      'beatriz',
      mascotaB.numeroHistoria,
    ]) {
      const r = await buscar(q).expect(200);
      expect(JSON.stringify(r.body.items.map((i: { nombre: string }) => i.nombre))).not.toContain(
        'Solo B',
      );
    }
    expect((await buscar('1082300002', '', recepcion(CLINICA_B)).expect(200)).body.total).toBe(1);
    await ficha(mascotaB.mascotaId).expect(404);
    const t = await tutorDe(deB.tutorId).expect(404);
    expect(t.body).toMatchObject({ codigoError: 'TUTOR_NO_ENCONTRADO', mensaje: MENSAJE_TUTOR });
  });

  it('solo lectura: las tres consultas no escriben ni publican nada', async () => {
    const ana = await tutorNuevo();
    const luna = await mascotaNueva(ana.tutorId);
    const antes = JSON.stringify([
      [...m1.tutores.tutores.values()],
      [...m1.mascotas.mascotas.values()],
      m1.outbox.filas.length,
    ]);
    await buscar('luna').expect(200);
    await ficha(luna.mascotaId).expect(200);
    await tutorDe(ana.tutorId).expect(200);
    expect(
      JSON.stringify([
        [...m1.tutores.tutores.values()],
        [...m1.mascotas.mascotas.values()],
        m1.outbox.filas.length,
      ]),
    ).toBe(antes);
  });

  it('FR-001: sin sede activa funciona (el plan dice «Sede activa: No») y el auxiliar de farmacia no consulta', async () => {
    const ana = await tutorNuevo();
    await tutorDe(
      ana.tutorId,
      firmarToken(m1.par, claimsBase({ roles: ['CAJERO'], sedes: [] })),
    ).expect(200);
    await tutorDe(ana.tutorId, tokenDe(['AUX_FARMACIA'])).expect(403);
  });

  it('SC-001/T018: /docs-json documenta los tres endpoints con roles, cabeceras y errores', async () => {
    const doc = (await request(m1.url).get('/docs-json').expect(200)).body;
    for (const [ruta, codigos] of [
      ['/api/pacientes', ['200', '400', '401', '403']],
      ['/api/pacientes/{mascotaId}', ['200', '401', '403', '404']],
      ['/api/tutores/{tutorId}', ['200', '401', '403', '404']],
    ] as const) {
      const op = doc.paths[ruta].get;
      expect(Object.keys(op.responses)).toEqual(expect.arrayContaining([...codigos]));
      expect(op.description).toContain('RECEPCIONISTA, VETERINARIO, CAJERO, ADMIN_CLINICA');
      const cabeceras = (op.parameters as Array<{ name: string }>).map((p) => p.name);
      expect(cabeceras).toEqual(expect.arrayContaining(['X-Modulo-Cliente', 'X-Correlacion-Id']));
    }
  });
});
