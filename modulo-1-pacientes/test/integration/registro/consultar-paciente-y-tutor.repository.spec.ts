// Feature M1-006
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado,
// incluida 20261201000600): el caso de uso «Consultar paciente y tutor» con los accesos a datos
// Prisma reales. Comprueba lo que los dobles en memoria no pueden: `f_sin_tildes` sobre datos
// reales, el aislamiento entre clínicas con los JOIN (T006), que el tutor anterior ya no encuentra
// a una mascota transferida (T028 de M1-003), el escape de `%` y `_`, el índice trigram de la
// mascota (EXPLAIN) y el p95 < 200 ms con 20.000 mascotas (NFR-001, T019). Se omite sin
// TEST_DATABASE_URL.
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ConsultarPacienteYTutorService } from '../../../src/application/services/registro/consultar-paciente-y-tutor.service';
import { MascotaNoEncontradaError } from '../../../src/domain/errors/mascota-no-encontrada.error';
import { TutorNoEncontradoError } from '../../../src/domain/errors/tutor-no-encontrado.error';
import type { UsuarioAutenticado } from '../../../src/domain/model/shared/claims-token';
import { PrismaEspecieRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-especie.repository';
import { PrismaRazaRepository } from '../../../src/infrastructure/adapters/out/persistence/catalogos/prisma-raza.repository';
import { PrismaMascotaRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-mascota.repository';
import { PrismaPacienteBusquedaRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-paciente-busqueda.repository';
import { PrismaTutorRepository } from '../../../src/infrastructure/adapters/out/persistence/registro/prisma-tutor.repository';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const USUARIO = 'a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0';

describeConBaseDeDatos('PostgreSQL: consultar paciente y tutor (M1-006)', () => {
  let admin: PrismaClient;
  let servicio: ConsultarPacienteYTutorService;

  const actorDe = (clinicaId: string): UsuarioAutenticado => ({
    usuarioId: USUARIO,
    clinicaId,
    nombre: 'Ana',
    roles: ['RECEPCIONISTA'],
    sedes: [],
    zonaHoraria: 'America/Bogota',
  });
  let documento = 1_000_000_000;
  let historia = 0;
  const sembrarTutor = async (clinicaId: string, datos: Record<string, unknown> = {}) => {
    const id = randomUUID();
    await admin.tutor.create({
      data: {
        id,
        clinicaId,
        tipoDocumento: 'CC',
        numeroDocumento: String(++documento),
        nombres: 'Ana',
        apellidos: 'Pérez',
        creadoPor: USUARIO,
        actualizadoPor: USUARIO,
        ...datos,
      },
    });
    return id;
  };
  const sembrarMascota = async (
    clinicaId: string,
    tutorId: string,
    especieId: string,
    datos: Record<string, unknown> = {},
  ) => {
    const id = randomUUID();
    await admin.mascota.create({
      data: {
        id,
        clinicaId,
        tutorId,
        especieId,
        numeroHistoria: `HC-${String(++historia).padStart(6, '0')}`,
        nombre: 'Luna',
        sexo: 'HEMBRA',
        esterilizado: false,
        tamano: 'MEDIANO',
        creadoPor: USUARIO,
        actualizadoPor: USUARIO,
        ...datos,
      },
    });
    return id;
  };
  const sembrarEspecie = async (clinicaId: string) => {
    const id = randomUUID();
    await admin.especie.create({ data: { id, clinicaId, codigo: 'CANINO', nombre: 'Canino' } });
    return id;
  };

  beforeAll(async () => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    const app = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    servicio = new ConsultarPacienteYTutorService(
      new PrismaPacienteBusquedaRepository(app),
      new PrismaMascotaRepository(app),
      new PrismaTutorRepository(app),
      new PrismaEspecieRepository(app),
      new PrismaRazaRepository(app),
    );
  });
  afterAll(async () => {
    await admin.$disconnect();
  });
  beforeEach(async () => {
    await admin.$executeRawUnsafe(
      'TRUNCATE mascota_tutor_historial, mascota, tutor, raza, especie CASCADE',
    );
  });

  it('Búsqueda: sin tildes ni mayúsculas por mascota, tutor, documento, microchip e historia; con la ficha y el tutor', async () => {
    const clinicaId = randomUUID();
    const especie = await sembrarEspecie(clinicaId);
    const ana = await sembrarTutor(clinicaId, {
      nombres: 'María José',
      apellidos: 'Muñoz',
      numeroDocumento: '1082345678',
    });
    const m = await sembrarMascota(clinicaId, ana, especie, {
      nombre: 'Ñoño',
      microchip: '985112003456789',
      alergias: 'Penicilina',
    });
    for (const q of ['NONO', 'maria jose', 'munoz', '10823', '985112003456', 'hc-0000']) {
      const r = await servicio.buscar(actorDe(clinicaId), { q });
      expect({ q, ids: r.items.map((i) => i.mascotaId) }).toEqual({ q, ids: [m] });
    }
    const f = await servicio.fichaDelPaciente(actorDe(clinicaId), m);
    expect(f.mascota.alertas).toEqual([{ tipo: 'ALERGIA', texto: 'Penicilina' }]);
    expect((await servicio.tutor(actorDe(clinicaId), ana)).numeroDocumento).toBe('1082345678');
  });

  it('Aislamiento (T006, SC-002): nada de otra clínica aparece en la búsqueda, la ficha ni el tutor', async () => {
    const a = randomUUID();
    const b = randomUUID();
    const tutorB = await sembrarTutor(b, { nombres: 'Beatriz', numeroDocumento: '1082300002' });
    const mascotaB = await sembrarMascota(b, tutorB, await sembrarEspecie(b), { nombre: 'Solo B' });
    expect((await servicio.buscar(actorDe(a), { q: 'solo b' })).total).toBe(0);
    expect((await servicio.buscar(actorDe(a), { q: '1082300002' })).total).toBe(0);
    expect((await servicio.buscar(actorDe(b), { q: 'solo b' })).total).toBe(1);
    await expect(servicio.fichaDelPaciente(actorDe(a), mascotaB)).rejects.toThrow(
      MascotaNoEncontradaError,
    );
    await expect(servicio.tutor(actorDe(a), tutorB)).rejects.toThrow(TutorNoEncontradoError);
  });

  it('T028 (M1-003): tras cambiar el tutor de la mascota, el tutor anterior ya no la encuentra', async () => {
    const clinicaId = randomUUID();
    const especie = await sembrarEspecie(clinicaId);
    const ana = await sembrarTutor(clinicaId, { nombres: 'Ana', apellidos: 'Pérez' });
    const carlos = await sembrarTutor(clinicaId, { nombres: 'Carlos', apellidos: 'Gómez' });
    const luna = await sembrarMascota(clinicaId, ana, especie);
    expect((await servicio.buscar(actorDe(clinicaId), { q: 'perez' })).total).toBe(1);
    await admin.mascota.update({ where: { id: luna }, data: { tutorId: carlos } });
    expect((await servicio.buscar(actorDe(clinicaId), { q: 'perez' })).total).toBe(0);
    expect((await servicio.buscar(actorDe(clinicaId), { q: 'gomez' })).items[0].mascotaId).toBe(
      luna,
    );
  });

  it('un texto con % o _ se busca literalmente; las FALLECIDA aparecen; el máximo es de 100 por página', async () => {
    const clinicaId = randomUUID();
    const especie = await sembrarEspecie(clinicaId);
    const ana = await sembrarTutor(clinicaId);
    await sembrarMascota(clinicaId, ana, especie, { nombre: '100% Luna' });
    await sembrarMascota(clinicaId, ana, especie, {
      nombre: 'Rocky',
      estado: 'FALLECIDA',
      fechaFallecimiento: new Date('2026-01-01T00:00:00Z'),
      fallecimientoRegistradoPor: USUARIO,
      fallecimientoRegistradoEn: new Date('2026-01-02T00:00:00Z'),
    });
    expect((await servicio.buscar(actorDe(clinicaId), { q: '%' + '%' })).total).toBe(0);
    expect((await servicio.buscar(actorDe(clinicaId), { q: '0% L' })).total).toBe(1);
    expect((await servicio.buscar(actorDe(clinicaId), { q: 'rocky' })).items[0].estado).toBe(
      'FALLECIDA',
    );
    expect(
      (await servicio.buscar(actorDe(clinicaId), { q: 'pérez', tamanoPagina: '100' })).tamanoPagina,
    ).toBe(100);
  });

  it('NFR-001/T019: p95 < 200 ms con 20.000 mascotas y el índice trigram de la mascota', async () => {
    const clinicaId = randomUUID();
    const especie = await sembrarEspecie(clinicaId);
    const ana = await sembrarTutor(clinicaId);
    await admin.$executeRawUnsafe(
      `INSERT INTO mascota (id, clinica_id, tutor_id, numero_historia, nombre, especie_id, sexo, esterilizado, tamano, creado_por, actualizado_por)
       SELECT gen_random_uuid(), '${clinicaId}', '${ana}', 'HC-' || lpad((100000 + g)::text, 6, '0'), 'Mascota ' || g, '${especie}', 'HEMBRA', false, 'MEDIANO', '${USUARIO}', '${USUARIO}'
       FROM generate_series(1, 20000) g`,
    );
    await admin.$executeRawUnsafe('ANALYZE mascota');
    const tiempos: number[] = [];
    for (let i = 0; i < 40; i += 1) {
      const t0 = performance.now();
      await servicio.buscar(actorDe(clinicaId), { q: `mascota 1${i}77` });
      tiempos.push(performance.now() - t0);
    }
    tiempos.sort((x, y) => x - y);
    expect(tiempos[Math.floor(tiempos.length * 0.95)]).toBeLessThan(200);
    const plan = await admin.$queryRawUnsafe<Array<{ 'QUERY PLAN': string }>>(
      `EXPLAIN SELECT 1 FROM mascota WHERE lower(f_sin_tildes(nombre || ' ' || numero_historia || ' ' || coalesce(microchip, ''))) LIKE '%mascota 1177%' ESCAPE '!'`,
    );
    expect(plan.map((p) => p['QUERY PLAN']).join('\n')).toContain('idx_mascota_busqueda_trgm');
  }, 120_000);
});
