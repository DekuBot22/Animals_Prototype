// Feature M2-013
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { Prisma } from '@prisma/client';
import { CancelarCitasDeMascotaInactivaService } from '../../../src/application/services/citas/cancelar-citas-de-mascota-inactiva.service';
import { ConsultarTableroDeHospitalizacionService } from '../../../src/application/services/hospitalizacion/consultar-tablero-de-hospitalizacion.service';
import { RegistrarIngresoAHospitalizacionService } from '../../../src/application/services/hospitalizacion/registrar-ingreso-a-hospitalizacion.service';
import { bloqueosAgendaPrisma } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-bloqueos-agenda';
import { PrismaCitaCambioRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita-cambio.repository';
import { PrismaMascotaInactivadaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-mascota-inactivada.repository';
import { PrismaConsultaHospitalizacionRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-consulta-hospitalizacion.repository';
import { PrismaHospitalizacionRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-hospitalizacion.repository';
import { PrismaJaulaRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-jaula.repository';
import { PrismaOcupacionJaulas } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-ocupacion-jaulas.adapter';
import { PrismaTramoHospitalizacionRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-tramo-hospitalizacion.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { entornoDePrueba } from '../../support/app-e2e';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { CAMPOS_JAULA } from '../../support/jaulas';
import { FICHA_PACIENTE, MASCOTA_ID } from '../../support/pacientes';
import { ESTANCIA_TABLERO, INGRESO_EN, ZONA_TABLERO } from '../../support/tablero-hospitalizacion';
import { SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

const AHORA = new Date('2026-12-03T10:00:00Z');
const AUDITORIA = { creadoPor: USUARIO_1, actualizadoPor: USUARIO_1 };

describeConBaseDeDatos('M2-013 con PostgreSQL', () => {
  let prisma: PrismaService;
  let adaptador: PrismaConsultaHospitalizacionRepository;
  let clinicaId: string;
  let otraClinica: string;

  beforeAll(async () => {
    prisma = new PrismaService(entornoDePrueba({ databaseUrl: TEST_DATABASE_URL }));
    await prisma.$connect();
    adaptador = new PrismaConsultaHospitalizacionRepository(prisma);
  });

  beforeEach(() => {
    clinicaId = randomUUID();
    otraClinica = randomUUID();
  });

  afterEach(async () => {
    const where = { clinicaId: { in: [clinicaId, otraClinica] } };
    await prisma.mascotaInactivada.deleteMany({ where });
    await prisma.tramoHospitalizacion.deleteMany({ where });
    await prisma.hospitalizacion.deleteMany({ where });
    await prisma.jaula.deleteMany({ where });
  });

  afterAll(async () => prisma?.$disconnect());

  function contexto(sedeActiva?: string, sedes = [SEDE_1, SEDE_2]) {
    const datos = {
      sedeActiva,
      sedes,
      clinicaId,
      roles: ['VETERINARIO'],
      correlacionId: randomUUID(),
      usuarioId: USUARIO_1,
      nombre: 'Dra. Ana',
      zonaHoraria: ZONA_TABLERO,
    };
    return { clinicaId: () => clinicaId, obtener: () => datos, obtenerOpcional: () => datos };
  }

  function consultas(sedeActiva?: string, sedes?: string[]) {
    return new ConsultarTableroDeHospitalizacionService(
      contexto(sedeActiva, sedes),
      adaptador,
      () => AHORA,
      'https://pacientes.example.com',
    );
  }

  function datosJaula(codigo: string, cambios: Partial<Prisma.JaulaCreateManyInput> = {}) {
    return {
      ...CAMPOS_JAULA,
      codigo,
      clinicaId,
      sedeId: SEDE_1,
      id: randomUUID(),
      ...AUDITORIA,
      ...cambios,
    };
  }

  function datosEstancia(
    cambios: Partial<Prisma.HospitalizacionCreateManyInput> = {},
  ): Prisma.HospitalizacionCreateManyInput {
    const {
      mascotaNombre,
      especieNombre,
      tutorId,
      tutorNombre,
      tutorTipoDocumento,
      tutorNumeroDocumento,
      veterinarioNombre,
      alertas,
    } = ESTANCIA_TABLERO;
    return {
      clinicaId,
      sedeId: SEDE_1,
      id: randomUUID(),
      mascotaId: randomUUID(),
      mascotaNombre,
      especieNombre,
      tutorId,
      tutorNombre,
      tutorTipoDocumento,
      tutorNumeroDocumento,
      veterinarioNombre,
      veterinarioId: USUARIO_1,
      alertas: alertas.map((alerta) => ({ ...alerta })),
      infeccioso: false,
      motivo: 'Observación',
      estado: 'ACTIVA',
      ingresoEn: INGRESO_EN,
      ...AUDITORIA,
      ...cambios,
    };
  }

  function datosTramo(
    estancia: Prisma.HospitalizacionCreateManyInput,
    jaula: ReturnType<typeof datosJaula>,
    cambios: Partial<Prisma.TramoHospitalizacionCreateManyInput> = {},
  ): Prisma.TramoHospitalizacionCreateManyInput {
    return {
      id: randomUUID(),
      clinicaId: estancia.clinicaId,
      hospitalizacionId: estancia.id,
      jaulaId: jaula.id,
      jaulaCodigo: jaula.codigo,
      area: jaula.area,
      tarifaNoche: '85000.00',
      categoriaImpuesto: 'GENERAL',
      desde: estancia.ingresoEn,
      hasta: null,
      ...cambios,
    };
  }

  it('Aislamiento entre clínicas y sedes con jaulas y estancias que comparten UUID entre clínicas', async () => {
    const propia = datosJaula('G-01');
    const externa = datosJaula('E-01', { clinicaId: otraClinica, id: propia.id });
    const otraSede = datosJaula('G-02', { sedeId: SEDE_2 });
    const estancia = datosEstancia({ mascotaNombre: 'Propia' });
    const estanciaExterna = datosEstancia({
      clinicaId: otraClinica,
      id: estancia.id,
      mascotaNombre: 'Externa',
    });
    const estanciaOtraSede = datosEstancia({ sedeId: SEDE_2, mascotaNombre: 'Otra sede' });
    await prisma.jaula.createMany({ data: [propia, externa, otraSede] });
    await prisma.hospitalizacion.createMany({
      data: [estancia, estanciaExterna, estanciaOtraSede],
    });
    await prisma.tramoHospitalizacion.createMany({
      data: [
        datosTramo(estancia, propia),
        datosTramo(estanciaExterna, externa),
        datosTramo(estanciaOtraSede, otraSede),
      ],
    });

    const { areas } = await consultas(SEDE_1).tablero();
    expect(areas.flatMap(({ jaulas }) => jaulas)).toMatchObject([
      { codigo: 'G-01', ocupante: { mascota: { nombre: 'Propia' } } },
    ]);
    await expect(consultas(SEDE_2).tablero()).resolves.toMatchObject({
      areas: [{ jaulas: [{ codigo: 'G-02', ocupante: { mascota: { nombre: 'Otra sede' } } }] }],
    });
    await expect(consultas().detalle(estancia.id)).resolves.toMatchObject({
      mascota: { nombre: 'Propia' },
    });
    await expect(consultas(undefined, [SEDE_1]).detalle(estanciaOtraSede.id)).rejects.toMatchObject(
      { codigo: 'HOSPITALIZACION_NO_ENCONTRADA' },
    );
    const { items, total } = await consultas(undefined, [SEDE_1]).historial({});
    expect(total).toBe(1);
    expect(items[0].mascota.nombre).toBe('Propia');
  });

  it('SC-001 y jaula liberada: muestra cada estancia activa una vez y descarta tramos cerrados', async () => {
    const liberada = datosJaula('G-01');
    const actual = datosJaula('U-01', { area: 'UCI' });
    const fueraDeServicio = datosJaula('G-02', { estado: 'FUERA_DE_SERVICIO' });
    const otraActiva = datosJaula('G-03');
    const archivada = datosJaula('G-04', { estado: 'ARCHIVADA' });
    const soloCerrada = datosJaula('G-05');
    await prisma.jaula.createMany({
      data: [liberada, actual, fueraDeServicio, otraActiva, archivada, soloCerrada],
    });
    const traslado = new Date('2026-11-30T10:00:00Z');
    const primera = datosEstancia();
    const segunda = datosEstancia();
    const cerrada = datosEstancia({ estado: 'CERRADA', altaEn: traslado, motivoAlta: 'MEJORIA' });
    await prisma.hospitalizacion.createMany({ data: [primera, segunda, cerrada] });
    await prisma.tramoHospitalizacion.createMany({
      data: [
        datosTramo(primera, actual, { desde: traslado, motivoTraslado: 'Observación continua' }),
        datosTramo(primera, liberada, { hasta: traslado }),
        datosTramo(segunda, otraActiva),
        datosTramo(cerrada, soloCerrada),
      ],
    });

    const { areas } = await consultas(SEDE_1).tablero();
    const jaulas = areas.flatMap((area) => area.jaulas);
    expect(
      jaulas.map(({ codigo, ocupante }) => [codigo, ocupante?.hospitalizacionId ?? null]),
    ).toEqual([
      ['G-01', null],
      ['G-02', null],
      ['G-03', segunda.id],
      ['G-05', null],
      ['U-01', primera.id],
    ]);
    expect(jaulas[1].estado).toBe('FUERA_DE_SERVICIO');

    const detalle = await consultas().detalle(primera.id);
    expect(detalle.tramos).toMatchObject([
      { jaulaId: liberada.id, hasta: '2026-11-30T05:00:00-05:00', tarifaNoche: '85000.00' },
      {
        jaulaId: actual.id,
        desde: '2026-11-30T05:00:00-05:00',
        hasta: null,
        motivoTraslado: 'Observación continua',
      },
    ]);
    const historial = await consultas().historial({ estado: 'ACTIVA' });
    expect(
      historial.items.find(({ hospitalizacionId }) => hospitalizacionId === primera.id)?.jaula
        ?.jaulaId,
    ).toBe(actual.id);
  });

  it('Requiere alta: ingreso real de M2-012, MASCOTA_INACTIVADA de M2-011 y lectura del tablero', async () => {
    const jaula = datosJaula('G-01');
    await prisma.jaula.create({ data: jaula });
    const tx = new TransaccionPrisma(prisma);
    const ingreso = new RegistrarIngresoAHospitalizacionService(
      contexto(SEDE_1),
      { obtenerFicha: async () => FICHA_PACIENTE },
      new PrismaJaulaRepository(prisma),
      new PrismaHospitalizacionRepository(),
      new PrismaTramoHospitalizacionRepository(),
      new PrismaOcupacionJaulas(prisma),
      tx,
      () => INGRESO_EN,
    );
    const { hospitalizacionId } = await ingreso.registrar({
      mascotaId: MASCOTA_ID,
      jaulaId: jaula.id,
      motivo: 'Observación',
      infeccioso: false,
    });
    const consulta = consultas(SEDE_1);
    expect((await consulta.tablero()).areas[0].jaulas[0].ocupante?.requiereAlta).toBe(false);

    const inactivar = new CancelarCitasDeMascotaInactivaService(
      new PrismaMascotaInactivadaRepository(),
      new PrismaCitaCambioRepository(prisma),
      bloqueosAgendaPrisma,
      () => AHORA,
    );
    await tx.ejecutar((trx) =>
      inactivar.cancelar(
        {
          clinicaId,
          mascotaId: MASCOTA_ID,
          motivo: 'FALLECIMIENTO',
          fecha: '2026-12-03',
          registradaEn: AHORA,
          eventoId: randomUUID(),
        },
        trx,
      ),
    );

    expect((await consulta.tablero()).areas[0].jaulas[0].ocupante).toMatchObject({
      hospitalizacionId,
      requiereAlta: true,
      motivoRequiereAlta: 'FALLECIMIENTO',
    });
    await expect(consulta.detalle(hospitalizacionId)).resolves.toMatchObject({
      estado: 'ACTIVA',
      requiereAlta: true,
    });
  });

  it('Historial aplica solapamiento local inclusivo al inicio, fin exclusivo y desempate por ID', async () => {
    const inicio = new Date('2026-11-01T05:00:00Z');
    const previo = new Date('2026-10-31T05:00:00Z');
    const ingresoEmpatado = new Date('2026-12-01T04:59:59Z');
    const empateMayor = datosEstancia({
      id: 'a0000000-0000-4000-8000-000000000002',
      ingresoEn: ingresoEmpatado,
      sedeId: SEDE_2,
    });
    const empateMenor = datosEstancia({
      id: 'a0000000-0000-4000-8000-000000000001',
      ingresoEn: ingresoEmpatado,
    });
    const saleAlInicio = datosEstancia({
      estado: 'CERRADA',
      motivoAlta: 'MEJORIA',
      ingresoEn: previo,
      altaEn: inicio,
    });
    const cerradaAnterior = datosEstancia({
      estado: 'CERRADA',
      motivoAlta: 'MEJORIA',
      ingresoEn: previo,
      altaEn: new Date(inicio.getTime() - 1),
    });
    const futura = datosEstancia({ ingresoEn: new Date('2026-12-01T05:00:00Z') });
    const sigueActiva = datosEstancia({ ingresoEn: new Date('2026-10-29T05:00:00Z') });
    const ultimaJaula = datosJaula('G-09');
    await prisma.jaula.create({ data: ultimaJaula });
    await prisma.hospitalizacion.createMany({
      data: [empateMayor, empateMenor, saleAlInicio, cerradaAnterior, futura, sigueActiva],
    });
    await prisma.tramoHospitalizacion.create({
      data: datosTramo(saleAlInicio, ultimaJaula, { hasta: inicio }),
    });

    const filtros = { desde: '2026-11-01', hasta: '2026-11-30', tamanoPagina: 2 };
    const primera = await consultas().historial(filtros);
    expect(primera.total).toBe(4);
    expect(primera.items.map((fila) => fila.hospitalizacionId)).toEqual([
      empateMayor.id,
      empateMenor.id,
    ]);
    const segunda = await consultas().historial({ ...filtros, pagina: 2 });
    expect(segunda.items.map((fila) => fila.hospitalizacionId)).toEqual([
      saleAlInicio.id,
      sigueActiva.id,
    ]);
    expect(segunda.items[0]).toMatchObject({
      noches: 1,
      motivoAlta: 'MEJORIA',
      altaEn: '2026-11-01T00:00:00-05:00',
      jaula: { codigo: 'G-09' },
    });
    await expect(
      consultas(SEDE_1).historial({ ...filtros, estado: 'CERRADA' }),
    ).resolves.toMatchObject({ total: 1 });
    await expect(consultas().historial({ ...filtros, pagina: 3 })).resolves.toMatchObject({
      items: [],
      total: 4,
    });
  });

  it('NFR-001: p95 < 300 ms en 30 consultas con 60 jaulas y 45 ocupadas', async () => {
    const jaulas = Array.from({ length: 60 }, (_, indice) => datosJaula(`G-${indice + 1}`));
    const estancias = Array.from({ length: 45 }, () => datosEstancia());
    await prisma.jaula.createMany({ data: jaulas });
    await prisma.hospitalizacion.createMany({ data: estancias });
    await prisma.tramoHospitalizacion.createMany({
      data: estancias.map((fila, indice) => datosTramo(fila, jaulas[indice])),
    });
    const consulta = consultas(SEDE_1);
    const inicial = (await consulta.tablero()).areas.flatMap((area) => area.jaulas);
    expect(inicial).toHaveLength(60);
    expect(inicial.filter(({ ocupante }) => ocupante)).toHaveLength(45);

    const mediciones: number[] = [];
    for (let llamada = 0; llamada < 30; llamada++) {
      const inicio = performance.now();
      await consulta.tablero();
      mediciones.push(performance.now() - inicio);
    }
    const p95 = mediciones.sort((a, b) => a - b)[Math.ceil(mediciones.length * 0.95) - 1];
    console.info(`M2-013 NFR-001: p95 ${p95.toFixed(2)} ms (30 consultas)`);
    expect(p95).toBeLessThan(300);
  });
});
