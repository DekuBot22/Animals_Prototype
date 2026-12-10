// Feature M2-001
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { PrismaHorariosRepository } from '../../../src/infrastructure/adapters/out/persistence/horarios/prisma-horarios.repository';
import { DATOS_M0, FRANJA, INSTANTE, VET_M0 } from '../../support/horarios';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { SEDE_2, USUARIO_1 } from '../../support/tokens';

describeConBaseDeDatos('Persistencia M2-001 en PostgreSQL', () => {
  let prisma: PrismaService;
  let horarios: PrismaHorariosRepository;
  let a: string;
  let b: string;
  const veterinario = { ...VET_M0, veterinarioId: randomUUID() };
  const bloqueo = {
    veterinarioId: veterinario.veterinarioId,
    inicio: new Date('2026-12-20T00:00:00-05:00'),
    fin: new Date('2026-12-27T00:00:00-05:00'),
    motivo: 'VACACIONES' as const,
  };

  beforeAll(async () => {
    const anterior = process.env.VERIFICAR_FILTRO_CLINICA;
    try {
      process.env.VERIFICAR_FILTRO_CLINICA = 'true';
      prisma = new PrismaService({
        databaseUrl: TEST_DATABASE_URL,
        clientes: [],
        puerto: 3002,
        corsOrigenes: [],
        rabbitmqUrl: '',
      });
    } finally {
      if (anterior === undefined) delete process.env.VERIFICAR_FILTRO_CLINICA;
      else process.env.VERIFICAR_FILTRO_CLINICA = anterior;
    }
    await prisma.$connect();
    horarios = new PrismaHorariosRepository(prisma);
  });

  beforeEach(() => {
    a = randomUUID();
    b = randomUUID();
  });

  afterEach(async () => {
    for (const clinicaId of [a, b]) {
      await prisma.bloqueoAgenda.deleteMany({ where: { clinicaId } });
      await prisma.horarioFranja.deleteMany({ where: { clinicaId } });
      await prisma.veterinarioAgenda.deleteMany({ where: { clinicaId } });
      await prisma.datosSede.deleteMany({ where: { clinicaId } });
      await prisma.datosClinica.deleteMany({ where: { clinicaId } });
    }
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('Aislamiento: lee y modifica solo la clínica indicada, aun con identificadores compartidos', async () => {
    const nocturna = { ...FRANJA, horaInicio: '20:00', horaFin: '24:00' };
    await horarios.reemplazarFranjas(a, veterinario, [nocturna], 0, INSTANTE);
    const id = await horarios.agregarBloqueo(a, USUARIO_1, bloqueo);
    await horarios.sincronizarClinicaSedes(a, DATOS_M0, INSTANTE);

    expect(await horarios.listarAgendas(b)).toEqual([]);
    expect(await horarios.obtenerAgenda(b, veterinario.veterinarioId)).toBeNull();
    expect(await horarios.listarBloqueos(b, {})).toEqual([]);
    expect(await horarios.leerClinicaSedes(b)).toBeNull();
    expect(await horarios.eliminarBloqueo(b, id)).toBe(false);
    await expect(horarios.reemplazarFranjas(b, veterinario, [], 1, INSTANTE)).rejects.toMatchObject(
      { codigo: 'VERSION_EN_CONFLICTO' },
    );
    expect(await horarios.obtenerAgenda(b, veterinario.veterinarioId)).toBeNull();

    const sedeB = { ...DATOS_M0.sedes[0], nombre: 'Un nombre de B' };
    await horarios.sincronizarClinicaSedes(
      b,
      { clinica: { ...DATOS_M0.clinica, nombreComercial: 'Clínica B' }, sedes: [sedeB] },
      INSTANTE,
    );
    await horarios.reemplazarFranjas(b, veterinario, [FRANJA], 0, INSTANTE);
    await horarios.sincronizarVeterinarios(b, [], INSTANTE);
    expect(await horarios.listarAgendas(b, FRANJA.sedeId)).toEqual([]);
    expect(await horarios.listarAgendas(a, FRANJA.sedeId)).toMatchObject([
      { franjas: [nocturna], activoEnM0: true },
    ]);
    expect(await horarios.listarBloqueos(a, {})).toMatchObject([
      { bloqueoId: id, motivo: 'VACACIONES' },
    ]);
    expect(await horarios.leerClinicaSedes(a)).toEqual(DATOS_M0);
    expect(await horarios.eliminarBloqueo(a, id)).toBe(true);
  });

  it('Dos escrituras simultáneas compiten por la misma versión y solo una modifica las franjas', async () => {
    await horarios.reemplazarFranjas(a, veterinario, [FRANJA], 0, INSTANTE);
    const alternativa = { ...FRANJA, sedeId: SEDE_2 };
    const resultados = await Promise.allSettled([
      horarios.reemplazarFranjas(a, veterinario, [FRANJA], 1, INSTANTE),
      horarios.reemplazarFranjas(a, veterinario, [alternativa], 1, INSTANTE),
    ]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toEqual([
      { status: 'fulfilled', value: 2 },
    ]);
    expect(resultados.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { codigo: 'VERSION_EN_CONFLICTO' },
    });
    const ganadora = resultados[0].status === 'fulfilled' ? FRANJA : alternativa;
    expect(await horarios.obtenerAgenda(a, veterinario.veterinarioId)).toMatchObject({
      version: 2,
      franjas: [ganadora],
    });
  });

  it('La restricción SQL rechaza un cruce entre sedes y revierte la escritura completa', async () => {
    await horarios.reemplazarFranjas(a, veterinario, [FRANJA], 0, INSTANTE);
    const otra = { ...FRANJA, sedeId: SEDE_2 };
    await expect(
      horarios.reemplazarFranjas(a, veterinario, [FRANJA, otra], 1, INSTANTE),
    ).rejects.toMatchObject({ codigo: 'FRANJA_SUPERPUESTA' });
    expect(await horarios.obtenerAgenda(a, veterinario.veterinarioId)).toMatchObject({
      version: 1,
      franjas: [FRANJA],
    });
  });

  it('Quitar franjas respeta clínica y versión y conserva la copia inactiva', async () => {
    const id = veterinario.veterinarioId;
    await horarios.reemplazarFranjas(a, veterinario, [FRANJA], 0, INSTANTE);
    await horarios.reemplazarFranjas(b, veterinario, [FRANJA], 0, INSTANTE);
    await horarios.sincronizarVeterinarios(a, [], INSTANTE);
    const anterior = await horarios.obtenerAgenda(a, id);
    expect(anterior).toMatchObject({ activoEnM0: false, version: 1, franjas: [FRANJA] });
    await expect(horarios.quitarFranjas(a, id, 0)).rejects.toMatchObject({
      codigo: 'VERSION_EN_CONFLICTO',
    });
    expect(await horarios.obtenerAgenda(a, id)).toEqual(anterior);
    await expect(horarios.quitarFranjas(a, id, 1)).resolves.toBe(2);
    expect(await horarios.obtenerAgenda(a, id)).toEqual({
      ...anterior,
      activoEnM0: false,
      version: 2,
      franjas: [],
    });
    expect(await horarios.obtenerAgenda(b, id)).toMatchObject({
      activoEnM0: true,
      version: 1,
      franjas: [FRANJA],
    });
  });

  it('Una sincronización con datos más viejos conserva la copia más reciente de veterinarios', async () => {
    const anterior = new Date('2026-12-08T14:00:00Z');
    const retirado = { ...veterinario, veterinarioId: randomUUID() };
    const incorporado = { ...veterinario, veterinarioId: randomUUID() };
    await horarios.sincronizarVeterinarios(a, [veterinario, retirado], anterior);
    await horarios.sincronizarVeterinarios(
      a,
      [{ ...veterinario, nombre: 'Ana Gómez', sedes: [SEDE_2] }, incorporado],
      INSTANTE,
    );
    const reciente = await horarios.listarAgendas(a);
    expect(reciente).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          veterinarioId: veterinario.veterinarioId,
          nombre: 'Ana Gómez',
          sedes: [SEDE_2],
          activoEnM0: true,
          sincronizadoEn: INSTANTE,
        }),
        expect.objectContaining({ veterinarioId: retirado.veterinarioId, activoEnM0: false }),
        expect.objectContaining({ veterinarioId: incorporado.veterinarioId, activoEnM0: true }),
      ]),
    );
    await horarios.sincronizarVeterinarios(a, [veterinario, retirado], anterior);
    expect(await horarios.listarAgendas(a)).toEqual(reciente);
  });
});
