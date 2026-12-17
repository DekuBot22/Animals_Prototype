// Feature M2-012
// Feature M2-002
import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import { Prisma } from '@prisma/client';
import { GestionarJaulasYTarifasDeEstanciaService } from '../../../src/application/services/hospitalizacion/gestionar-jaulas-y-tarifas-de-estancia.service';
import { RegistrarIngresoAHospitalizacionService } from '../../../src/application/services/hospitalizacion/registrar-ingreso-a-hospitalizacion.service';
import { abrirTramo } from '../../../src/domain/model/hospitalizacion/tramo';
import type { OcupacionJaulasPort } from '../../../src/domain/ports/out/hospitalizacion/ocupacion-jaulas.port';
import type { TransaccionPort } from '../../../src/domain/ports/out/transaccion.port';
import { PrismaHospitalizacionRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-hospitalizacion.repository';
import { PrismaJaulaRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-jaula.repository';
import { PrismaJaulaTarifaHistorialRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-jaula-tarifa-historial.repository';
import { PrismaOcupacionJaulas } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-ocupacion-jaulas.adapter';
import { PrismaTramoHospitalizacionRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-tramo-hospitalizacion.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  clienteDe,
  TransaccionPrisma,
} from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { entornoDePrueba } from '../../support/app-e2e';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { CAMPOS_JAULA } from '../../support/jaulas';
import { FICHA_PACIENTE, MASCOTA_ID, OTRA_MASCOTA_ID } from '../../support/pacientes';
import { SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

const ahora = new Date('2026-12-12T16:35:00Z');
const salida = new Date('2026-12-12T18:35:00Z');

function barrera<T>() {
  let liberar!: (valor: T) => void;
  const esperarTurno = new Promise<T>((resolver) => {
    liberar = resolver;
  });
  return { esperarTurno, liberar };
}

describeConBaseDeDatos('Ingreso a hospitalización en PostgreSQL', () => {
  let prisma: PrismaService;
  let jaulas: PrismaJaulaRepository;
  let ocupacion: PrismaOcupacionJaulas;
  let transaccion: TransaccionPrisma;
  const hospitalizaciones = new PrismaHospitalizacionRepository();
  const tramos = new PrismaTramoHospitalizacionRepository();
  let a: string;
  let b: string;
  let jaulaId: string;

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
    transaccion = new TransaccionPrisma(prisma);
  });

  beforeEach(async () => {
    a = randomUUID();
    b = randomUUID();
    jaulaId = randomUUID();
    await prisma.jaula.createMany({
      data: [a, b].map((clinicaId) => ({
        ...CAMPOS_JAULA,
        codigo: 'G-03',
        id: jaulaId,
        clinicaId,
        sedeId: SEDE_1,
        creadoPor: USUARIO_1,
        actualizadoPor: USUARIO_1,
      })),
    });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    for (const clinicaId of [a, b]) {
      await prisma.tramoHospitalizacion.deleteMany({ where: { clinicaId } });
      await prisma.hospitalizacion.deleteMany({ where: { clinicaId } });
      await prisma.jaulaTarifaHistorial.deleteMany({ where: { clinicaId } });
      await prisma.jaula.deleteMany({ where: { clinicaId } });
    }
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  function contexto(clinicaId: string, roles = ['VETERINARIO']) {
    return {
      clinicaId: () => clinicaId,
      obtener: () => ({
        clinicaId,
        roles,
        correlacionId: 'prueba',
        sedeActiva: SEDE_1,
        sedes: [SEDE_1, SEDE_2],
        usuarioId: USUARIO_1,
        nombre: 'Ana Pérez',
        zonaHoraria: 'America/Bogota',
      }),
      obtenerOpcional: () => undefined,
    };
  }

  function ingreso(
    clinicaId: string,
    datos: Record<string, unknown> = {},
    ocupacionDelIngreso: OcupacionJaulasPort = ocupacion,
  ) {
    return new RegistrarIngresoAHospitalizacionService(
      contexto(clinicaId),
      {
        obtenerFicha: async (mascotaId) => ({
          ...FICHA_PACIENTE,
          mascota: { ...FICHA_PACIENTE.mascota, mascotaId },
        }),
      },
      jaulas,
      hospitalizaciones,
      tramos,
      ocupacionDelIngreso,
      transaccion,
      () => ahora,
    ).registrar({
      mascotaId: MASCOTA_ID,
      jaulaId,
      motivo: 'Observación',
      infeccioso: false,
      ...datos,
    });
  }

  function administrar(clinicaId: string, tx: TransaccionPort = transaccion) {
    return new GestionarJaulasYTarifasDeEstanciaService(
      contexto(clinicaId, ['ADMIN_CLINICA']),
      jaulas,
      new PrismaJaulaTarifaHistorialRepository(prisma),
      ocupacion,
      tx,
    );
  }

  it('Aislamiento y ocupación: los mismos UUID en dos clínicas, otra sede y tramos cerrados', async () => {
    const primera = await ingreso(a);
    expect(await ocupacion.listarOcupadas(a, SEDE_1, [jaulaId])).toEqual(new Set([jaulaId]));
    expect(await ocupacion.listarOcupadas(a, SEDE_2, [jaulaId])).toEqual(new Set());
    expect(await ocupacion.listarOcupadas(a, SEDE_1, [])).toEqual(new Set());
    expect(await ocupacion.listarOcupadas(b, SEDE_1, [jaulaId])).toEqual(new Set());
    expect(
      await transaccion.ejecutar((tx) => hospitalizaciones.existeActiva(b, MASCOTA_ID, tx)),
    ).toBe(false);
    const jaulaB = (await jaulas.buscar(b, jaulaId))!;
    await expect(
      transaccion.ejecutar((tx) =>
        tramos.insertar(abrirTramo(primera.hospitalizacionId, jaulaB, ahora), tx),
      ),
    ).rejects.toMatchObject({ code: 'P2010', meta: { code: '23503' } });
    await ingreso(b);
    await prisma.tramoHospitalizacion.updateMany({
      where: { clinicaId: a, id: primera.tramoId },
      data: { hasta: salida },
    });
    await prisma.hospitalizacion.updateMany({
      where: { clinicaId: a, id: primera.hospitalizacionId },
      data: { estado: 'CERRADA', altaEn: salida },
    });
    expect(await ocupacion.listarOcupadas(a, SEDE_1, [jaulaId])).toEqual(new Set());
    expect(await ocupacion.listarOcupadas(b, SEDE_1, [jaulaId])).toEqual(new Set([jaulaId]));
    await expect(ingreso(a)).resolves.toMatchObject({ version: 1 });
  });

  it.each([false, true])(
    'Dos ingresos simultáneos en la misma jaula (consulta de ocupación simulada obsoleta: %s)',
    async (simularLecturaObsoleta) => {
      // Con la consulta real verifica el servicio. Con una lectura vacía fuerza el camino del índice.
      const vista = simularLecturaObsoleta
        ? { listarOcupadas: async () => new Set<string>() }
        : ocupacion;
      const resultados = await Promise.allSettled([
        ingreso(a, {}, vista),
        ingreso(a, { mascotaId: OTRA_MASCOTA_ID }, vista),
      ]);
      expect(resultados.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
      expect(resultados.find((r) => r.status === 'rejected')).toMatchObject({
        reason: { codigo: 'JAULA_OCUPADA' },
      });
      expect(
        await prisma.tramoHospitalizacion.count({ where: { clinicaId: a, hasta: null } }),
      ).toBe(1);
      expect(await prisma.hospitalizacion.count({ where: { clinicaId: a } })).toBe(1);
    },
  );

  it('La misma mascota en dos jaulas a la vez solo tiene una estancia activa', async () => {
    const otra = await jaulas.crear(a, SEDE_1, CAMPOS_JAULA, USUARIO_1);
    const leer = hospitalizaciones.existeActiva.bind(hospitalizaciones);
    const ambas = barrera<void>();
    let lecturas = 0;
    jest.spyOn(hospitalizaciones, 'existeActiva').mockImplementation(async (...args) => {
      const existe = await leer(...args);
      lecturas += 1;
      if (lecturas === 2) ambas.liberar();
      await ambas.esperarTurno;
      return existe;
    });
    const resultados = await Promise.allSettled([
      ingreso(a),
      ingreso(a, { jaulaId: otra.datos.jaulaId }),
    ]);
    expect(resultados.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(resultados.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { codigo: 'MASCOTA_YA_HOSPITALIZADA' },
    });
    expect(await prisma.hospitalizacion.count({ where: { clinicaId: a, estado: 'ACTIVA' } })).toBe(
      1,
    );
    expect(await prisma.tramoHospitalizacion.count({ where: { clinicaId: a, hasta: null } })).toBe(
      1,
    );
  });

  it.each([
    { nombre: 'cambiarEstado a FUERA_DE_SERVICIO', estado: 'FUERA_DE_SERVICIO' },
    { nombre: 'cambiarEstado a ARCHIVADA', estado: 'ARCHIVADA' },
    { nombre: 'editar el área y el tamaño máximo', estado: null },
  ] as const)(
    'Ingreso concurrente con $nombre',
    async ({ estado }) => {
      const tramoInsertado = barrera<void>();
      const confirmar = barrera<void>();
      const sesionAdmin = barrera<number>();
      const insertar = tramos.insertar.bind(tramos);
      jest.spyOn(tramos, 'insertar').mockImplementationOnce(async (...args) => {
        const id = await insertar(...args);
        tramoInsertado.liberar();
        await confirmar.esperarTurno;
        return id;
      });
      const txAdmin: TransaccionPort = {
        ejecutar: (trabajo) =>
          transaccion.ejecutar(async (tx) => {
            const [sesion] = await clienteDe(tx).$queryRaw<
              { pid: number }[]
            >`SELECT pg_backend_pid() AS pid`;
            sesionAdmin.liberar(sesion.pid);
            return trabajo(tx);
          }),
      };
      const ingresando = ingreso(a);
      const cancelado = ingresando.then(
        () => {
          throw new Error('El ingreso terminó antes de la carrera');
        },
        (error: unknown) => {
          throw error;
        },
      );
      await Promise.race([tramoInsertado.esperarTurno, cancelado]);
      const servicio = administrar(a, txAdmin);
      const administrando = estado
        ? servicio.cambiarEstado(jaulaId, 1, estado)
        : servicio.editar(jaulaId, 1, {
            ...CAMPOS_JAULA,
            codigo: 'G-03',
            area: 'AISLAMIENTO',
            tamanoMaximo: 'MEDIANO',
          });
      const resultados = Promise.allSettled([ingresando, administrando]);
      try {
        const pid = await Promise.race([
          sesionAdmin.esperarTurno,
          administrando.then(() => {
            throw new Error('La operación administrativa terminó antes de tomar el bloqueo');
          }),
        ]);
        // Con el bloqueo espera en SELECT. Sin él observa la jaula libre y espera recién en UPDATE.
        let esperando = false;
        for (let intento = 0; intento < 100 && !esperando; intento += 1) {
          const [sesion] = await prisma.$queryRaw<{ esperando: boolean }[]>`
          SELECT cardinality(pg_blocking_pids(${pid}::integer)) > 0 AS esperando
        `;
          esperando = sesion.esperando;
          if (!esperando) await esperar(25);
        }
        expect(esperando).toBe(true);
      } finally {
        confirmar.liberar();
        await resultados;
      }
      expect(await resultados).toMatchObject([
        { status: 'fulfilled' },
        { status: 'rejected', reason: { codigo: 'JAULA_OCUPADA' } },
      ]);
      expect((await jaulas.buscar(a, jaulaId))?.datos).toMatchObject({
        estado: 'ACTIVA',
        area: CAMPOS_JAULA.area,
        tamanoMaximo: CAMPOS_JAULA.tamanoMaximo,
        version: 1,
      });
      expect(
        await prisma.tramoHospitalizacion.count({ where: { clinicaId: a, hasta: null } }),
      ).toBe(1);
    },
    20_000,
  );

  it('M2-002 T011: un ingreso posterior al cambio de tarifa guarda 90.000 en su tramo', async () => {
    await administrar(a).editar(jaulaId, 1, { ...CAMPOS_JAULA, tarifaNoche: '90000.00' });
    const { tramoId } = await ingreso(a);
    const tramo = await prisma.tramoHospitalizacion.findFirstOrThrow({
      where: { clinicaId: a, id: tramoId, jaulaId },
    });
    expect(tramo.tarifaNoche.toFixed(2)).toBe('90000.00');
  });

  it('Tarifa y categoría congeladas en PostgreSQL tras editar la jaula', async () => {
    const { tramoId } = await ingreso(a);
    await administrar(a).editar(jaulaId, 1, {
      ...CAMPOS_JAULA,
      tarifaNoche: '91000.00',
      categoriaImpuesto: 'EXENTO',
    });
    const tramo = await prisma.tramoHospitalizacion.findFirstOrThrow({
      where: { clinicaId: a, id: tramoId },
    });
    expect(tramo.tarifaNoche.toFixed(2)).toBe('80000.00');
    expect(tramo).toMatchObject({
      categoriaImpuesto: 'GENERAL',
      jaulaCodigo: 'G-03',
      area: 'GENERAL',
    });
    expect((await jaulas.buscar(a, jaulaId))?.datos).toMatchObject({
      tarifaNoche: '91000.00',
      categoriaImpuesto: 'EXENTO',
    });
  });

  it('CHECK: estado, motivo de alta, área, categoría, tarifa y periodo', async () => {
    const { hospitalizacionId, tramoId } = await ingreso(a);
    for (const [columna, restriccion] of [
      [Prisma.sql`estado = 'OTRO'`, 'hospitalizacion_estado_chk'],
      [Prisma.sql`motivo_alta = 'OTRO'`, 'hospitalizacion_motivo_alta_chk'],
    ] as const) {
      await expect(prisma.$executeRaw`
        UPDATE hospitalizacion SET ${columna} WHERE clinica_id = ${a}::uuid AND id = ${hospitalizacionId}::uuid
      `).rejects.toMatchObject({
        code: 'P2010',
        meta: { code: '23514', message: expect.stringContaining(restriccion) },
      });
    }
    for (const [columna, restriccion] of [
      [Prisma.sql`area = 'OTRA'`, 'tramo_hospitalizacion_area_chk'],
      [Prisma.sql`categoria_impuesto = 'OTRA'`, 'tramo_hospitalizacion_categoria_chk'],
      [Prisma.sql`tarifa_noche = -1`, 'tramo_hospitalizacion_tarifa_chk'],
      [Prisma.sql`hasta = desde`, 'tramo_hospitalizacion_periodo_chk'],
    ] as const) {
      await expect(prisma.$executeRaw`
        UPDATE tramo_hospitalizacion SET ${columna} WHERE clinica_id = ${a}::uuid AND id = ${tramoId}::uuid
      `).rejects.toMatchObject({
        code: 'P2010',
        meta: { code: '23514', message: expect.stringContaining(restriccion) },
      });
    }
  });
});
