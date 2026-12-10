// Feature M2-007
import { randomUUID } from 'node:crypto';
import { ReprogramarOCancelarCitaService } from '../../../src/application/services/citas/reprogramar-o-cancelar-cita.service';
import { citaProgramada } from '../../../src/domain/model/citas/cita';
import type { CambioCita } from '../../../src/domain/model/citas/cambio-cita';
import type { ContextoPeticionPort } from '../../../src/domain/ports/out/contexto-peticion.port';
import { PrismaCitaCambioRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita-cambio.repository';
import { PrismaCitaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita.repository';
import { PrismaHorariosRepository } from '../../../src/infrastructure/adapters/out/persistence/horarios/prisma-horarios.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { FECHA_CITA, OTRO_VETERINARIO, fechaCita } from '../../support/citas';
import { FRANJA, VET_M0 } from '../../support/horarios';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import {
  FICHA_PACIENTE,
  MASCOTA_ID,
  OTRA_MASCOTA_ID,
  SERVICIO_AGENDA,
  SERVICIO_ID,
} from '../../support/pacientes';
import { SEDE_1, USUARIO_1 } from '../../support/tokens';

const ahora = fechaCita('09:00');
const antes = fechaCita('08:00');
const zonaHoraria = 'America/Bogota';
const iso = (hora: string) => FECHA_CITA + 'T' + hora + ':00-05:00';
const mover = { inicio: iso('11:00'), version: 1 };
const agenda = [{ ...FRANJA, horaFin: '17:00' }];
const servicio = { ...SERVICIO_AGENDA, servicioId: SERVICIO_ID };

describeConBaseDeDatos('Persistencia de M2-007 en PostgreSQL', () => {
  let prisma: PrismaService;
  let citas: PrismaCitaRepository;
  let historial: PrismaCitaCambioRepository;
  let horarios: PrismaHorariosRepository;
  let transaccion: TransaccionPrisma;
  let a: string;
  let b: string;
  let caso: ReprogramarOCancelarCitaService;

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
    horarios = new PrismaHorariosRepository(prisma);
    transaccion = new TransaccionPrisma(prisma);
  });

  function casoPara(clinicaId: string, nombre = 'Ana Pérez') {
    const datos = {
      clinicaId,
      usuarioId: USUARIO_1,
      nombre,
      roles: ['RECEPCIONISTA'],
      sedes: [SEDE_1],
      zonaHoraria,
      correlacionId: randomUUID(),
    };
    const contexto: ContextoPeticionPort = {
      clinicaId: () => clinicaId,
      obtener: () => datos,
      obtenerOpcional: () => datos,
    };
    return new ReprogramarOCancelarCitaService(
      contexto,
      citas,
      historial,
      horarios,
      transaccion,
      () => ahora,
    );
  }

  beforeEach(async () => {
    a = randomUUID();
    b = randomUUID();
    caso = casoPara(a);
    await horarios.reemplazarFranjas(a, VET_M0, agenda, 0, ahora);
    await horarios.reemplazarFranjas(a, OTRO_VETERINARIO, agenda, 0, ahora);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    for (const clinicaId of [a, b]) {
      await prisma.citaCambio.deleteMany({ where: { clinicaId } });
      await prisma.cita.deleteMany({ where: { clinicaId } });
      await prisma.horarioFranja.deleteMany({ where: { clinicaId } });
      await prisma.veterinarioAgenda.deleteMany({ where: { clinicaId } });
    }
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  function reservar(hora: string, veterinario = VET_M0, mascotaId = MASCOTA_ID, clinicaId = a) {
    const cita = citaProgramada(
      {
        clinicaId,
        sedeId: SEDE_1,
        usuarioId: USUARIO_1,
        zonaHoraria,
        agendadaEn: antes,
        ficha: { ...FICHA_PACIENTE, mascota: { ...FICHA_PACIENTE.mascota, mascotaId } },
      },
      fechaCita(hora),
      veterinario,
      servicio,
    );
    return transaccion.ejecutar((tx) => citas.insertar(cita, tx));
  }

  function fila(clinicaId: string, id: string) {
    return prisma.cita.findUniqueOrThrow({ where: { clinicaId_id: { clinicaId, id } } });
  }

  function resultado<T>(respuestas: PromiseSettledResult<T>[], codigo: string) {
    const exitos = respuestas.filter((r) => r.status === 'fulfilled');
    const fallos = respuestas.filter((r) => r.status === 'rejected');
    expect(exitos).toHaveLength(1);
    expect(fallos).toEqual([{ status: 'rejected', reason: expect.objectContaining({ codigo }) }]);
  }

  it('Aísla bloqueo, UPDATE, detalle, historial y nombres cuando las clínicas comparten el UUID', async () => {
    const id = await reservar('10:00');
    const ajeno = await reservar('10:00', VET_M0, MASCOTA_ID, b);
    await prisma.cita.updateMany({ where: { clinicaId: b, id: ajeno }, data: { id } });
    await horarios.reemplazarFranjas(
      b,
      { ...VET_M0, nombre: 'Veterinario de otra clínica' },
      agenda,
      0,
      ahora,
    );
    const sinCita = casoPara(randomUUID());
    await expect(sinCita.reprogramar(id, mover)).rejects.toMatchObject({
      codigo: 'CITA_NO_ENCONTRADA',
    });
    await expect(
      sinCita.cancelar(id, { version: 1, motivo: 'SOLICITUD_TUTOR' }),
    ).rejects.toMatchObject({
      codigo: 'CITA_NO_ENCONTRADA',
    });
    await expect(sinCita.cambios(id)).rejects.toMatchObject({ codigo: 'CITA_NO_ENCONTRADA' });
    await expect(caso.reprogramar(id, mover)).resolves.toMatchObject({
      inicio: iso('11:00'),
      version: 2,
    });
    expect(await fila(a, id)).toMatchObject({
      agendadaEn: ahora,
      actualizadoEn: ahora,
      actualizadoPor: USUARIO_1,
      zonaHoraria,
    });
    expect(await fila(b, id)).toMatchObject({
      inicio: fechaCita('10:00'),
      agendadaEn: antes,
      version: 1,
    });

    const otro = casoPara(b, 'Otra recepción');
    await otro.reprogramar(id, mover);
    const cambiar = (nombre: string, autor: string) =>
      expect.objectContaining({
        tipo: 'REPROGRAMACION',
        veterinarioNuevo: { veterinarioId: VET_M0.veterinarioId, nombre },
        registradoPor: { usuarioId: USUARIO_1, nombre: autor },
      });
    await expect(caso.cambios(id)).resolves.toEqual({
      items: [cambiar(VET_M0.nombre, 'Ana Pérez')],
    });
    await expect(otro.cambios(id)).resolves.toEqual({
      items: [cambiar('Veterinario de otra clínica', 'Otra recepción')],
    });
    await expect(
      caso.cancelar(id, { version: 2, motivo: 'SOLICITUD_TUTOR' }),
    ).resolves.toMatchObject({
      estado: 'CANCELADA',
      version: 3,
    });
    expect(await fila(a, id)).toMatchObject({
      canceladaEn: ahora,
      motivoCancelacion: 'SOLICITUD_TUTOR',
    });
    expect(await fila(b, id)).toMatchObject({
      estado: 'PROGRAMADA',
      canceladaEn: null,
      version: 2,
    });
  });

  it('Reasigna al veterinario activo sin mover el inicio y conserva ambos nombres en el historial', async () => {
    const id = await reservar('10:00');
    await horarios.sincronizarVeterinarios(a, [OTRO_VETERINARIO], ahora);
    expect(await horarios.obtenerAgenda(a, VET_M0.veterinarioId)).toMatchObject({
      activoEnM0: false,
    });

    await caso.reprogramar(id, {
      ...mover,
      inicio: iso('10:00'),
      veterinarioId: OTRO_VETERINARIO.veterinarioId,
    });

    expect(await fila(a, id)).toMatchObject({
      inicio: fechaCita('10:00'),
      veterinarioId: OTRO_VETERINARIO.veterinarioId,
      veterinarioNombre: OTRO_VETERINARIO.nombre,
      version: 2,
    });
    await expect(caso.cambios(id)).resolves.toEqual({
      items: [
        expect.objectContaining({
          tipo: 'REPROGRAMACION',
          veterinarioAnterior: { veterinarioId: VET_M0.veterinarioId, nombre: VET_M0.nombre },
          veterinarioNuevo: {
            veterinarioId: OTRO_VETERINARIO.veterinarioId,
            nombre: OTRO_VETERINARIO.nombre,
          },
        }),
      ],
    });
  });

  it('Cancelar permite insertar otra cita del mismo veterinario y mascota en el mismo espacio', async () => {
    const id = await reservar('10:00');
    await caso.cancelar(id, { version: 1, motivo: 'SOLICITUD_TUTOR' });

    const reemplazo = await reservar('10:00');

    expect(reemplazo).not.toBe(id);
    expect(await fila(a, id)).toMatchObject({ estado: 'CANCELADA' });
    expect(await fila(a, reemplazo)).toMatchObject({
      estado: 'PROGRAMADA',
      inicio: fechaCita('10:00'),
      fin: fechaCita('10:30'),
      veterinarioId: VET_M0.veterinarioId,
      mascotaId: MASCOTA_ID,
    });
  });

  it('Los CHECK de cita_cambio exigen motivo, observación de OTRO y ambos inicios', async () => {
    const id = await reservar('10:00');
    const inicioAnterior = fechaCita('10:00');
    const inicioNuevo = fechaCita('11:00');
    const cambiosInvalidos = [
      ['cita_cambio_cancelacion_con_motivo', 'CANCELACION', null, null, null],
      ['cita_cambio_otro_con_observacion', 'CANCELACION', 'OTRO', null, null],
      ['cita_cambio_reprogramacion_con_horas', 'REPROGRAMACION', null, null, inicioNuevo],
      ['cita_cambio_reprogramacion_con_horas', 'REPROGRAMACION', null, inicioAnterior, null],
    ] as const;
    for (const [restriccion, tipo, motivo, anterior, nuevo] of cambiosInvalidos) {
      await expect(prisma.$executeRaw`
        INSERT INTO cita_cambio (
          clinica_id, id, cita_id, tipo, motivo, observacion, inicio_anterior, inicio_nuevo, registrado_en
        ) VALUES (
          ${a}::uuid, ${randomUUID()}::uuid, ${id}::uuid, ${tipo}, ${motivo}, NULL,
          ${anterior}, ${nuevo}, ${ahora}
        )
      `).rejects.toMatchObject({
        code: 'P2010',
        meta: { code: '23514', message: expect.stringContaining(restriccion) },
      });
    }
  });

  it('Dos cambios simultáneos en la misma cita dan exactamente un VERSION_EN_CONFLICTO', async () => {
    const id = await reservar('10:00');
    resultado(
      await Promise.allSettled([
        caso.reprogramar(id, mover),
        caso.cancelar(id, { version: 1, motivo: 'SOLICITUD_TUTOR' }),
      ]),
      'VERSION_EN_CONFLICTO',
    );
    expect((await fila(a, id)).version).toBe(2);
    expect(await historial.listarCambios(a, id)).toHaveLength(1);
  }, 15_000);

  it.each([
    ['veterinario', VET_M0, OTRA_MASCOTA_ID, 'HORARIO_OCUPADO'],
    ['mascota', OTRO_VETERINARIO, MASCOTA_ID, 'MASCOTA_CON_CITA_EN_ESE_HORARIO'],
  ] as const)(
    'Dos citas que compiten por %s terminan sin cruces ni interbloqueos',
    async (_recurso, vet, mascotaId, codigo) => {
      const primera = await reservar('10:00');
      const segunda = await reservar('10:30', vet, mascotaId);
      resultado(
        await Promise.allSettled([
          caso.reprogramar(primera, mover),
          caso.reprogramar(segunda, mover),
        ]),
        codigo,
      );
      const filas = await prisma.cita.findMany({
        where: { clinicaId: a },
        orderBy: { inicio: 'asc' },
      });
      expect(filas).toHaveLength(2);
      expect(filas.map((cita) => cita.version)).toEqual([1, 2]);
      expect(filas[0].fin.getTime()).toBeLessThanOrEqual(filas[1].inicio.getTime());
      expect(await prisma.citaCambio.count({ where: { clinicaId: a } })).toBe(1);
    },
    15_000,
  );

  it('El UPDATE real traduce ambas exclusiones PostgreSQL y conserva la cita original', async () => {
    const id = await reservar('10:00');
    await reservar('11:00', VET_M0, OTRA_MASCOTA_ID);
    await reservar('12:00', OTRO_VETERINARIO);
    for (const [hora, codigo] of [
      ['11:00', 'HORARIO_OCUPADO'],
      ['12:00', 'MASCOTA_CON_CITA_EN_ESE_HORARIO'],
    ]) {
      await expect(
        transaccion.ejecutar(async (tx) => {
          await historial.bloquear(a, id, tx);
          await historial.actualizar(
            a,
            id,
            1,
            {
              estado: 'PROGRAMADA',
              inicio: fechaCita(hora),
              fin: fechaCita(hora === '11:00' ? '11:30' : '12:30'),
              veterinario: VET_M0,
              usuarioId: USUARIO_1,
              ahora,
            },
            tx,
          );
        }),
      ).rejects.toMatchObject({ codigo });
    }
    expect(await fila(a, id)).toMatchObject({ version: 1, inicio: fechaCita('10:00') });
  });

  it('Si falla el historial se revierte el UPDATE, y si falla la lectura final se revierten ambos', async () => {
    const id = await reservar('10:00');
    const registrar = historial.registrar.bind(historial);
    jest
      .spyOn(historial, 'registrar')
      .mockImplementationOnce((cambio, tx) =>
        registrar({ ...cambio, tipo: 'INVALIDO' } as unknown as CambioCita, tx),
      );
    await expect(caso.reprogramar(id, mover)).rejects.toThrow();
    expect(await fila(a, id)).toMatchObject({
      version: 1,
      inicio: fechaCita('10:00'),
      agendadaEn: antes,
    });
    expect(await historial.listarCambios(a, id)).toEqual([]);

    jest
      .spyOn(citas, 'obtenerDetalleAgenda')
      .mockRejectedValueOnce(new Error('Fallo al leer el detalle'));
    await expect(caso.reprogramar(id, mover)).rejects.toThrow('Fallo al leer el detalle');
    expect(await fila(a, id)).toMatchObject({
      version: 1,
      inicio: fechaCita('10:00'),
      agendadaEn: antes,
    });
    expect(await historial.listarCambios(a, id)).toEqual([]);
  });
});
