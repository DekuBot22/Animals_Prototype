// Feature M2-006
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { Prisma } from '@prisma/client';
import { ConsultarAgendaService } from '../../../src/application/services/citas/consultar-agenda.service';
import { Agenda } from '../../../src/domain/model/citas/agenda';
import type { DatosContexto } from '../../../src/domain/model/shared/contexto';
import { PrismaCitaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita.repository';
import { PrismaHorariosRepository } from '../../../src/infrastructure/adapters/out/persistence/horarios/prisma-horarios.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { FECHA_CITA, OTRO_VETERINARIO, fechaCita } from '../../support/citas';
import { FRANJA, VET_M0 } from '../../support/horarios';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { FICHA_PACIENTE, SERVICIO_AGENDA, SERVICIO_ID } from '../../support/pacientes';
import { SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';

const zona = 'America/Bogota';
const ahora = fechaCita('07:00');
const hoy = { desde: FECHA_CITA, hasta: FECHA_CITA };

function programada(
  clinicaId: string,
  sedeId: string,
  inicio: Date,
  campos: Partial<Prisma.CitaCreateManyInput> = {},
): Prisma.CitaCreateManyInput {
  const { mascota, tutor } = FICHA_PACIENTE;
  return {
    id: randomUUID(),
    clinicaId,
    sedeId,
    tipo: 'PROGRAMADA',
    estado: 'PROGRAMADA',
    inicio,
    fin: new Date(inicio.getTime() + 15 * 60_000),
    agendadaEn: ahora,
    zonaHoraria: zona,
    mascotaId: randomUUID(),
    mascotaNombre: mascota.nombre,
    especieNombre: mascota.especie.nombre,
    alertas: mascota.alertas,
    tutorId: tutor.tutorId,
    tutorNombre: tutor.nombre,
    tutorEmail: tutor.email,
    tutorTelefono: tutor.telefono,
    aceptaRecordatorios: tutor.aceptaRecordatorios,
    veterinarioId: VET_M0.veterinarioId,
    veterinarioNombre: VET_M0.nombre,
    servicioId: SERVICIO_ID,
    servicioCodigo: SERVICIO_AGENDA.codigo,
    servicioNombre: SERVICIO_AGENDA.nombre,
    duracionMin: 15,
    creadoPor: USUARIO_1,
    actualizadoPor: USUARIO_1,
    ...campos,
  };
}

describeConBaseDeDatos('Consulta de agenda M2-006 en PostgreSQL', () => {
  let prisma: PrismaService;
  let horarios: PrismaHorariosRepository;
  let citas: PrismaCitaRepository;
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
    horarios = new PrismaHorariosRepository(prisma);
  });

  beforeEach(() => {
    a = randomUUID();
    b = randomUUID();
  });

  afterEach(async () => {
    for (const clinicaId of [a, b]) {
      await prisma.cita.deleteMany({ where: { clinicaId } });
      await prisma.bloqueoAgenda.deleteMany({ where: { clinicaId } });
      await prisma.horarioFranja.deleteMany({ where: { clinicaId } });
      await prisma.veterinarioAgenda.deleteMany({ where: { clinicaId } });
    }
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  function paraClinica(clinicaId: string, sedeActiva?: string) {
    const datos: DatosContexto = {
      clinicaId,
      sedeActiva,
      roles: ['RECEPCIONISTA'],
      sedes: [SEDE_1, SEDE_2],
      zonaHoraria: zona,
      correlacionId: randomUUID(),
    };
    return new ConsultarAgendaService(
      {
        clinicaId: () => clinicaId,
        obtener: () => datos,
        obtenerOpcional: () => datos,
      },
      citas,
      horarios,
    );
  }

  it('Aísla la lista por clínica y sede y el detalle por clínica con ids repetidos', async () => {
    const noche = fechaCita('20:00');
    const compartido = randomUUID();
    const propia = programada(a, SEDE_1, noche, { id: compartido, estado: 'ATENDIDA' });
    const ajena = programada(b, SEDE_1, noche, {
      id: compartido,
      mascotaNombre: 'De otra clínica',
    });
    const otraSede = programada(a, SEDE_2, fechaCita('12:00'), { mascotaNombre: 'De otra sede' });
    const soloAjena = programada(b, SEDE_1, fechaCita('12:00'));
    const urgencia = programada(a, SEDE_1, noche, {
      tipo: 'URGENCIA',
      estado: 'EN_SALA',
      fin: noche,
      llegadaEn: noche,
      veterinarioId: null,
      veterinarioNombre: null,
      servicioId: null,
      servicioCodigo: null,
      servicioNombre: null,
      duracionMin: null,
    });
    const siguiente = programada(a, SEDE_1, fechaCita('00:00', '2026-12-22'));
    await prisma.cita.createMany({
      data: [propia, ajena, otraSede, soloAjena, urgencia, siguiente],
    });
    await horarios.reemplazarFranjas(a, VET_M0, [FRANJA], 0, ahora);
    await horarios.reemplazarFranjas(b, VET_M0, [{ ...FRANJA, horaInicio: '09:00' }], 0, ahora);
    await horarios.sincronizarVeterinarios(a, [], ahora);
    const bloqueo = await horarios.agregarBloqueo(a, USUARIO_1, {
      veterinarioId: VET_M0.veterinarioId,
      inicio: fechaCita('19:00'),
      fin: fechaCita('21:00'),
      motivo: 'PERMISO',
    });
    await horarios.agregarBloqueo(b, USUARIO_1, {
      veterinarioId: VET_M0.veterinarioId,
      inicio: fechaCita('19:00'),
      fin: fechaCita('21:00'),
      motivo: 'PERMISO',
    });

    const consulta = await paraClinica(a, SEDE_1).listar(hoy);
    expect(consulta.items.map(({ citaId }) => citaId)).toEqual([compartido, urgencia.id].sort());
    expect(consulta.items.find(({ citaId }) => citaId === compartido)).toMatchObject({
      inicio: '2026-12-21T20:00:00-05:00',
      veterinario: { activo: false },
    });
    expect(consulta.franjas).toEqual([
      { veterinarioId: VET_M0.veterinarioId, diaSemana: 1, horaInicio: '08:00', horaFin: '12:00' },
    ]);
    expect(consulta.bloqueos).toMatchObject([{ bloqueoId: bloqueo }]);
    await expect(
      paraClinica(a, SEDE_1).listar({
        ...hoy,
        veterinarioId: VET_M0.veterinarioId,
        estado: 'ATENDIDA',
      }),
    ).resolves.toMatchObject({ items: [{ citaId: compartido }] });
    await expect(paraClinica(a).detalle(compartido)).resolves.toMatchObject({
      mascota: { nombre: propia.mascotaNombre },
      veterinario: { activo: false },
    });
    await expect(paraClinica(b).detalle(compartido)).resolves.toMatchObject({
      mascota: { nombre: ajena.mascotaNombre },
      veterinario: { activo: true },
    });
    await expect(paraClinica(a).detalle(otraSede.id)).resolves.toMatchObject({
      mascota: { nombre: otraSede.mascotaNombre },
    });
    await expect(paraClinica(a).detalle(soloAjena.id)).rejects.toMatchObject({
      codigo: 'CITA_NO_ENCONTRADA',
    });
  });

  it('Filtra por estado sin veterinario y conserva el aislamiento por sede y clínica', async () => {
    const estado = 'ATENDIDA';
    const propia = programada(a, SEDE_1, fechaCita('10:00'), { estado });
    const otroVet = programada(a, SEDE_1, fechaCita('11:00'), {
      estado,
      veterinarioId: OTRO_VETERINARIO.veterinarioId,
      veterinarioNombre: OTRO_VETERINARIO.nombre,
    });
    await prisma.cita.createMany({
      data: [
        propia,
        otroVet,
        programada(a, SEDE_1, fechaCita('12:00')),
        programada(a, SEDE_2, fechaCita('13:00'), { estado }),
        programada(b, SEDE_1, fechaCita('10:00'), { estado }),
      ],
    });
    const { items } = await paraClinica(a, SEDE_1).listar({ ...hoy, estado });
    expect(items.map(({ citaId }) => citaId)).toEqual([propia.id, otroVet.id]);
  });

  it('Listar bloqueos excluye los que solo tocan el rango e incluye el que cruza el inicio', async () => {
    const { rango } = new Agenda(hoy.desde, hoy.hasta, zona);
    await horarios.reemplazarFranjas(a, VET_M0, [FRANJA], 0, ahora);
    const bloquear = (inicio: Date, fin: Date) =>
      horarios.agregarBloqueo(a, USUARIO_1, {
        veterinarioId: VET_M0.veterinarioId,
        inicio,
        fin,
        motivo: 'PERMISO',
      });
    const anterior = fechaCita('23:30', '2026-12-20');
    await bloquear(anterior, rango.inicio);
    await bloquear(rango.fin, fechaCita('01:00', '2026-12-22'));
    const cruzado = await bloquear(anterior, fechaCita('00:30'));

    const bloqueos = await horarios.listarBloqueos(a, { desde: rango.inicio, hasta: rango.fin });
    expect(bloqueos.map(({ bloqueoId }) => bloqueoId)).toEqual([cruzado]);
  });

  it('NFR-001: p95 menor de 300 ms para 300 citas de una semana', async () => {
    const lote = (clinicaId: string, sedeId: string, veterinario: typeof VET_M0) =>
      Array.from({ length: 300 }, (_, indice) => {
        const dia = Math.floor(indice / 60);
        const bloque = indice % 60;
        const inicio = new Date(ahora.getTime() + (dia * 24 * 60 + bloque * 15) * 60_000);
        return programada(clinicaId, sedeId, inicio, {
          veterinarioId: veterinario.veterinarioId,
          veterinarioNombre: veterinario.nombre,
        });
      });

    await prisma.cita.createMany({
      data: [
        ...lote(a, SEDE_1, VET_M0),
        ...lote(a, SEDE_2, OTRO_VETERINARIO),
        ...lote(b, SEDE_1, VET_M0),
      ],
    });
    await horarios.reemplazarFranjas(a, VET_M0, [FRANJA], 0, ahora);
    await prisma.$executeRaw`ANALYZE cita`;
    const caso = paraClinica(a, SEDE_1);
    const semana = { desde: FECHA_CITA, hasta: '2026-12-27' };
    expect((await caso.listar(semana)).items).toHaveLength(300);
    const tiempos: number[] = [];
    for (let indice = 0; indice < 30; indice++) {
      const inicio = performance.now();
      const agenda = await caso.listar(semana);
      tiempos.push(performance.now() - inicio);
      expect(agenda.items).toHaveLength(300);
    }
    tiempos.sort((primero, segundo) => primero - segundo);
    const p95 = tiempos[Math.ceil(tiempos.length * 0.95) - 1];
    expect(p95).toBeLessThan(300);
  }, 30_000);
});
