// Feature M2-008
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { RegistrarLlegadaDelPacienteService } from '../../../src/application/services/citas/registrar-llegada-del-paciente.service';
import { citaProgramada } from '../../../src/domain/model/citas/cita';
import { PrismaCitaCambioRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita-cambio.repository';
import { PrismaCitaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { fechaCita } from '../../support/citas';
import { VET_M0 } from '../../support/horarios';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { FICHA_PACIENTE, SERVICIO_AGENDA, SERVICIO_ID } from '../../support/pacientes';
import { SEDE_1, USUARIO_1 } from '../../support/tokens';

const ahora = fechaCita('20:00');
const inicio = fechaCita('10:00');
const zonaHoraria = 'America/Bogota';
const solicitud = { version: 1 };
const servicio = { ...SERVICIO_AGENDA, servicioId: SERVICIO_ID, duracionMin: 15 };

describeConBaseDeDatos('Persistencia de M2-008 en PostgreSQL', () => {
  let prisma: PrismaService;
  let citas: PrismaCitaRepository;
  let historial: PrismaCitaCambioRepository;
  let transaccion: TransaccionPrisma;
  let a: string;
  let b: string;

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
    citas = new PrismaCitaRepository(prisma);
    historial = new PrismaCitaCambioRepository(prisma);
    transaccion = new TransaccionPrisma(prisma);
  });

  beforeEach(() => {
    a = randomUUID();
    b = randomUUID();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    for (const clinicaId of [a, b]) {
      await prisma.citaCambio.deleteMany({ where: { clinicaId } });
      await prisma.cita.deleteMany({ where: { clinicaId } });
    }
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  function casoPara(clinicaId = a) {
    const datos = {
      clinicaId,
      usuarioId: USUARIO_1,
      nombre: 'Ana Pérez',
      roles: ['RECEPCIONISTA'],
      sedes: [SEDE_1],
      sedeActiva: SEDE_1,
      zonaHoraria,
      correlacionId: randomUUID(),
    };
    return new RegistrarLlegadaDelPacienteService(
      { clinicaId: () => clinicaId, obtener: () => datos, obtenerOpcional: () => datos },
      historial,
      transaccion,
      () => ahora,
    );
  }

  function reservar(clinicaId = a, desde = inicio) {
    return transaccion.ejecutar((tx) =>
      citas.insertar(
        citaProgramada(
          {
            clinicaId,
            sedeId: SEDE_1,
            usuarioId: USUARIO_1,
            zonaHoraria,
            agendadaEn: fechaCita('00:00'),
            ficha: FICHA_PACIENTE,
          },
          desde,
          VET_M0,
          servicio,
        ),
        tx,
      ),
    );
  }

  function fila(clinicaId: string, id: string) {
    return prisma.cita.findUniqueOrThrow({ where: { clinicaId_id: { clinicaId, id } } });
  }

  function cambios(clinicaId: string, citaId: string) {
    return prisma.citaCambio.findMany({ where: { clinicaId, citaId } });
  }

  function unicoExito(
    resultados: PromiseSettledResult<{ estado: 'EN_SALA' | 'NO_ASISTIO'; version: number }>[],
  ) {
    const ganadores = resultados.filter((r) => r.status === 'fulfilled');
    expect(ganadores).toHaveLength(1);
    expect(resultados.filter((r) => r.status === 'rejected')).toEqual([
      { status: 'rejected', reason: expect.objectContaining({ codigo: 'VERSION_EN_CONFLICTO' }) },
    ]);
    return ganadores[0].value;
  }

  it('Aísla la llegada y la inasistencia cuando dos clínicas comparten el UUID de la cita', async () => {
    const id = await reservar();
    const ajena = await reservar(b);
    await prisma.cita.updateMany({ where: { clinicaId: b, id: ajena }, data: { id } });

    const sinCita = casoPara(randomUUID());
    await expect(sinCita.llegada(id, solicitud)).rejects.toMatchObject({
      codigo: 'CITA_NO_ENCONTRADA',
    });
    await expect(sinCita.inasistencia(id, solicitud)).rejects.toMatchObject({
      codigo: 'CITA_NO_ENCONTRADA',
    });
    await casoPara().llegada(id, solicitud);
    expect(await fila(a, id)).toMatchObject({
      estado: 'EN_SALA',
      llegadaEn: ahora,
      version: 2,
      actualizadoPor: USUARIO_1,
      actualizadoEn: ahora,
    });
    expect(await fila(b, id)).toMatchObject({ estado: 'PROGRAMADA', llegadaEn: null, version: 1 });
    await casoPara(b).inasistencia(id, solicitud);
    expect(await fila(b, id)).toMatchObject({
      estado: 'NO_ASISTIO',
      llegadaEn: null,
      version: 2,
      actualizadoPor: USUARIO_1,
      actualizadoEn: ahora,
    });
    expect(await fila(a, id)).toMatchObject({ estado: 'EN_SALA', llegadaEn: ahora, version: 2 });
    expect(await cambios(a, id)).toEqual([]);
    expect(await cambios(b, id)).toMatchObject([
      {
        tipo: 'INASISTENCIA',
        inicioAnterior: inicio,
        veterinarioAnteriorId: VET_M0.veterinarioId,
        inicioNuevo: null,
        veterinarioNuevoId: null,
        motivo: null,
        observacion: null,
        registradoPor: USUARIO_1,
        registradoPorNombre: 'Ana Pérez',
        registradoEn: ahora,
      },
    ]);
  });

  it('Dos llegadas simultáneas con la misma versión producen un éxito y un conflicto', async () => {
    const id = await reservar();
    const caso = casoPara();
    const resultados = await Promise.allSettled([
      caso.llegada(id, solicitud),
      caso.llegada(id, solicitud),
    ]);
    expect(unicoExito(resultados)).toMatchObject({ estado: 'EN_SALA', version: 2 });
    expect(await fila(a, id)).toMatchObject({ estado: 'EN_SALA', llegadaEn: ahora, version: 2 });
    expect(await cambios(a, id)).toHaveLength(0);
  });

  it('Llegada e inasistencia simultáneas: solo gana una y el historial coincide con el estado', async () => {
    const id = await reservar();
    const caso = casoPara();
    const resultados = await Promise.allSettled([
      caso.llegada(id, solicitud),
      caso.inasistencia(id, solicitud),
    ]);
    const { estado } = unicoExito(resultados);
    expect(await fila(a, id)).toMatchObject({
      estado,
      version: 2,
      llegadaEn: estado === 'EN_SALA' ? ahora : null,
    });
    expect((await cambios(a, id)).map(({ tipo }) => tipo)).toEqual(
      estado === 'NO_ASISTIO' ? ['INASISTENCIA'] : [],
    );
  });

  it('Si falla la escritura del historial, se revierte la inasistencia y se puede reintentar', async () => {
    const id = await reservar();
    const caso = casoPara();
    const original = await fila(a, id);
    jest.spyOn(historial, 'registrar').mockRejectedValueOnce(new Error('Falló el historial'));
    await expect(caso.inasistencia(id, solicitud)).rejects.toThrow('Falló el historial');
    expect(await fila(a, id)).toEqual(original);
    expect(await cambios(a, id)).toEqual([]);
    await expect(caso.inasistencia(id, solicitud)).resolves.toEqual({
      estado: 'NO_ASISTIO',
      version: 2,
    });
    expect(await cambios(a, id)).toHaveLength(1);
  });

  it.each(['llegada', 'inasistencia'] as const)(
    'NFR-001: p95 de %s menor a 200 ms en 30 citas distintas',
    async (accion) => {
      const caso = casoPara();
      const ids: string[] = [];
      const base = fechaCita('08:00').getTime();
      for (let indice = 0; indice < 30; indice += 1) {
        ids.push(await reservar(a, new Date(base + indice * 15 * 60_000)));
      }
      const mediciones: number[] = [];
      for (const id of ids) {
        const entrada = performance.now();
        await caso[accion](id, solicitud);
        mediciones.push(performance.now() - entrada);
      }
      mediciones.sort((primera, segunda) => primera - segunda);
      const p95 = mediciones[Math.ceil(mediciones.length * 0.95) - 1];
      expect(p95).toBeLessThan(200);
    },
    20_000,
  );
});
