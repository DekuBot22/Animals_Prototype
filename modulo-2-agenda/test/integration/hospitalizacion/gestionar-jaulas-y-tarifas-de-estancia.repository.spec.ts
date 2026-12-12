// Feature M2-002
// Feature M2-012
import { randomUUID } from 'node:crypto';
import { GestionarJaulasYTarifasDeEstanciaService } from '../../../src/application/services/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.service';
import { Jaula } from '../../../src/domain/model/hospitalizacion/jaula';
import { PrismaJaulaRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-jaula.repository';
import { PrismaJaulaTarifaHistorialRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-jaula-tarifa-historial.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { entornoDePrueba } from '../../support/app-e2e';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { CAMPOS_JAULA, INSTANTE_HISTORIAL, SEDE_INACTIVA } from '../../support/jaulas';
import { SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

describeConBaseDeDatos('Persistencia M2-002 en PostgreSQL', () => {
  let prisma: PrismaService;
  let jaulas: PrismaJaulaRepository;
  let historial: PrismaJaulaTarifaHistorialRepository;
  let transaccion: TransaccionPrisma;
  let a: string;
  let b: string;

  beforeAll(async () => {
    const anterior = process.env.VERIFICAR_FILTRO_CLINICA;
    try {
      process.env.VERIFICAR_FILTRO_CLINICA = 'true';
      prisma = new PrismaService(entornoDePrueba({ databaseUrl: TEST_DATABASE_URL }));
    } finally {
      if (anterior === undefined) delete process.env.VERIFICAR_FILTRO_CLINICA;
      else process.env.VERIFICAR_FILTRO_CLINICA = anterior;
    }
    await prisma.$connect();
    jaulas = new PrismaJaulaRepository(prisma);
    historial = new PrismaJaulaTarifaHistorialRepository(prisma);
    transaccion = new TransaccionPrisma(prisma);
  });

  beforeEach(async () => {
    a = randomUUID();
    b = randomUUID();
    await prisma.datosSede.createMany({
      data: [
        [a, SEDE_1],
        [a, SEDE_2],
        [b, SEDE_1],
      ].map(([clinicaId, sedeId]) => ({
        clinicaId,
        sedeId,
        nombre: 'Sede para pruebas',
        activa: true,
        sincronizadoEn: INSTANTE_HISTORIAL,
      })),
    });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    for (const clinicaId of [a, b]) {
      await prisma.jaulaTarifaHistorial.deleteMany({ where: { clinicaId } });
      await prisma.jaula.deleteMany({ where: { clinicaId } });
      await prisma.datosSede.deleteMany({ where: { clinicaId } });
    }
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  function servicioPara(clinicaId: string) {
    return new GestionarJaulasYTarifasDeEstanciaService(
      {
        clinicaId: () => clinicaId,
        obtener: () => ({
          clinicaId,
          usuarioId: USUARIO_1,
          sedeActiva: SEDE_1,
          sedes: [SEDE_1, SEDE_2],
          zonaHoraria: 'America/Bogota',
          roles: ['ADMIN_CLINICA'],
          correlacionId: 'integracion',
        }),
        obtenerOpcional: () => undefined,
      },
      jaulas,
      historial,
      { listarOcupadas: async () => new Set() },
      transaccion,
    );
  }

  it('Aislamiento: clínica distinta no lee, edita ni obtiene historial y la FK impide cruzar clínicas', async () => {
    const servicio = servicioPara(a);
    const { jaulaId } = await servicio.crear(SEDE_1, CAMPOS_JAULA);
    await servicio.editar(jaulaId, 1, { ...CAMPOS_JAULA, tarifaNoche: '90000' });
    expect(await jaulas.sedeActiva(b, SEDE_2)).toBe(false);
    expect(await jaulas.buscar(b, jaulaId)).toBeNull();
    expect(await jaulas.listar(b, { sedeId: SEDE_1 })).toEqual([]);
    expect(await historial.listarHistorial(b, jaulaId)).toEqual([]);
    await expect(servicioPara(b).editar(jaulaId, 2, CAMPOS_JAULA)).rejects.toMatchObject({
      codigo: 'JAULA_NO_ENCONTRADA',
    });
    const ajena = new Jaula({
      ...(await jaulas.buscar(a, jaulaId))!.datos,
      clinicaId: b,
      version: 3,
    });
    expect(await transaccion.ejecutar((tx) => jaulas.guardar(ajena, 2, USUARIO_1, tx))).toBe(false);
    expect((await jaulas.buscar(a, jaulaId))?.datos).toMatchObject({
      version: 2,
      tarifaNoche: '90000.00',
    });
    await expect(
      transaccion.ejecutar((tx) =>
        historial.agregar(
          {
            clinicaId: b,
            jaulaId,
            tarifaAnterior: '80000.00',
            tarifaNueva: '90000.00',
            categoriaAnterior: 'GENERAL',
            categoriaNueva: 'GENERAL',
            cambiadoPor: USUARIO_1,
          },
          tx,
        ),
      ),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('Sede inactiva: rechaza crear una jaula aunque la sede pertenezca a la clínica', async () => {
    await prisma.datosSede.create({
      data: {
        clinicaId: a,
        sedeId: SEDE_INACTIVA,
        nombre: 'Sede inactiva para pruebas',
        activa: false,
        sincronizadoEn: INSTANTE_HISTORIAL,
      },
    });
    await expect(servicioPara(a).crear(SEDE_INACTIVA, CAMPOS_JAULA)).rejects.toMatchObject({
      codigo: 'SEDE_NO_ENCONTRADA',
    });
  });

  it('Índice parcial: traduce P2002 al crear y editar, y permite reutilizar el código archivado', async () => {
    const servicio = servicioPara(a);
    const { jaulaId } = await servicio.crear(SEDE_1, CAMPOS_JAULA);
    await expect(servicio.crear(SEDE_1, CAMPOS_JAULA)).rejects.toMatchObject({
      codigo: 'JAULA_DUPLICADA',
    });
    await expect(servicio.crear(SEDE_2, CAMPOS_JAULA)).resolves.toMatchObject({ version: 1 });
    await expect(servicioPara(b).crear(SEDE_1, CAMPOS_JAULA)).resolves.toMatchObject({
      version: 1,
    });
    const otra = await servicio.crear(SEDE_1, { ...CAMPOS_JAULA, codigo: 'G-02' });
    await expect(servicio.editar(otra.jaulaId, 1, CAMPOS_JAULA)).rejects.toMatchObject({
      codigo: 'JAULA_DUPLICADA',
    });
    await servicio.cambiarEstado(jaulaId, 1, 'FUERA_DE_SERVICIO');
    await expect(servicio.crear(SEDE_1, CAMPOS_JAULA)).rejects.toMatchObject({
      codigo: 'JAULA_DUPLICADA',
    });
    await servicio.cambiarEstado(jaulaId, 2, 'ARCHIVADA');
    const nueva = await servicio.crear(SEDE_1, CAMPOS_JAULA);
    expect(nueva.jaulaId).not.toBe(jaulaId);
  });

  it('Historial en la misma transacción: confirma ambos cambios y revierte ambos si se aborta', async () => {
    const servicio = servicioPara(a);
    const { jaulaId } = await servicio.crear(SEDE_1, CAMPOS_JAULA);
    const agregar = historial.agregar.bind(historial);
    jest.spyOn(historial, 'agregar').mockImplementationOnce(async (cambio, tx) => {
      await agregar(cambio, tx);
      throw new Error('Abortar después de insertar el historial');
    });
    const campos = {
      ...CAMPOS_JAULA,
      tarifaNoche: '90000.01',
      categoriaImpuesto: 'EXENTO' as const,
    };
    await expect(servicio.editar(jaulaId, 1, campos)).rejects.toThrow(
      'Abortar después de insertar el historial',
    );
    expect((await jaulas.buscar(a, jaulaId))?.datos).toMatchObject({
      tarifaNoche: '80000.00',
      categoriaImpuesto: 'GENERAL',
      version: 1,
    });
    expect(await historial.listarHistorial(a, jaulaId)).toEqual([]);
    await servicio.editar(jaulaId, 1, campos);
    expect((await jaulas.buscar(a, jaulaId))?.datos).toMatchObject({
      tarifaNoche: '90000.01',
      categoriaImpuesto: 'EXENTO',
      version: 2,
    });
    expect(await historial.listarHistorial(a, jaulaId)).toMatchObject([
      {
        tarifaAnterior: '80000.00',
        tarifaNueva: '90000.01',
        categoriaNueva: 'EXENTO',
      },
    ]);
    await servicio.cambiarEstado(jaulaId, 2, 'ARCHIVADA');
    expect(await historial.listarHistorial(a, jaulaId)).toHaveLength(1);
  });

  it('Orden del historial: muestra primero el cambio de tarifa más reciente', async () => {
    const servicio = servicioPara(a);
    const { jaulaId } = await servicio.crear(SEDE_1, CAMPOS_JAULA);
    const tarifaAnterior = '90000.00';
    const tarifaReciente = '95000.00';
    await servicio.editar(jaulaId, 1, { ...CAMPOS_JAULA, tarifaNoche: tarifaAnterior });
    await servicio.editar(jaulaId, 2, { ...CAMPOS_JAULA, tarifaNoche: tarifaReciente });

    // Fija los instantes para que la comprobación no dependa del reloj de PostgreSQL.
    await prisma.jaulaTarifaHistorial.updateMany({
      where: { clinicaId: a, jaulaId, tarifaNueva: tarifaAnterior },
      data: { cambiadoEn: INSTANTE_HISTORIAL },
    });
    await prisma.jaulaTarifaHistorial.updateMany({
      where: { clinicaId: a, jaulaId, tarifaNueva: tarifaReciente },
      data: { cambiadoEn: new Date('2026-12-09T03:30:00Z') },
    });
    expect((await servicio.listarHistorial(jaulaId)).items).toMatchObject([
      { tarifaAnterior, tarifaNueva: tarifaReciente, cambiadoEn: '2026-12-08T22:30:00-05:00' },
      {
        tarifaAnterior: CAMPOS_JAULA.tarifaNoche,
        tarifaNueva: tarifaAnterior,
        cambiadoEn: '2026-12-08T21:30:00-05:00',
      },
    ]);
  });

  it('Dos ediciones solicitan la misma versión y solo una se confirma tras bloquear la jaula', async () => {
    const servicio = servicioPara(a);
    const { jaulaId } = await servicio.crear(SEDE_1, CAMPOS_JAULA);
    const bloquear = jaulas.bloquear.bind(jaulas);
    let solicitudes = 0;
    let liberar: () => void = () => {};
    const ambasListas = new Promise<void>((resolve) => {
      liberar = resolve;
    });
    jest.spyOn(jaulas, 'bloquear').mockImplementation(async (...args) => {
      solicitudes += 1;
      if (solicitudes === 2) liberar();
      await ambasListas;
      return bloquear(...args);
    });
    const resultados = await Promise.allSettled([
      servicio.editar(jaulaId, 1, { ...CAMPOS_JAULA, tarifaNoche: '91000' }),
      servicio.editar(jaulaId, 1, { ...CAMPOS_JAULA, tarifaNoche: '92000' }),
    ]);
    expect(resultados).toEqual(
      expect.arrayContaining([
        { status: 'fulfilled', value: { version: 2 } },
        { status: 'rejected', reason: expect.objectContaining({ codigo: 'VERSION_EN_CONFLICTO' }) },
      ]),
    );
    expect(await historial.listarHistorial(a, jaulaId)).toHaveLength(1);
  }, 20_000);

  it('guardar con una versión obsoleta devuelve false y conserva la fila', async () => {
    const inicial = await jaulas.crear(a, SEDE_1, CAMPOS_JAULA, USUARIO_1);
    const { jaulaId, version } = inicial.datos;
    const obsoleta = inicial.editar({ ...CAMPOS_JAULA, tarifaNoche: '92000.00' }, version, false);
    await servicioPara(a).editar(jaulaId, version, { ...CAMPOS_JAULA, tarifaNoche: '91000.00' });

    const filtro = { where: { clinicaId: a, id: jaulaId } };
    const vigente = await prisma.jaula.findFirstOrThrow(filtro);
    await expect(
      transaccion.ejecutar((tx) => jaulas.guardar(obsoleta, version, USUARIO_1, tx)),
    ).resolves.toBe(false);
    await expect(prisma.jaula.findFirstOrThrow(filtro)).resolves.toEqual(vigente);
  });
});
