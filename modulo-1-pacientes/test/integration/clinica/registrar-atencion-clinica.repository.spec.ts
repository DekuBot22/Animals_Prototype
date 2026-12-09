// Feature M1-009
/* eslint-disable @typescript-eslint/no-explicit-any -- el JSON del contrato y las filas de prueba son dinámicos */
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado): el
// acceso a datos de la atención clínica contra la migración 20261201000900. Comprueba lo que los
// dobles en memoria no pueden: el índice único parcial de la cita (también en una carrera), el
// control de versión y el `estado = 'BORRADOR'` en la escritura, el borrado en cascada de un
// borrador, los CHECK de la migración y el aislamiento entre clínicas. Se omite sin
// TEST_DATABASE_URL (en esta sesión no hubo PostgreSQL: NO se ejecutó).
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { CitaYaTieneAtencionError } from '../../../src/domain/errors/cita-ya-tiene-atencion.error';
import { Atencion } from '../../../src/domain/model/clinica/atencion';
import { PrismaAtencionRepository } from '../../../src/infrastructure/adapters/out/persistence/clinica/prisma-atencion.repository';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const VET = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';
const SEDE = '5d2c1b0a-9f8e-4d7c-8b5a-4f3e2d1c0b9a';
const INICIO = new Date('2026-12-02T03:55:00Z');

