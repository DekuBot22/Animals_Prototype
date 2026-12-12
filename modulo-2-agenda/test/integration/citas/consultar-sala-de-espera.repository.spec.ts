// Feature M2-009
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { ConsultarSalaDeEsperaService } from '../../../src/application/services/citas/consultar-sala-de-espera.service';
import { ReprogramarOCancelarCitaService } from '../../../src/application/services/citas/reprogramar-o-cancelar-cita.service';
import type { CitaCambioRepositoryPort } from '../../../src/domain/ports/out/citas/cita-cambio.repository.port';
import { PrismaCitaCambioRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita-cambio.repository';
import { PrismaCitaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita.repository';
import { PrismaSalaEsperaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-sala-espera.repository';
import { PrismaHorariosRepository } from '../../../src/infrastructure/adapters/out/persistence/horarios/prisma-horarios.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { fechaCita, OTRO_VETERINARIO } from '../../support/citas';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { FICHA_PACIENTE } from '../../support/pacientes';
import { SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

const llegada = fechaCita('09:50');
const ahora = fechaCita('10:05');
const zonaHoraria = 'America/Bogota';
const paciente = FICHA_PACIENTE.mascota;

describeConBaseDeDatos('Persistencia de M2-009 en PostgreSQL', () => {
  let prisma: PrismaService;
  let cambios: PrismaCitaCambioRepository;
  let sala: PrismaSalaEsperaRepository;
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
    cambios = new PrismaCitaCambioRepository(prisma);
    sala = new PrismaSalaEsperaRepository(prisma);
    transaccion = new TransaccionPrisma(prisma);
  });

  beforeEach(() => {
    a = randomUUID();
    b = randomUUID();
  });

  afterEach(async () => {
    for (const clinicaId of [a, b]) {
      await prisma.citaCambio.deleteMany({ where: { clinicaId } });
      await prisma.cita.deleteMany({ where: { clinicaId } });
    }
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  function contextoPara(clinicaId: string, usuarioId: string, rol: string) {
    const datos = {
      clinicaId,
      usuarioId,
      nombre: usuarioId === USUARIO_1 ? 'Dra. Ana' : 'Dr. Ruiz',
      roles: [rol],
      sedes: [SEDE_1],
      sedeActiva: SEDE_1,
      zonaHoraria,
      correlacionId: randomUUID(),
    };
    return { clinicaId: () => clinicaId, obtener: () => datos, obtenerOpcional: () => datos };
  }

  function caso(
    clinicaId = a,
    usuarioId = USUARIO_1,
    accesoCambios: Pick<CitaCambioRepositoryPort, 'bloquear' | 'actualizar'> = cambios,
  ) {
    return new ConsultarSalaDeEsperaService(
      contextoPara(clinicaId, usuarioId, 'VETERINARIO'),
      sala,
      accesoCambios,
      transaccion,
      () => ahora,
      'https://pacientes.test',
    );
  }

  function datosCita(
    clinicaId = a,
    sedeId = SEDE_1,
    id: string = randomUUID(),
    llegadaEn = llegada,
  ) {
    return {
      id,
      clinicaId,
      sedeId,
      tipo: 'URGENCIA',
      estado: 'EN_SALA',
      inicio: llegadaEn,
      fin: llegadaEn,
      agendadaEn: llegadaEn,
      llegadaEn,
      zonaHoraria,
      mascotaId: paciente.mascotaId,
      mascotaNombre: paciente.nombre,
      especieNombre: paciente.especie.nombre,
      alertas: paciente.alertas,
      tutorId: FICHA_PACIENTE.tutor.tutorId,
      tutorNombre: FICHA_PACIENTE.tutor.nombre,
      aceptaRecordatorios: false,
      motivo: 'Urgencia',
      creadoPor: USUARIO_1,
      actualizadoPor: USUARIO_1,
    };
  }

  function fila(clinicaId: string, id: string) {
    return prisma.cita.findUniqueOrThrow({ where: { clinicaId_id: { clinicaId, id } } });
  }

  it('Aísla la lista, la toma y la devolución cuando dos clínicas comparten el UUID', async () => {
    const { id } = await prisma.cita.create({ data: datosCita() });
    await prisma.cita.create({
      data: { ...datosCita(b, SEDE_1, id), mascotaNombre: 'Otra clínica' },
    });
    await prisma.cita.create({ data: datosCita(a, SEDE_2) });
    await prisma.cita.create({
      data: datosCita(a, SEDE_1, randomUUID(), fechaCita('23:59', '2026-12-20')),
    });
    expect((await caso().listar()).items).toEqual([
      expect.objectContaining({
        citaId: id,
        mascota: expect.objectContaining({ nombre: paciente.nombre }),
        alertas: paciente.alertas,
      }),
    ]);
    await expect(caso(randomUUID()).atender(id, { version: 1 })).rejects.toMatchObject({
      codigo: 'CITA_NO_ENCONTRADA',
    });
    await caso().atender(id, { version: 1 });
    expect(await fila(a, id)).toMatchObject({
      estado: 'EN_ATENCION',
      version: 2,
      llegadaEn: llegada,
      atencionIniciadaEn: ahora,
      atiendeVeterinarioId: USUARIO_1,
      atiendeVeterinarioNombre: 'Dra. Ana',
      actualizadoPor: USUARIO_1,
      actualizadoEn: ahora,
    });
    expect(await fila(b, id)).toMatchObject({
      estado: 'EN_SALA',
      version: 1,
      atiendeVeterinarioId: null,
    });
    await caso().devolver(id, { version: 2 });
    expect(await fila(a, id)).toMatchObject({
      estado: 'EN_SALA',
      version: 3,
      llegadaEn: llegada,
      atencionIniciadaEn: null,
      atiendeVeterinarioId: null,
      atiendeVeterinarioNombre: null,
      actualizadoPor: USUARIO_1,
      actualizadoEn: ahora,
    });
    expect(await fila(b, id)).toMatchObject({ estado: 'EN_SALA', version: 1, llegadaEn: llegada });
    expect(await prisma.citaCambio.count({ where: { clinicaId: a } })).toBe(0);
  });

  it('Dos veterinarios intentan tomar la misma versión, uno gana y el otro recibe el error de transición', async () => {
    const { id } = await prisma.cita.create({ data: datosCita() });
    const resultado = await Promise.allSettled([
      caso().atender(id, { version: 1 }),
      caso(a, OTRO_VETERINARIO.veterinarioId).atender(id, { version: 1 }),
    ]);
    expect(resultado.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(resultado.filter((r) => r.status === 'rejected')).toEqual([
      {
        status: 'rejected',
        reason: expect.objectContaining({ codigo: 'TRANSICION_NO_PERMITIDA' }),
      },
    ]);
    expect(await fila(a, id)).toMatchObject({
      estado: 'EN_ATENCION',
      version: 2,
      atiendeVeterinarioId:
        resultado[0].status === 'fulfilled' ? USUARIO_1 : OTRO_VETERINARIO.veterinarioId,
    });
  });

  it('Devolver contra tomar: la toma con la versión anterior pierde después de la devolución', async () => {
    const { id } = await prisma.cita.create({ data: datosCita() });
    await caso().atender(id, { version: 1 });

    let confirmarBloqueo!: () => void;
    const filaBloqueada = new Promise<void>((resolver) => {
      confirmarBloqueo = resolver;
    });
    let desbloquear!: () => void;
    const continuar = new Promise<void>((resolver) => {
      desbloquear = resolver;
    });
    const casoDevolucion = caso(a, USUARIO_1, {
      bloquear: async (...args) => {
        const cita = await cambios.bloquear(...args);
        confirmarBloqueo();
        await continuar;
        return cita;
      },
      actualizar: cambios.actualizar.bind(cambios),
    });
    const devolucion = casoDevolucion.devolver(id, { version: 2 });
    await Promise.race([filaBloqueada, devolucion]);
    const toma = caso(a, OTRO_VETERINARIO.veterinarioId).atender(id, { version: 2 });
    desbloquear();

    expect(await Promise.allSettled([devolucion, toma])).toEqual([
      { status: 'fulfilled', value: { estado: 'EN_SALA', version: 3 } },
      { status: 'rejected', reason: expect.objectContaining({ codigo: 'VERSION_EN_CONFLICTO' }) },
    ]);
    await expect(
      caso(a, OTRO_VETERINARIO.veterinarioId).atender(id, { version: 3 }),
    ).resolves.toMatchObject({
      estado: 'EN_ATENCION',
      version: 4,
    });
    expect(await fila(a, id)).toMatchObject({
      llegadaEn: llegada,
      version: 4,
      atiendeVeterinarioId: OTRO_VETERINARIO.veterinarioId,
    });
  });

  it('Tomar contra cancelar la misma versión en sala: solo se aplica la acción ganadora', async () => {
    const { id, version } = await prisma.cita.create({ data: datosCita() });
    const cancelaciones = new ReprogramarOCancelarCitaService(
      contextoPara(a, OTRO_VETERINARIO.veterinarioId, 'RECEPCIONISTA'),
      new PrismaCitaRepository(prisma),
      cambios,
      new PrismaHorariosRepository(prisma),
      transaccion,
      () => ahora,
    );

    const resultados = await Promise.allSettled([
      caso().atender(id, { version }),
      cancelaciones.cancelar(id, { version, motivo: 'SOLICITUD_TUTOR' }),
    ]);

    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(resultados.filter((r) => r.status === 'rejected')).toEqual([
      {
        status: 'rejected',
        reason: expect.objectContaining({
          codigo: expect.stringMatching(/^(VERSION_EN_CONFLICTO|TRANSICION_NO_PERMITIDA)$/),
        }),
      },
    ]);
    const ganoLaToma = resultados[0].status === 'fulfilled';
    expect(await fila(a, id)).toMatchObject({
      estado: ganoLaToma ? 'EN_ATENCION' : 'CANCELADA',
      version: version + 1,
      atiendeVeterinarioId: ganoLaToma ? USUARIO_1 : null,
    });
  });

  it('NFR-001: p95 < 200 ms para 30 listas de 50 citas y 30 tomas distintas', async () => {
    const hoy = Array.from({ length: 50 }, () => datosCita());
    await prisma.cita.createMany({
      data: [...hoy, ...Array.from({ length: 20 }, () => datosCita(a, SEDE_2))],
    });
    await prisma.cita.createMany({ data: Array.from({ length: 20 }, () => datosCita(b)) });
    const servicio = caso();
    expect((await servicio.listar()).items).toHaveLength(50);
    const listas: number[] = [];
    const tomas: number[] = [];
    for (const cita of hoy.slice(0, 30)) {
      const inicioLista = performance.now();
      const { items } = await servicio.listar();
      listas.push(performance.now() - inicioLista);
      expect(items).toHaveLength(50);

      const inicioToma = performance.now();
      await servicio.atender(cita.id, { version: 1 });
      tomas.push(performance.now() - inicioToma);
    }
    expect(p95(listas)).toBeLessThan(200);
    expect(p95(tomas)).toBeLessThan(200);
  }, 30_000);
});

function p95(tiempos: number[]): number {
  const ordenados = [...tiempos].sort((a, b) => a - b);
  return ordenados[Math.ceil(0.95 * ordenados.length) - 1];
}
