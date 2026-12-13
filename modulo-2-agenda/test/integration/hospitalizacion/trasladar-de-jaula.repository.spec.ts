// Feature M2-014
import { randomUUID } from 'node:crypto';
import { CancelarCitasDeMascotaInactivaService } from '../../../src/application/services/citas/cancelar-citas-de-mascota-inactiva.service';
import { GestionarJaulasYTarifasDeEstanciaService } from '../../../src/application/services/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.service';
import { RegistrarIngresoAHospitalizacionService } from '../../../src/application/services/hospitalizacion/registrar-ingreso-a-hospitalizacion.service';
import { TrasladarDeJaulaService } from '../../../src/application/services/hospitalizacion/trasladar-de-jaula.service';
import type { OcupacionJaulasPort } from '../../../src/domain/ports/out/hospitalizacion/ocupacion-jaulas.port';
import type { TransaccionPort } from '../../../src/domain/ports/out/transaccion.port';
import { bloqueosAgendaPrisma } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-bloqueos-agenda';
import { PrismaCitaCambioRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita-cambio.repository';
import { PrismaMascotaInactivadaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-mascota-inactivada.repository';
import { PrismaHospitalizacionRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-hospitalizacion.repository';
import { PrismaJaulaRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-jaula.repository';
import { PrismaJaulaTarifaHistorialRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-jaula-tarifa-historial.repository';
import { PrismaOcupacionJaulas } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-ocupacion-jaulas.adapter';
import { PrismaTramoHospitalizacionRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-tramo-hospitalizacion.repository';
import { PrismaTrasladoRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-traslado.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { entornoDePrueba } from '../../support/app-e2e';
import { barrera, esperarBloqueo, pidDe } from '../../support/bloqueos-postgres';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { CAMPOS_JAULA } from '../../support/jaulas';
import { FICHA_PACIENTE, MASCOTA_ID, OTRA_MASCOTA_ID } from '../../support/pacientes';
import { SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

const ingresoEn = new Date('2026-12-12T16:35:00Z');
const trasladoEn = new Date('2026-12-13T16:35:00Z');
const segundoTrasladoEn = new Date('2026-12-14T16:35:00Z');
const pacientes = {
  obtenerFicha: async (mascotaId: string) => ({
    ...FICHA_PACIENTE,
    mascota: { ...FICHA_PACIENTE.mascota, mascotaId },
  }),
};

describeConBaseDeDatos('Trasladar de jaula en PostgreSQL', () => {
  let prisma: PrismaService;
  let jaulas: PrismaJaulaRepository;
  let ocupacion: PrismaOcupacionJaulas;
  let transaccion: TransaccionPrisma;
  let traslados: PrismaTrasladoRepository;
  let clinicaId: string;
  let otraClinica: string;
  let origen: string;
  let destino: string;
  let alterna: string;
  const hospitalizaciones = new PrismaHospitalizacionRepository();
  const tramos = new PrismaTramoHospitalizacionRepository();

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
    ocupacion = new PrismaOcupacionJaulas(prisma);
    traslados = new PrismaTrasladoRepository(prisma);
    transaccion = new TransaccionPrisma(prisma);
  });

  beforeEach(async () => {
    clinicaId = randomUUID();
    otraClinica = randomUUID();
    origen = randomUUID();
    destino = randomUUID();
    alterna = randomUUID();
    await prisma.jaula.createMany({
      data: [clinicaId, otraClinica].flatMap((clinicaId) =>
        [
          { id: origen, codigo: 'G-03' },
          { id: destino, codigo: 'UCI-01', area: 'UCI', tarifaNoche: '150000.00' },
          { id: alterna, codigo: 'G-04' },
        ].map((jaula) => ({
          ...CAMPOS_JAULA,
          ...jaula,
          clinicaId,
          sedeId: SEDE_1,
          creadoPor: USUARIO_1,
          actualizadoPor: USUARIO_1,
        })),
      ),
    });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    for (const clinica of [clinicaId, otraClinica]) {
      const where = { clinicaId: clinica };
      await prisma.mascotaInactivada.deleteMany({ where });
      await prisma.tramoHospitalizacion.deleteMany({ where });
      await prisma.hospitalizacion.deleteMany({ where });
      await prisma.jaula.deleteMany({ where });
    }
  });

  afterAll(async () => prisma?.$disconnect());

  function contexto(clinicaId: string, roles = ['VETERINARIO'], sedeActiva = SEDE_1) {
    return {
      clinicaId: () => clinicaId,
      obtener: () => ({
        clinicaId,
        roles,
        usuarioId: USUARIO_1,
        nombre: 'Dra. Ana',
        sedeActiva,
        sedes: [SEDE_1, SEDE_2],
        zonaHoraria: 'America/Bogota',
        correlacionId: 'prueba',
      }),
      obtenerOpcional: () => undefined,
    };
  }

  function ingreso(
    jaulaId = origen,
    mascotaId = MASCOTA_ID,
    clinica = clinicaId,
    tx: TransaccionPort = transaccion,
  ) {
    return new RegistrarIngresoAHospitalizacionService(
      contexto(clinica),
      pacientes,
      jaulas,
      hospitalizaciones,
      tramos,
      ocupacion,
      tx,
      () => ingresoEn,
    ).registrar({ mascotaId, jaulaId, motivo: 'Observación', infeccioso: false });
  }

  function traslado(
    hospitalizacionId: string,
    {
      jaulaId = destino,
      version = 1,
      ahora = trasladoEn,
      tx = transaccion,
      vista = ocupacion,
      sede = SEDE_1,
    }: {
      jaulaId?: string;
      version?: number;
      ahora?: Date;
      tx?: TransaccionPort;
      vista?: OcupacionJaulasPort;
      sede?: string;
    } = {},
  ) {
    return new TrasladarDeJaulaService(
      contexto(clinicaId, ['VETERINARIO'], sede),
      pacientes,
      jaulas,
      traslados,
      tramos,
      vista,
      tx,
      () => ahora,
    ).trasladar(hospitalizacionId, { jaulaId, version, motivo: 'Seguimiento' });
  }

  function leerTramos(hospitalizacionId: string, clinica = clinicaId) {
    return prisma.tramoHospitalizacion.findMany({
      where: { clinicaId: clinica, hospitalizacionId },
      orderBy: { desde: 'asc' },
    });
  }

  async function cruzar(
    primera: (tx: TransaccionPort) => Promise<unknown>,
    segunda: (tx: TransaccionPort) => Promise<unknown>,
    pausarTrasBloquearEstancia = false,
  ) {
    const pausada = barrera<number>();
    const continuar = barrera();
    const pidSegunda = barrera<number>();
    if (pausarTrasBloquearEstancia) {
      const bloquear = traslados.bloquear.bind(traslados);
      jest.spyOn(traslados, 'bloquear').mockImplementationOnce(async (...args) => {
        const fila = await bloquear(...args);
        pausada.liberar(await pidDe(args[1]));
        await continuar.continuar;
        return fila;
      });
    }
    const primeraEnCurso = primera({
      ejecutar: (trabajo) =>
        transaccion.ejecutar(async (tx) => {
          const resultado = await trabajo(tx);
          if (!pausarTrasBloquearEstancia) {
            pausada.liberar(await pidDe(tx));
            await continuar.continuar;
          }
          return resultado;
        }),
    });
    let segundaEnCurso: Promise<unknown> | undefined;
    try {
      const bloqueador = await Promise.race([
        pausada.continuar,
        primeraEnCurso.then(() => {
          throw new Error('La primera operación terminó antes de la pausa');
        }),
      ]);
      segundaEnCurso = segunda({
        ejecutar: (trabajo) =>
          transaccion.ejecutar(async (tx) => {
            pidSegunda.liberar(await pidDe(tx));
            return trabajo(tx);
          }),
      });
      const finalDeSegunda = Promise.allSettled([segundaEnCurso]);
      const bloqueado = await Promise.race([
        pidSegunda.continuar,
        finalDeSegunda.then(() => {
          throw new Error('La segunda operación terminó antes de abrir la transacción');
        }),
      ]);
      const evidencia = await esperarBloqueo(prisma, bloqueado, bloqueador);
      expect(evidencia).not.toBeNull();
    } finally {
      continuar.liberar();
      await Promise.allSettled(
        segundaEnCurso ? [primeraEnCurso, segundaEnCurso] : [primeraEnCurso],
      );
    }
    return Promise.allSettled([primeraEnCurso, segundaEnCurso!]);
  }

  it('Aislamiento: comparte UUID de estancia, tramo y jaulas entre clínicas y cambia solo la clínica activa', async () => {
    const primera = await ingreso();
    const h = await prisma.hospitalizacion.findUniqueOrThrow({
      where: { clinicaId_id: { clinicaId, id: primera.hospitalizacionId } },
    });
    const t = (await leerTramos(primera.hospitalizacionId))[0];
    await prisma.hospitalizacion.create({
      data: { ...h, alertas: FICHA_PACIENTE.mascota.alertas, clinicaId: otraClinica },
    });
    await prisma.tramoHospitalizacion.create({ data: { ...t, clinicaId: otraClinica } });
    await ingreso(destino, OTRA_MASCOTA_ID, otraClinica);

    await expect(traslado(primera.hospitalizacionId)).resolves.toMatchObject({ version: 2 });
    expect(await leerTramos(primera.hospitalizacionId)).toMatchObject([
      { id: t.id, hasta: trasladoEn },
      { jaulaId: destino, desde: trasladoEn, hasta: null },
    ]);
    expect(await leerTramos(primera.hospitalizacionId, otraClinica)).toMatchObject([
      { id: t.id, hasta: null },
    ]);
    expect(
      await prisma.hospitalizacion.findUnique({
        where: { clinicaId_id: { clinicaId: otraClinica, id: h.id } },
      }),
    ).toMatchObject({ version: 1 });
  });

  it('Estancia de otra sede: devuelve 404 y el bloqueo tampoco encuentra la fila', async () => {
    const { hospitalizacionId } = await ingreso();
    const where = { clinicaId_id: { clinicaId, id: hospitalizacionId } };
    const fila = await prisma.hospitalizacion.findUniqueOrThrow({ where });
    const historia = await leerTramos(hospitalizacionId);
    const obtenerFicha = jest.spyOn(pacientes, 'obtenerFicha');

    await expect(traslado(hospitalizacionId, { sede: SEDE_2 })).rejects.toMatchObject({
      http: 404,
      codigo: 'HOSPITALIZACION_NO_ENCONTRADA',
    });
    expect(obtenerFicha).not.toHaveBeenCalled();
    expect(await prisma.hospitalizacion.findUniqueOrThrow({ where })).toEqual(fila);
    expect(await leerTramos(hospitalizacionId)).toEqual(historia);

    // La lectura previa responde 404 antes de que el servicio llegue al FOR UPDATE.
    await expect(
      transaccion.ejecutar((tx) =>
        traslados.bloquear({ clinicaId, sedeId: SEDE_2, hospitalizacionId }, tx),
      ),
    ).resolves.toBeNull();
  });

  it('Estancia cerrada: devuelve 409 HOSPITALIZACION_CERRADA', async () => {
    const { hospitalizacionId } = await ingreso();
    const where = { clinicaId_id: { clinicaId, id: hospitalizacionId } };
    await transaccion.ejecutar(async (tx) => {
      const estancia = { clinicaId, sedeId: SEDE_1, hospitalizacionId };
      const abierto = (await traslados.leerTramoAbierto(estancia, tx))!;
      await traslados.cerrarTramo(clinicaId, abierto.id, trasladoEn, tx);
    });
    await prisma.hospitalizacion.update({
      where,
      data: { estado: 'CERRADA', altaEn: trasladoEn, motivoAlta: 'MEJORIA' },
    });

    await expect(traslado(hospitalizacionId)).rejects.toMatchObject({
      http: 409,
      codigo: 'HOSPITALIZACION_CERRADA',
    });
    expect(await leerTramos(hospitalizacionId)).toMatchObject([
      { jaulaId: origen, hasta: trasladoEn },
    ]);
  });

  it('SC-001 y NFR-001: cada estancia activa tiene un tramo abierto y sus periodos son contiguos', async () => {
    const { hospitalizacionId } = await ingreso();
    await ingreso(alterna, OTRA_MASCOTA_ID);
    await traslado(hospitalizacionId);
    await traslado(hospitalizacionId, { jaulaId: origen, version: 2, ahora: segundoTrasladoEn });
    const activas = await prisma.hospitalizacion.findMany({
      where: { clinicaId, estado: 'ACTIVA' },
    });
    expect(activas).toHaveLength(2);
    for (const activa of activas) {
      const historia = await leerTramos(activa.id);
      expect(historia.filter(({ hasta }) => hasta === null)).toHaveLength(1);
      expect(historia.at(-1)?.hasta).toBeNull();
      for (let i = 1; i < historia.length; i += 1) {
        expect(historia[i - 1].hasta).toEqual(historia[i].desde);
        expect(historia[i].desde.getTime()).toBeGreaterThan(historia[i - 1].desde.getTime());
        expect(historia[i].motivoTraslado).toBe('Seguimiento');
      }
    }
    expect(await leerTramos(hospitalizacionId)).toHaveLength(3);
  });

  it('Dos traslados simultáneos de la misma estancia: el segundo espera la fila y recibe VERSION_EN_CONFLICTO', async () => {
    const { hospitalizacionId } = await ingreso();
    const resultados = await cruzar(
      (tx) => traslado(hospitalizacionId, { tx }),
      (tx) => traslado(hospitalizacionId, { tx, jaulaId: alterna }),
      true,
    );
    expect(resultados).toMatchObject([
      { status: 'fulfilled', value: { version: 2 } },
      { status: 'rejected', reason: { codigo: 'VERSION_EN_CONFLICTO' } },
    ]);
    expect(await leerTramos(hospitalizacionId)).toMatchObject([
      { jaulaId: origen, hasta: trasladoEn },
      { jaulaId: destino, hasta: null },
    ]);
  }, 20_000);

  it('Traslado e ingreso simultáneos a la misma jaula: el índice traduce 23505 y revierte el cierre', async () => {
    const { hospitalizacionId } = await ingreso();
    // Devuelve una lectura obsoleta para comprobar el índice y el rollback después del cierre.
    const vista = { listarOcupadas: async () => new Set<string>() };
    const resultados = await cruzar(
      (tx) => ingreso(destino, OTRA_MASCOTA_ID, clinicaId, tx),
      (tx) => traslado(hospitalizacionId, { tx, vista }),
    );
    expect(resultados).toMatchObject([
      { status: 'fulfilled' },
      { status: 'rejected', reason: { codigo: 'JAULA_OCUPADA' } },
    ]);
    expect(await leerTramos(hospitalizacionId)).toMatchObject([{ jaulaId: origen, hasta: null }]);
    expect(
      await prisma.hospitalizacion.findFirst({ where: { clinicaId, id: hospitalizacionId } }),
    ).toMatchObject({ version: 1 });
    expect(await ocupacion.listarOcupadas(clinicaId, SEDE_1, [origen, destino])).toEqual(
      new Set([origen, destino]),
    );
  }, 20_000);

  it('Traslado concurrente con cambiarEstado espera y rechaza la jaula fuera de servicio', async () => {
    const { hospitalizacionId } = await ingreso();
    const resultados = await cruzar(
      (tx) =>
        new GestionarJaulasYTarifasDeEstanciaService(
          contexto(clinicaId, ['ADMIN_CLINICA']),
          jaulas,
          new PrismaJaulaTarifaHistorialRepository(prisma),
          ocupacion,
          tx,
        ).cambiarEstado(destino, 1, 'FUERA_DE_SERVICIO'),
      (tx) => traslado(hospitalizacionId, { tx }),
    );
    expect(resultados).toMatchObject([
      { status: 'fulfilled' },
      { status: 'rejected', reason: { codigo: 'JAULA_FUERA_DE_SERVICIO' } },
    ]);
    expect(await leerTramos(hospitalizacionId)).toMatchObject([{ jaulaId: origen, hasta: null }]);
  }, 20_000);

  it('M2-011 marca requiere alta sin interbloqueo y el traslado rechaza la versión obsoleta', async () => {
    const { hospitalizacionId } = await ingreso();
    const inactivacion = new CancelarCitasDeMascotaInactivaService(
      new PrismaMascotaInactivadaRepository(),
      new PrismaCitaCambioRepository(prisma),
      bloqueosAgendaPrisma,
      () => trasladoEn,
    );
    const resultados = await cruzar(
      (tx) =>
        tx.ejecutar((contexto) =>
          inactivacion.cancelar(
            {
              clinicaId,
              mascotaId: MASCOTA_ID,
              motivo: 'FALLECIMIENTO',
              fecha: '2026-12-13',
              registradaEn: trasladoEn,
              eventoId: randomUUID(),
            },
            contexto,
          ),
        ),
      (tx) => traslado(hospitalizacionId, { tx }),
    );
    expect(resultados).toMatchObject([
      { status: 'fulfilled' },
      { status: 'rejected', reason: { codigo: 'VERSION_EN_CONFLICTO' } },
    ]);
    expect(await leerTramos(hospitalizacionId)).toMatchObject([{ jaulaId: origen, hasta: null }]);
    expect(
      await prisma.hospitalizacion.findFirst({ where: { clinicaId, id: hospitalizacionId } }),
    ).toMatchObject({
      requiereAlta: true,
      motivoRequiereAlta: 'FALLECIMIENTO',
      version: 2,
    });
  }, 20_000);
});