describeConBaseDeDatos('PostgreSQL: atención clínica (M1-009)', () => {
  let admin: PrismaClient;
  let repo: PrismaAtencionRepository;

  /** Una clínica con su tutor y su mascota. */
  const clinicaNueva = async () => {
    const clinicaId = randomUUID();
    const tutorId = randomUUID();
    const especieId = randomUUID();
    const mascotaId = randomUUID();
    await admin.tutor.create({
      data: {
        id: tutorId,
        clinicaId,
        tipoDocumento: 'CC',
        numeroDocumento: String(1_000_000_000 + Math.floor(Math.random() * 1e8)),
        nombres: 'Ana',
        apellidos: 'Pérez',
        creadoPor: VET,
        actualizadoPor: VET,
      },
    });
    await admin.especie.create({
      data: { id: especieId, clinicaId, codigo: 'CANINO', nombre: 'Canino' },
    });
    await admin.mascota.create({
      data: {
        id: mascotaId,
        clinicaId,
        tutorId,
        numeroHistoria: 'HC-000001',
        nombre: 'Luna',
        especieId,
        sexo: 'HEMBRA',
        esterilizado: false,
        tamano: 'MEDIANO',
        creadoPor: VET,
        actualizadoPor: VET,
      },
    });
    return { clinicaId, tutorId, mascotaId };
  };
  const atencionDe = (c: { clinicaId: string; tutorId: string; mascotaId: string }, extra = {}) =>
    Atencion.iniciar(
      {
        id: randomUUID(),
        clinicaId: c.clinicaId,
        sedeId: SEDE,
        mascotaId: c.mascotaId,
        tutorId: c.tutorId,
        tipo: 'CONSULTA',
        veterinarioId: VET,
        veterinarioNombre: 'Dra. Laura Gómez',
        ...extra,
      },
      INICIO,
    );

  beforeAll(() => {
    admin = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    repo = new PrismaAtencionRepository(
      new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } }),
    );
  });
  afterAll(async () => {
    await admin.$disconnect();
  });

  it('guarda y lee una atención con su examen físico y sus fechas', async () => {
    const c = await clinicaNueva();
    const a = atencionDe(c, { motivo: 'Vómito' }).conBorrador({
      motivo: 'Vómito',
      examenFisico: { pesoKg: '12.4', temperaturaC: '38.5', frecuenciaCardiaca: 110 },
    });
    await repo.crear(atencionDe(c, { id: a.id }), VET);
    expect(await repo.guardar(a, VET)).toBe(true);
    const leida = (await repo.buscar(c.clinicaId, a.id))!;
    expect(leida).toMatchObject({ estado: 'BORRADOR', version: 2, motivo: 'Vómito' });
    expect(leida.examenFisico!.datos()).toMatchObject({
      pesoKg: '12.40',
      temperaturaC: '38.5',
      frecuenciaCardiaca: 110,
    });
    expect(leida.iniciadaEn).toEqual(INICIO);
  });

  it('una cita solo tiene una atención, también si llegan dos a la vez (índice único parcial)', async () => {
    const c = await clinicaNueva();
    const cita = randomUUID();
    const resultados = await Promise.allSettled([
      repo.crear(atencionDe(c, { citaId: cita }), VET),
      repo.crear(atencionDe(c, { citaId: cita }), VET),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const falla = resultados.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(falla.reason).toBeInstanceOf(CitaYaTieneAtencionError);
    // Sin cita, no hay límite.
    await repo.crear(atencionDe(c), VET);
    await repo.crear(atencionDe(c), VET);
  });

  it('guardar con una versión vieja o sobre una finalizada devuelve false y no cambia nada', async () => {
    const c = await clinicaNueva();
    const a = atencionDe(c);
    await repo.crear(a, VET);
    expect(await repo.guardar(a.conBorrador({ motivo: 'A' }), VET)).toBe(true);
    expect(await repo.guardar(a.conBorrador({ motivo: 'B' }), VET)).toBe(false);
    const actual = (await repo.buscar(c.clinicaId, a.id))!;
    expect(actual.motivo).toBe('A');
    expect(await repo.guardar(actual.finalizar(new Date('2026-12-02T04:40:00Z')), VET)).toBe(true);
    const finalizada = (await repo.buscar(c.clinicaId, a.id))!;
    expect(finalizada.estado).toBe('FINALIZADA');
    const editada = new Atencion({ ...(finalizada as any), motivo: 'C' });
    expect(await repo.guardar(editada, VET)).toBe(false);
    expect((await repo.buscar(c.clinicaId, a.id))!.motivo).toBe('A');
  });

  it('descartar borra un borrador con sus líneas y no toca una finalizada', async () => {
    const c = await clinicaNueva();
    const a = atencionDe(c);
    await repo.crear(a, VET);
    const servicioId = randomUUID();
    await admin.servicio.create({
      data: {
        id: servicioId,
        clinicaId: c.clinicaId,
        codigo: 'URG-001',
        nombre: 'Urgencia',
        categoria: 'URGENCIA',
        duracionMin: 30,
        agendable: true,
        requiereConsentimiento: false,
        precioBase: '95000.00',
        categoriaImpuesto: 'GENERAL',
        creadoPor: VET,
        actualizadoPor: VET,
      },
    });
    await admin.atencionServicio.create({
      data: {
        id: randomUUID(),
        clinicaId: c.clinicaId,
        atencionId: a.id,
        servicioId,
        codigo: 'URG-001',
        nombre: 'Urgencia',
        categoriaServicio: 'URGENCIA',
        cantidad: 1,
        categoriaImpuesto: 'GENERAL',
        requiereConsentimiento: false,
      },
    });
    expect(await repo.eliminarBorrador(c.clinicaId, a.id)).toBe(true);
    expect(await repo.buscar(c.clinicaId, a.id)).toBeNull();
    expect(await admin.atencionServicio.count({ where: { atencionId: a.id } })).toBe(0);
    expect(await repo.eliminarBorrador(c.clinicaId, a.id)).toBe(false);

    const b = atencionDe(c);
    await repo.crear(b, VET);
    await repo.guardar(b.finalizar(new Date('2026-12-02T04:40:00Z')), VET);
    expect(await repo.eliminarBorrador(c.clinicaId, b.id)).toBe(false);
    expect(await repo.buscar(c.clinicaId, b.id)).not.toBeNull();
  });

  it('una clínica no ve ni lista ni borra las atenciones de otra', async () => {
    const c = await clinicaNueva();
    const otra = randomUUID();
    const a = atencionDe(c);
    await repo.crear(a, VET);
    expect(await repo.buscar(otra, a.id)).toBeNull();
    expect(await repo.listarBorradoresDe(otra, VET)).toEqual([]);
    expect((await repo.listarBorradoresDe(c.clinicaId, VET)).map((x) => x.id)).toContain(a.id);
    expect(await repo.eliminarBorrador(otra, a.id)).toBe(false);
    expect(await repo.buscar(c.clinicaId, a.id)).not.toBeNull();
  });

  it('los CHECK de la migración rechazan una evolución sin hospitalización y una finalizada sin hora', async () => {
    const c = await clinicaNueva();
    const base = {
      clinicaId: c.clinicaId,
      sedeId: SEDE,
      mascotaId: c.mascotaId,
      tutorId: c.tutorId,
      veterinarioId: VET,
      veterinarioNombre: 'Dra. Laura Gómez',
      iniciadaEn: INICIO,
      creadoPor: VET,
      actualizadoPor: VET,
    };
    await expect(
      admin.atencion.create({ data: { id: randomUUID(), tipo: 'EVOLUCION', ...base } }),
    ).rejects.toThrow();
    await expect(
      admin.atencion.create({
        data: { id: randomUUID(), tipo: 'CONSULTA', estado: 'FINALIZADA', ...base },
      }),
    ).rejects.toThrow();
    await expect(
      admin.atencion.create({ data: { id: randomUUID(), tipo: 'CIRUGIA', ...base } }),
    ).rejects.toThrow();
  });
});
