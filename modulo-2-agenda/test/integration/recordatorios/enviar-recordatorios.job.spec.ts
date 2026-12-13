// Feature M2-017
import type { Cita, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as esperar } from 'node:timers/promises';
import { EnviarRecordatoriosService } from '../../../src/application/services/recordatorios/enviar-recordatorios.service';
import type { TipoRecordatorio } from '../../../src/domain/model/recordatorios/elegibilidad-recordatorio';
import type { MensajeRecordatorio } from '../../../src/domain/model/recordatorios/mensaje-recordatorio';
import { EnviarRecordatoriosJob } from '../../../src/infrastructure/adapters/in/scheduler/recordatorios/enviar-recordatorios.job';
import { SmtpCanalMensajeria } from '../../../src/infrastructure/adapters/out/correo/smtp-canal-mensajeria';
import { PrismaCitaCambioRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita-cambio.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { PrismaEnvioRecordatorioRepository } from '../../../src/infrastructure/adapters/out/persistence/recordatorios/prisma-envio-recordatorio.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { configurarRecordatorios } from '../../../src/infrastructure/config/entorno';
import { barrera } from '../../support/bloqueos-postgres';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

const smtpUrl = process.env.TEST_SMTP_URL;
const mailpitUrl = process.env.TEST_MAILPIT_URL ?? 'http://localhost:8025';
const zonaHoraria = 'America/Bogota';
const fechaDePrueba = new Date('2026-12-12T15:00:00Z');
const destinatario = () => `${randomUUID()}@example.test`;
const enviarSimulado = () =>
  jest.fn<Promise<void>, [MensajeRecordatorio]>().mockResolvedValue(undefined);
const smtp = () => SmtpCanalMensajeria.con(configurarRecordatorios({ SMTP_URL: smtpUrl }));

describeConBaseDeDatos('M2-017: envío de recordatorios con PostgreSQL', () => {
  let prisma: PrismaService;
  let acceso: PrismaEnvioRecordatorioRepository;
  let servicio: EnviarRecordatoriosService;
  let enviar: ReturnType<typeof enviarSimulado>;
  let ahora: Date;
  let clinicaId: string;
  let otraClinicaId: string;
  let sedeId: string;

  beforeAll(async () => {
    const filtro = jest.replaceProperty(process, 'env', {
      ...process.env,
      VERIFICAR_FILTRO_CLINICA: 'true',
    });
    try {
      prisma = new PrismaService({
        databaseUrl: TEST_DATABASE_URL,
        rabbitmqUrl: '',
        puerto: 3002,
        corsOrigenes: [],
        clientes: [],
      });
    } finally {
      filtro.restore();
    }
    await prisma.$connect();
  });

  beforeEach(() => {
    ahora = fechaDePrueba;
    clinicaId = randomUUID();
    otraClinicaId = randomUUID();
    sedeId = randomUUID();
    acceso = new PrismaEnvioRecordatorioRepository(prisma);
    enviar = enviarSimulado();
    servicio = new EnviarRecordatoriosService(acceso, { enviar }, () => ahora);
  });

  afterEach(async () => {
    const where = { clinicaId: { in: [clinicaId, otraClinicaId] } };
    await prisma.envioRecordatorio.deleteMany({ where });
    await prisma.cita.deleteMany({ where });
    await prisma.avisoVacuna.deleteMany({ where });
    await prisma.mascotaInactivada.deleteMany({ where });
    await prisma.datosSede.deleteMany({ where });
    await prisma.datosClinica.deleteMany({ where });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  function crearCita(datos: Partial<Prisma.CitaUncheckedCreateInput> = {}) {
    const inicio = datos.inicio instanceof Date ? datos.inicio : new Date('2026-12-13T15:00:00Z');
    return prisma.cita.create({
      data: {
        id: randomUUID(),
        clinicaId,
        sedeId,
        tipo: 'PROGRAMADA',
        estado: 'PROGRAMADA',
        mascotaId: randomUUID(),
        mascotaNombre: 'Luna',
        especieNombre: 'Canina',
        alertas: ['DIAGNOSTICO_CENTINELA'],
        tutorId: randomUUID(),
        tutorNombre: 'Ana',
        tutorEmail: destinatario(),
        aceptaRecordatorios: true,
        veterinarioId: randomUUID(),
        veterinarioNombre: 'Paula',
        servicioId: randomUUID(),
        servicioCodigo: 'CONSULTA',
        servicioNombre: 'Consulta',
        inicio,
        fin: new Date(inicio.getTime() + 30 * 60_000),
        duracionMin: 30,
        zonaHoraria,
        agendadaEn: new Date('2026-12-10T15:00:00Z'),
        motivo: 'MOTIVO_CENTINELA',
        notas: 'NOTAS_CENTINELA',
        creadoPor: randomUUID(),
        actualizadoPor: randomUUID(),
        ...datos,
      },
    });
  }

  function crearAviso(datos: Partial<Prisma.AvisoVacunaUncheckedCreateInput> = {}) {
    return prisma.avisoVacuna.create({
      data: {
        clinicaId,
        sedeId,
        mascotaId: randomUUID(),
        mascotaNombre: 'Luna',
        aplicacionId: randomUUID(),
        aplicadaEn: new Date('2026-11-01T15:00:00Z'),
        tutorId: randomUUID(),
        tutorNombre: 'Ana',
        tutorEmail: destinatario(),
        aceptaRecordatorios: true,
        contactoActualizadoEn: new Date('2026-11-01T15:00:00Z'),
        vacunaNombre: 'Rabia',
        dosisCodigo: 'RABIA',
        dosisNombre: 'DOSIS_CENTINELA',
        proximaDosisFecha: new Date('2026-12-19T00:00:00Z'),
        fechaEnvio: new Date('2026-12-12T00:00:00Z'),
        estado: 'PROGRAMADO',
        zonaHoraria,
        ...datos,
      },
    });
  }

  async function crearCopias(nombreComercial = 'Clínica Norte', clinica = clinicaId) {
    await prisma.datosClinica.create({
      data: { clinicaId: clinica, nombreComercial, zonaHoraria, sincronizadoEn: ahora },
    });
    await prisma.datosSede.create({
      data: {
        clinicaId: clinica,
        sedeId,
        nombre: `Sede de ${nombreComercial}`,
        direccion: 'Calle 10',
        telefono: '6011234567',
        activa: true,
        sincronizadoEn: ahora,
      },
    });
  }

  function filas(clinica = clinicaId) {
    return prisma.envioRecordatorio.findMany({
      where: { clinicaId: clinica },
      orderBy: { programadoPara: 'asc' },
    });
  }

  function leerAviso(id: string) {
    return prisma.avisoVacuna.findUniqueOrThrow({ where: { clinicaId_id: { clinicaId, id } } });
  }

  async function registrarFallecimiento(mascotaId: string) {
    await prisma.mascotaInactivada.create({
      data: {
        clinicaId,
        mascotaId,
        motivo: 'FALLECIMIENTO',
        fecha: new Date('2026-12-12T00:00:00Z'),
        registradaEn: ahora,
        procesadoEn: ahora,
        eventoId: randomUUID(),
      },
    });
  }

  async function cancelarCita(cita: Cita) {
    const cambios = new PrismaCitaCambioRepository(prisma);
    await new TransaccionPrisma(prisma).ejecutar(async (tx) => {
      await cambios.bloquear(clinicaId, cita.id, tx);
      await cambios.actualizar(
        clinicaId,
        cita.id,
        cita.version,
        { estado: 'CANCELADA', motivo: 'SOLICITUD_TUTOR', usuarioId: cita.creadoPor, ahora },
        tx,
      );
    });
  }

  async function reprogramarCita(cita: Cita, inicio: Date) {
    const cambios = new PrismaCitaCambioRepository(prisma);
    await new TransaccionPrisma(prisma).ejecutar(async (tx) => {
      await cambios.bloquear(clinicaId, cita.id, tx);
      if (!cita.veterinarioId || !cita.duracionMin) {
        throw new Error('La cita de prueba requiere veterinario y duración.');
      }
      await cambios.actualizar(
        clinicaId,
        cita.id,
        cita.version,
        {
          estado: 'PROGRAMADA',
          inicio,
          fin: new Date(inicio.getTime() + cita.duracionMin * 60_000),
          veterinario: { veterinarioId: cita.veterinarioId, nombre: 'Paula' },
          usuarioId: cita.creadoPor,
          ahora,
        },
        tx,
      );
    });
  }

  function despuesDeListar(tipo: TipoRecordatorio, id: string, cambiarOrigen: () => Promise<void>) {
    const listar = acceso.listar.bind(acceso);
    return jest.spyOn(acceso, 'listar').mockImplementation(async (tipoListado, ...args) => {
      const lote = await listar(tipoListado, ...args);
      if (tipoListado === tipo) {
        expect(lote).toContainEqual(expect.objectContaining({ referenciaId: id }));
        await cambiarOrigen();
      }
      return lote;
    });
  }

  it('Recordatorio: envía el contenido exacto y omite motivo, notas y alertas', async () => {
    const { id, tutorEmail, inicio } = await crearCita();
    await crearCopias();
    await new EnviarRecordatoriosJob(servicio).ejecutar();
    await servicio.ejecutar();
    expect(enviar.mock.calls).toEqual([
      [
        {
          destino: tutorEmail,
          asunto: 'Recordatorio de la cita de Luna',
          texto: [
            'Recordatorio de Clínica Norte.',
            '',
            'Mascota: Luna',
            'Fecha y hora local: 13 de diciembre de 2026, 10:00',
            'Servicio: Consulta',
            'Veterinario: Paula',
            'Sede: Sede de Clínica Norte',
            'Dirección: Calle 10',
          ].join('\n'),
        },
      ],
    ]);
    expect(await filas()).toMatchObject([
      {
        tipo: 'CITA',
        referenciaId: id,
        estado: 'ENVIADO',
        destino: tutorEmail,
        canal: 'EMAIL',
        programadoPara: inicio,
        intentos: 0,
        enviadoEn: ahora,
      },
    ]);
  });

  it.each([null, ''])(
    'Sin correo en cita (%p): guarda una sola fila SIN_CANAL',
    async (tutorEmail) => {
      await crearCita({ tutorEmail });
      await servicio.ejecutar();
      await servicio.ejecutar();
      expect(enviar).not.toHaveBeenCalled();
      expect(await filas()).toMatchObject([{ estado: 'SIN_CANAL', destino: null, intentos: 0 }]);
    },
  );

  it('Sin autorización: omite la cita sin crear una fila', async () => {
    await crearCita({ aceptaRecordatorios: false });
    await servicio.ejecutar();
    expect(enviar).not.toHaveBeenCalled();
    expect(await filas()).toEqual([]);
  });

  it('Cancelada: la cancelación de M2-007 impide el recordatorio', async () => {
    const cita = await crearCita();
    await cancelarCita(cita);
    await servicio.ejecutar();
    expect(enviar).not.toHaveBeenCalled();
    expect(await filas()).toEqual([]);
  });

  it('Agendada sobre la hora: solo manda en el borde exacto de 3 horas', async () => {
    const inicio = new Date('2026-12-12T16:00:00Z');
    await crearCita({ inicio, agendadaEn: new Date('2026-12-12T13:00:00.001Z') });
    const exacta = await crearCita({ inicio, agendadaEn: new Date('2026-12-12T13:00:00Z') });
    await servicio.ejecutar();
    expect(enviar.mock.calls.map(([mensaje]) => mensaje.destino)).toEqual([exacta.tutorEmail]);
    expect(await filas()).toMatchObject([{ referenciaId: exacta.id }]);
  });

  it('Horario permitido: omite las 21:00 locales y envía desde las 08:00 en Bogotá', async () => {
    await crearCita({ inicio: new Date('2026-12-14T02:00:00Z') });
    ahora = new Date('2026-12-13T02:00:00Z');
    await servicio.ejecutar();
    expect(enviar).not.toHaveBeenCalled();
    expect(await filas()).toEqual([]);
    ahora = new Date('2026-12-13T12:59:59Z');
    await servicio.ejecutar();
    expect(enviar).not.toHaveBeenCalled();
    ahora = new Date('2026-12-13T13:00:00Z');
    await servicio.ejecutar();
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['07:59:59', '2026-12-12T22:59:59Z', false],
    ['08:00', '2026-12-12T23:00:00Z', true],
    ['19:59:59', '2026-12-13T10:59:59Z', true],
    ['20:00', '2026-12-13T11:00:00Z', false],
  ])('Horario permitido en Tokio a las %s para cita y aviso', async (_hora, instante, envia) => {
    ahora = new Date(instante);
    const cita = await crearCita({
      zonaHoraria: 'Asia/Tokyo',
      inicio: new Date('2026-12-13T20:00:00Z'),
    });
    const aviso = await crearAviso({
      zonaHoraria: 'Asia/Tokyo',
      fechaEnvio: new Date('2026-12-13T00:00:00Z'),
    });

    await servicio.ejecutar();

    expect(enviar.mock.calls.map(([mensaje]) => mensaje.destino)).toEqual(
      envia ? [cita.tutorEmail, aviso.tutorEmail] : [],
    );
    expect(await filas()).toMatchObject(
      envia
        ? [
            {
              referenciaId: aviso.id,
              estado: 'ENVIADO',
              programadoPara: new Date('2026-12-12T15:00:00Z'),
            },
            { referenciaId: cita.id, estado: 'ENVIADO', programadoPara: cita.inicio },
          ]
        : [],
    );
  });

  it('aísla la primera cita con zona inválida y envía la cita y el aviso válidos', async () => {
    await crearCita({
      id: '00000000-0000-4000-8000-000000000001',
      zonaHoraria: 'Zona/QueNoExiste',
    });
    const cita = await crearCita({ id: '00000000-0000-4000-8000-000000000002' });
    const aviso = await crearAviso();

    await expect(servicio.ejecutar()).resolves.toEqual({
      mensajesFallidos: 1,
      primerError: 'RangeError',
    });
    expect(enviar.mock.calls.map(([mensaje]) => mensaje.destino)).toEqual([
      cita.tutorEmail,
      aviso.tutorEmail,
    ]);
    expect(await filas()).toMatchObject([
      { referenciaId: aviso.id, estado: 'ENVIADO' },
      { referenciaId: cita.id, estado: 'ENVIADO' },
    ]);
  });

  it('aísla el aviso con zona inválida durante la selección de avisos', async () => {
    await crearAviso({ zonaHoraria: 'Zona/QueNoExiste' });
    const aviso = await crearAviso();

    await expect(servicio.ejecutar()).resolves.toEqual({
      mensajesFallidos: 1,
      primerError: 'RangeError',
    });
    expect(enviar.mock.calls.map(([mensaje]) => mensaje.destino)).toEqual([aviso.tutorEmail]);
    expect(await filas()).toMatchObject([{ referenciaId: aviso.id, estado: 'ENVIADO' }]);
  });

  it('incluye el borde exacto de 24 horas y excluye el inicio de la cita', async () => {
    const exacta = await crearCita();
    await crearCita({ inicio: new Date('2026-12-13T15:00:00.001Z') });
    await crearCita({ inicio: ahora });
    await servicio.ejecutar();
    expect(enviar.mock.calls.map(([mensaje]) => mensaje.destino)).toEqual([exacta.tutorEmail]);
  });

  it('excluye las 20:00 locales tanto para cita como para vacuna', async () => {
    ahora = new Date('2026-12-13T01:00:00Z');
    await crearCita();
    await crearAviso();
    await servicio.ejecutar();
    expect(enviar).not.toHaveBeenCalled();
    expect(await filas()).toEqual([]);
  });

  it('Aviso: a las 08:00 locales envía el texto y registra la medianoche de Bogotá', async () => {
    ahora = new Date('2026-12-12T13:00:00Z');
    const aviso = await crearAviso();
    await crearCopias();
    await servicio.ejecutar();
    expect(enviar).toHaveBeenCalledWith({
      destino: aviso.tutorEmail,
      asunto: 'Próxima vacuna de Luna',
      texto: [
        'Recordatorio de Clínica Norte.',
        '',
        'Mascota: Luna',
        'Vacuna: Rabia',
        'Fecha sugerida: 19 de diciembre de 2026',
        'Sede: Sede de Clínica Norte',
        'Dirección: Calle 10',
        'Teléfono de la sede: 6011234567',
      ].join('\n'),
    });
    expect(await filas()).toMatchObject([
      {
        tipo: 'VACUNA',
        referenciaId: aviso.id,
        canal: 'EMAIL',
        estado: 'ENVIADO',
        programadoPara: new Date('2026-12-12T05:00:00Z'),
      },
    ]);
    expect(await leerAviso(aviso.id)).toMatchObject({ estado: 'ENVIADO' });
  });

  it('Falla: registra hasta cuatro fallos y deja el aviso NO_ENVIADO', async () => {
    const aviso = await crearAviso();
    enviar.mockRejectedValue(
      Object.assign(new Error(`smtp://clave@${'a'.repeat(550)}.test`), {
        code: 'EAUTH',
        responseCode: 535,
      }),
    );
    for (let intento = 1; intento <= 4; intento++) {
      await servicio.ejecutar();
      expect(enviar).toHaveBeenCalledTimes(intento);
      expect(await filas()).toMatchObject([
        {
          intentos: intento,
          estado: intento === 4 ? 'FALLIDO' : 'PENDIENTE',
          ultimoError: 'Falló el envío de correo (EAUTH, SMTP 535).',
        },
      ]);
      expect(await leerAviso(aviso.id)).toMatchObject({
        estado: intento === 4 ? 'NO_ENVIADO' : 'PROGRAMADO',
      });
      ahora = new Date(ahora.getTime() + 15 * 60_000);
    }
    await servicio.ejecutar();
    expect(enviar).toHaveBeenCalledTimes(4);
  });

  it('Falla en cita: llega a FALLIDO con cuatro intentos y omite la quinta corrida', async () => {
    const cita = await crearCita();
    enviar.mockRejectedValue(new Error('Desconexión'));
    for (let intento = 1; intento <= 4; intento++) {
      await servicio.ejecutar();
      expect(enviar).toHaveBeenCalledTimes(intento);
      expect(await filas()).toMatchObject([
        {
          referenciaId: cita.id,
          intentos: intento,
          estado: intento === 4 ? 'FALLIDO' : 'PENDIENTE',
        },
      ]);
      ahora = new Date(ahora.getTime() + 15 * 60_000);
    }
    await servicio.ejecutar();
    expect(enviar).toHaveBeenCalledTimes(4);
    expect(await filas()).toMatchObject([{ intentos: 4, estado: 'FALLIDO' }]);
  });

  it('Sin correo en vacuna: guarda SIN_CANAL y cambia a NO_ENVIADO', async () => {
    const aviso = await crearAviso({ tutorEmail: ' ' });
    await servicio.ejecutar();
    await servicio.ejecutar();
    expect(enviar).not.toHaveBeenCalled();
    expect(await filas()).toMatchObject([{ estado: 'SIN_CANAL', destino: null }]);
    expect(await leerAviso(aviso.id)).toMatchObject({ estado: 'NO_ENVIADO' });
  });

  it('Aviso muy atrasado: vence al día 31 de noche y todavía envía al día 30', async () => {
    ahora = new Date('2026-12-12T10:00:00Z');
    const viejo = await crearAviso({ fechaEnvio: new Date('2026-11-11T00:00:00Z') });
    const justo = await crearAviso({ fechaEnvio: new Date('2026-11-12T00:00:00Z') });
    await servicio.ejecutar();
    expect(enviar).not.toHaveBeenCalled();
    expect(await leerAviso(viejo.id)).toMatchObject({ estado: 'NO_ENVIADO' });
    expect(await leerAviso(justo.id)).toMatchObject({ estado: 'PROGRAMADO' });
    ahora = new Date('2026-12-12T13:00:00Z');
    await servicio.ejecutar();
    expect(enviar.mock.calls.map(([mensaje]) => mensaje.destino)).toEqual([justo.tutorEmail]);
    expect(await filas()).toMatchObject([{ referenciaId: justo.id }]);
  });

  it('Reprogramada: M2-007 cambia agendada_en y sale un correo con la hora nueva', async () => {
    const cita = await crearCita();
    await servicio.ejecutar();
    const inicio = new Date('2026-12-14T19:00:00Z');
    await reprogramarCita(cita, inicio);
    expect(
      await prisma.cita.findUnique({
        where: { clinicaId_id: { clinicaId, id: cita.id } },
      }),
    ).toMatchObject({ agendadaEn: ahora, inicio });
    await servicio.ejecutar();
    expect(enviar).toHaveBeenCalledTimes(1);
    ahora = new Date('2026-12-13T19:00:00Z');
    await servicio.ejecutar();
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(enviar.mock.calls[0][0].texto).toContain('13 de diciembre de 2026, 10:00');
    expect(enviar.mock.calls[1][0].texto).toContain('14 de diciembre de 2026, 14:00');
    expect(await filas()).toMatchObject([
      { programadoPara: cita.inicio, estado: 'ENVIADO' },
      { programadoPara: inicio, estado: 'ENVIADO' },
    ]);
  });

  it('no reintenta los PENDIENTE de citas canceladas, empezadas o reprogramadas', async () => {
    const cancelada = await crearCita();
    const empezada = await crearCita({ inicio: new Date('2026-12-12T16:00:00Z') });
    const movida = await crearCita();
    enviar.mockRejectedValue(new Error('Desconexión'));
    await servicio.ejecutar();
    expect(enviar).toHaveBeenCalledTimes(3);
    await prisma.cita.update({
      where: { clinicaId_id: { clinicaId, id: cancelada.id } },
      data: { estado: 'CANCELADA' },
    });
    await prisma.cita.update({
      where: { clinicaId_id: { clinicaId, id: movida.id } },
      data: { inicio: new Date('2026-12-15T16:00:00Z'), fin: new Date('2026-12-15T16:30:00Z') },
    });
    ahora = empezada.inicio;
    await servicio.ejecutar();
    expect(enviar).toHaveBeenCalledTimes(3);
    expect((await filas()).map(({ estado, intentos }) => [estado, intentos])).toEqual(
      Array.from({ length: 3 }, () => ['PENDIENTE', 1]),
    );
  });

  it('mascota fallecida: omite la cita y el aviso aún vigentes (M2-011 SC-001)', async () => {
    const { mascotaId } = await crearCita();
    await crearAviso({ mascotaId });
    await registrarFallecimiento(mascotaId);
    await servicio.ejecutar();
    expect(enviar).not.toHaveBeenCalled();
    expect(await filas()).toEqual([]);
  });

  it('omite la cita cancelada por M2-007 entre la lectura y el envío', async () => {
    const cita = await crearCita();
    despuesDeListar('CITA', cita.id, () => cancelarCita(cita));

    await expect(servicio.ejecutar()).resolves.toEqual({ mensajesFallidos: 0 });
    expect(enviar).not.toHaveBeenCalled();
    expect(await filas()).toEqual([]);
  });

  it.each(['CITA', 'VACUNA'] as const)(
    'omite %s si registra el fallecimiento entre la lectura y el envío',
    async (tipo) => {
      const origen = tipo === 'CITA' ? await crearCita() : await crearAviso();
      despuesDeListar(tipo, origen.id, () => registrarFallecimiento(origen.mascotaId));

      await expect(servicio.ejecutar()).resolves.toEqual({ mensajesFallidos: 0 });
      expect(enviar).not.toHaveBeenCalled();
      expect(await filas()).toEqual([]);
    },
  );

  it('omite la clave vieja si M2-007 reprograma la cita entre la lectura y el envío', async () => {
    const cita = await crearCita();
    const inicio = new Date('2026-12-13T14:00:00Z');
    despuesDeListar('CITA', cita.id, () => reprogramarCita(cita, inicio));

    await expect(servicio.ejecutar()).resolves.toEqual({ mensajesFallidos: 0 });
    expect(enviar).not.toHaveBeenCalled();
    expect(await filas()).toEqual([]);
  });

  it('omite los avisos SIN_AUTORIZACION y CANCELADO (M2-016 T023)', async () => {
    await crearAviso({ estado: 'SIN_AUTORIZACION', aceptaRecordatorios: false });
    await crearAviso({ estado: 'CANCELADO' });
    await servicio.ejecutar();
    expect(enviar).not.toHaveBeenCalled();
    expect(await filas()).toEqual([]);
  });

  it.each(['CITA', 'VACUNA'] as const)(
    'omite %s si el retiro de autorización se confirma entre la selección y el envío',
    async (tipo) => {
      const origen = tipo === 'CITA' ? await crearCita() : await crearAviso();
      const seleccionada = barrera();
      const continuar = barrera();
      const listar = acceso.listar.bind(acceso);
      jest.spyOn(acceso, 'listar').mockImplementation(async (tipoListado, ...args) => {
        const candidatos = await listar(tipoListado, ...args);
        if (tipoListado === tipo) {
          seleccionada.liberar();
          await continuar.continuar;
        }
        return candidatos;
      });
      const corrida = servicio.ejecutar();
      try {
        await Promise.race([seleccionada.continuar, corrida]);
        const where = { clinicaId_id: { clinicaId, id: origen.id } };
        if (tipo === 'CITA') {
          await prisma.cita.update({ where, data: { aceptaRecordatorios: false } });
        } else {
          await prisma.avisoVacuna.update({
            where,
            data: { aceptaRecordatorios: false, estado: 'SIN_AUTORIZACION' },
          });
        }
      } finally {
        continuar.liberar();
        await corrida;
      }
      expect(enviar).not.toHaveBeenCalled();
      expect(await filas()).toEqual([]);
    },
  );

  it('aísla clínica, sede, envío y mascota con los mismos UUID en ambas clínicas', async () => {
    const cita = await crearCita();
    const aviso = await crearAviso({ mascotaId: cita.mascotaId });
    const otraCita = await crearCita({
      clinicaId: otraClinicaId,
      id: cita.id,
      mascotaId: cita.mascotaId,
    });
    const otroAviso = await crearAviso({
      clinicaId: otraClinicaId,
      id: aviso.id,
      mascotaId: cita.mascotaId,
    });
    await crearCopias();
    await crearCopias('Clínica Sur', otraClinicaId);
    await servicio.ejecutar();
    expect(await filas()).toHaveLength(2);
    expect(await filas(otraClinicaId)).toHaveLength(2);
    for (const registro of [otraCita, otroAviso]) {
      expect(enviar).toHaveBeenCalledWith(
        expect.objectContaining({
          destino: registro.tutorEmail,
          texto: expect.stringContaining('Sede: Sede de Clínica Sur'),
        }),
      );
    }

    await registrarFallecimiento(cita.mascotaId);
    await crearCita({ inicio: new Date('2026-12-13T14:00:00Z'), mascotaId: cita.mascotaId });
    await crearAviso({ mascotaId: cita.mascotaId, dosisCodigo: 'OTRA' });
    await crearCita({
      clinicaId: otraClinicaId,
      inicio: new Date('2026-12-13T14:00:00Z'),
      mascotaId: cita.mascotaId,
    });
    await crearAviso({ clinicaId: otraClinicaId, mascotaId: cita.mascotaId, dosisCodigo: 'OTRA' });
    await servicio.ejecutar();
    expect(enviar).toHaveBeenCalledTimes(6);
    expect(await filas()).toHaveLength(2);
    expect(await filas(otraClinicaId)).toHaveLength(4);
  });

  it('usa el nombre comercial actualizado de M2-001 y el texto por defecto sin copia', async () => {
    await crearCita();
    await servicio.ejecutar();
    expect(enviar.mock.calls[0][0].texto).toContain('su clínica veterinaria');
    await crearCopias();
    await crearCita();
    await servicio.ejecutar();
    expect(enviar.mock.calls[1][0].texto).toContain('Clínica Norte');
    await prisma.datosClinica.update({
      where: { clinicaId },
      data: { nombreComercial: 'Clínica Renovada' },
    });
    await crearCita();
    await servicio.ejecutar();
    expect(enviar.mock.calls[2][0].texto).toContain('Clínica Renovada');
  });

  it('dos instancias simultáneas toman una sola vez un envío PENDIENTE con canal lento', async () => {
    const cita = await crearCita();
    await prisma.envioRecordatorio.create({
      data: { clinicaId, tipo: 'CITA', referenciaId: cita.id, programadoPara: cita.inicio },
    });
    const enCanal = barrera();
    const entregar = barrera();
    enviar.mockImplementationOnce(async () => {
      enCanal.liberar();
      await entregar.continuar;
    });
    const primera = servicio.ejecutar();
    try {
      await Promise.race([enCanal.continuar, primera]);
      const segunda = new EnviarRecordatoriosService(
        new PrismaEnvioRecordatorioRepository(prisma),
        { enviar },
        () => ahora,
      );
      await segunda.ejecutar();
      expect(enviar).toHaveBeenCalledTimes(1);
    } finally {
      entregar.liberar();
      await primera;
    }
    expect(await filas()).toMatchObject([{ estado: 'ENVIADO' }]);
  });

  it('dos instancias simultáneas comparten la primera inserción por la clave única', async () => {
    const destino = destinatario();
    await crearCita({ tutorEmail: destino });
    const enCanal = barrera();
    const entregar = barrera();
    const canalReal = smtpUrl ? smtp() : undefined;
    enviar.mockImplementation(async (mensaje) => {
      await canalReal?.enviar(mensaje);
    });
    enviar.mockImplementationOnce(async (mensaje) => {
      enCanal.liberar();
      await entregar.continuar;
      await canalReal?.enviar(mensaje);
    });
    const otroAcceso = new PrismaEnvioRecordatorioRepository(prisma);
    const primera = servicio.ejecutar();
    let segunda: ReturnType<typeof servicio.ejecutar> | undefined;
    try {
      await Promise.race([enCanal.continuar, primera]);
      segunda = new EnviarRecordatoriosService(otroAcceso, { enviar }, () => ahora).ejecutar();
      await expect(Promise.race([esperarChoqueDeInsercion(), segunda])).resolves.toBe(true);
    } finally {
      entregar.liberar();
      await Promise.all([primera, segunda]);
    }
    await expect(primera).resolves.toEqual({ mensajesFallidos: 0 });
    await expect(segunda).resolves.toEqual({ mensajesFallidos: 0 });
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(await filas()).toMatchObject([{ estado: 'ENVIADO' }]);
    if (smtpUrl) await correoDe(destino);
  }, 15_000);

  async function esperarChoqueDeInsercion(): Promise<boolean> {
    const limite = performance.now() + 3_000;
    while (performance.now() < limite) {
      const [fila] = await prisma.$queryRaw<{ esperando: boolean }[]>`
        SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
            AND wait_event = 'transactionid' AND query LIKE '%INSERT INTO envio_recordatorio%'
        ) AS esperando
      `;
      if (fila.esperando) return true;
      await esperar(20);
    }
    return false;
  }

  it('pagina más de 100 candidatos sin volver a intentar los anteriores en la misma corrida', async () => {
    for (let i = 0; i < 101; i++) await crearAviso();
    enviar.mockRejectedValue(new Error('Desconexión'));
    await servicio.ejecutar();
    expect(enviar).toHaveBeenCalledTimes(101);
    const registros = await filas();
    expect(registros).toHaveLength(101);
    expect(
      registros.every(({ intentos, estado }) => intentos === 1 && estado === 'PENDIENTE'),
    ).toBe(true);
  }, 15_000);

  async function correoDe(destino: string) {
    const url = new URL('/api/v1/search', mailpitUrl);
    url.searchParams.set('query', `to:${destino}`);
    const respuesta = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    expect(respuesta.status).toBe(200);
    const { messages } = (await respuesta.json()) as { messages: Array<{ ID: string }> };
    expect(messages).toHaveLength(1);
    const detalle = await fetch(new URL(`/api/v1/message/${messages[0].ID}`, mailpitUrl), {
      signal: AbortSignal.timeout(5_000),
    });
    expect(detalle.status).toBe(200);
    return (await detalle.json()) as {
      Subject: string;
      Text: string;
      HTML: string;
      From: { Address: string };
      To: Array<{ Address: string }>;
    };
  }

  (smtpUrl ? describe : describe.skip)('SMTP real y Mailpit', () => {
    it.each(['CITA', 'VACUNA'] as const)(
      'entrega un solo correo de %s con dos corridas',
      async (tipo) => {
        const destino = destinatario();
        if (tipo === 'CITA') await crearCita({ tutorEmail: destino });
        else await crearAviso({ tutorEmail: destino });
        await crearCopias();
        const proceso = new EnviarRecordatoriosService(acceso, smtp(), () => ahora);
        await proceso.ejecutar();
        await proceso.ejecutar();
        const mensaje = await correoDe(destino);
        expect(mensaje.To.map(({ Address }) => Address)).toEqual([destino]);
        expect(mensaje.From.Address).toBe('agenda@example.test');
        expect(mensaje.HTML).toBe('');
        expect(mensaje.Subject).toBe(
          tipo === 'CITA' ? 'Recordatorio de la cita de Luna' : 'Próxima vacuna de Luna',
        );
        const campos =
          tipo === 'CITA'
            ? [
                'Fecha y hora local: 13 de diciembre de 2026, 10:00',
                'Servicio: Consulta',
                'Veterinario: Paula',
              ]
            : ['Vacuna: Rabia', 'Fecha sugerida: 19 de diciembre de 2026'];
        expect(mensaje.Text.replace(/\r\n/g, '\n').trimEnd()).toBe(
          [
            'Recordatorio de Clínica Norte.',
            '',
            'Mascota: Luna',
            ...campos,
            'Sede: Sede de Clínica Norte',
            'Dirección: Calle 10',
            ...(tipo === 'VACUNA' ? ['Teléfono de la sede: 6011234567'] : []),
          ].join('\n'),
        );
        expect(await filas()).toMatchObject([{ canal: 'EMAIL', estado: 'ENVIADO' }]);
      },
    );
  });
});
