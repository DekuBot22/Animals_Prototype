// Feature M2-011
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as esperar } from 'node:timers/promises';
import { connect, type ChannelModel, type ConfirmChannel, type ConsumeMessage } from 'amqplib';
import { CancelarCitasDeMascotaInactivaService } from '../../../src/application/services/citas/cancelar-citas-de-mascota-inactiva.service';
import { ReprogramarOCancelarCitaService } from '../../../src/application/services/citas/reprogramar-o-cancelar-cita.service';
import { ProcesarEventoService } from '../../../src/application/services/procesar-evento.service';
import { ProgramarAvisoDeProximaVacunaService } from '../../../src/application/services/recordatorios/programar-aviso-de-proxima-vacuna.service';
import { citaProgramada, citaUrgente } from '../../../src/domain/model/citas/cita';
import type { ContextoPeticionPort } from '../../../src/domain/ports/out/contexto-peticion.port';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { MascotaInactivadaConsumer } from '../../../src/infrastructure/adapters/in/messaging/citas/mascota-inactivada.consumer';
import { VacunaAplicadaConsumer } from '../../../src/infrastructure/adapters/in/messaging/recordatorios/vacuna-aplicada.consumer';
import {
  ConexionRabbit,
  fabricaAmqpReal,
} from '../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { PublicadorRabbit } from '../../../src/infrastructure/adapters/out/messaging/publicador-rabbit';
import { nombresDeCola } from '../../../src/infrastructure/adapters/out/messaging/topologia';
import { bloqueosAgendaPrisma } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-bloqueos-agenda';
import { PrismaCitaCambioRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita-cambio.repository';
import { PrismaCitaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita.repository';
import { PrismaMascotaInactivadaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-mascota-inactivada.repository';
import { esErrorPermanentePrisma } from '../../../src/infrastructure/adapters/out/persistence/clasificacion-errores-prisma';
import { EventoProcesadoRepository } from '../../../src/infrastructure/adapters/out/persistence/evento-procesado.repository';
import { PrismaHorariosRepository } from '../../../src/infrastructure/adapters/out/persistence/horarios/prisma-horarios.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { PrismaAvisoVacunaRepository } from '../../../src/infrastructure/adapters/out/persistence/recordatorios/prisma-aviso-vacuna.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { barrera, esperarBloqueo, pidDe } from '../../support/bloqueos-postgres';
import { fechaCita, OTRO_VETERINARIO } from '../../support/citas';
import { FRANJA, VET_M0 } from '../../support/horarios';
import { TEST_DATABASE_URL, TEST_RABBITMQ_URL } from '../../support/integracion';
import {
  ejemploMascotaInactivada as ejemplo,
  type SobreMascotaInactivada,
} from '../../support/mascota-inactivada';
import { FICHA_PACIENTE, SERVICIO_AGENDA, SERVICIO_ID } from '../../support/pacientes';
import { SEDE_1, SEDE_2, USUARIO_1 } from '../../support/tokens';
import {
  ejemploVacunaAplicada as ejemploVacuna,
  type SobreVacunaAplicada,
} from '../../support/vacuna-aplicada';

const colas = nombresDeCola('agenda.mascota-inactivada');
const colasVacuna = nombresDeCola('agenda.vacuna-aplicada');
const ahora = fechaCita('09:00');
const zonaHoraria = ejemplo.zonaHoraria;
const describirIntegracion = TEST_DATABASE_URL && TEST_RABBITMQ_URL ? describe : describe.skip;
type Entregas = jest.SpyInstance<Promise<void>, [ConfirmChannel, ConsumeMessage | null]>;

async function hasta(condicion: () => boolean, limiteMs = 5_000) {
  const limite = performance.now() + limiteMs;
  while (!condicion()) {
    if (performance.now() >= limite) throw new Error('RabbitMQ no entregó el aviso a tiempo.');
    await esperar(20);
  }
}

describirIntegracion('M2-011 con PostgreSQL y RabbitMQ', () => {
  let prisma: PrismaService;
  let transaccion: TransaccionPrisma;
  let inbox: EventoProcesadoRepository;
  let acceso: PrismaMascotaInactivadaRepository;
  let citas: PrismaCitaRepository;
  let cambios: PrismaCitaCambioRepository;
  let conexion: ConexionRabbit;
  let admin: ChannelModel;
  let canal: ConfirmChannel;
  let publicador: PublicadorRabbit;
  let consumidor: MascotaInactivadaConsumer;
  let consumidorVacuna: VacunaAplicadaConsumer;
  let entregas: Entregas;
  let entregasVacuna: Entregas;
  let clinicaId: string;
  let otraClinicaId: string;
  let mascotaId: string;
  const eventos = new Set<string>();

  beforeAll(async () => {
    const entorno = {
      databaseUrl: TEST_DATABASE_URL,
      rabbitmqUrl: TEST_RABBITMQ_URL,
      puerto: 3002,
      corsOrigenes: [],
      clientes: [],
    };
    const filtro = jest.replaceProperty(process, 'env', {
      ...process.env,
      VERIFICAR_FILTRO_CLINICA: 'true',
    });
    try {
      prisma = new PrismaService(entorno);
    } finally {
      filtro.restore();
    }
    await prisma.$connect();
    transaccion = new TransaccionPrisma(prisma);
    inbox = new EventoProcesadoRepository(prisma);
    acceso = new PrismaMascotaInactivadaRepository();
    citas = new PrismaCitaRepository(prisma);
    cambios = new PrismaCitaCambioRepository(prisma);
    conexion = new ConexionRabbit(entorno, fabricaAmqpReal);
    const procesador = new ProcesarEventoService(transaccion, inbox, {
      esErrorPermanente: esErrorPermanentePrisma,
    });
    const contexto = new ContextoPeticionService();
    consumidor = new MascotaInactivadaConsumer(
      conexion,
      procesador,
      contexto,
      new CancelarCitasDeMascotaInactivaService(acceso, cambios, bloqueosAgendaPrisma, () => ahora),
    );
    consumidorVacuna = new VacunaAplicadaConsumer(
      conexion,
      procesador,
      contexto,
      new ProgramarAvisoDeProximaVacunaService(
        new PrismaAvisoVacunaRepository(),
        () => ahora,
        bloqueosAgendaPrisma,
        acceso,
      ),
    );
    publicador = new PublicadorRabbit(conexion);
    conexion.onModuleInit();
    await hasta(() => conexion.estaConectada());
    admin = await connect(TEST_RABBITMQ_URL);
    canal = await admin.createConfirmChannel();
    await consumidor.onModuleInit();
    await consumidorVacuna.onModuleInit();
  }, 15_000);

  beforeEach(async () => {
    clinicaId = randomUUID();
    otraClinicaId = randomUUID();
    mascotaId = randomUUID();
    eventos.clear();
    for (const cola of [...Object.values(colas), ...Object.values(colasVacuna)])
      await canal.purgeQueue(cola);
    entregas = jest.spyOn(consumidor, 'manejarMensaje');
    entregasVacuna = jest.spyOn(consumidorVacuna, 'manejarMensaje');
  });

  afterEach(async () => {
    await Promise.allSettled([
      ...(entregas?.mock.results.map(({ value }) => value) ?? []),
      ...(entregasVacuna?.mock.results.map(({ value }) => value) ?? []),
    ]);
    jest.restoreAllMocks();
    if (!clinicaId) return;
    const where = { clinicaId: { in: [clinicaId, otraClinicaId] } };
    await prisma.citaCambio.deleteMany({ where });
    await prisma.cita.deleteMany({ where });
    await prisma.avisoVacuna.deleteMany({ where });
    await prisma.hospitalizacion.deleteMany({ where });
    await prisma.mascotaInactivada.deleteMany({ where });
    await prisma.horarioFranja.deleteMany({ where });
    await prisma.veterinarioAgenda.deleteMany({ where });
    await prisma.eventoProcesado.deleteMany({ where: { eventoId: { in: [...eventos] } } });
  });

  afterAll(async () => {
    await conexion?.onModuleDestroy();
    await canal?.close();
    await admin?.close();
    await prisma?.$disconnect();
  });

  function evento(datos: Partial<SobreMascotaInactivada['datos']> = {}): SobreMascotaInactivada {
    const eventoId = randomUUID();
    eventos.add(eventoId);
    return { ...ejemplo, eventoId, clinicaId, datos: { ...ejemplo.datos, mascotaId, ...datos } };
  }

  function eventoVacuna(clinica = clinicaId): SobreVacunaAplicada {
    const eventoId = randomUUID();
    eventos.add(eventoId);
    return {
      ...ejemploVacuna,
      eventoId,
      clinicaId: clinica,
      datos: {
        ...ejemploVacuna.datos,
        aplicacionId: randomUUID(),
        mascota: { ...ejemploVacuna.datos.mascota, mascotaId },
      },
    };
  }

  function publicar(sobre: SobreMascotaInactivada | SobreVacunaAplicada) {
    const ruta =
      sobre.tipoEvento === 'MASCOTA_INACTIVADA'
        ? 'pacientes.mascota.inactivada'
        : 'pacientes.vacuna.aplicada';
    return publicador.publicar(ruta, sobre);
  }

  async function entrega(spy: Entregas, eventoId: string, numero = 1) {
    const indices = () =>
      spy.mock.calls.flatMap(([, msg], i) => (msg?.properties.messageId === eventoId ? [i] : []));
    await hasta(() => indices().length >= numero);
    await spy.mock.results[indices()[numero - 1]].value;
  }

  function registro(eventoId: string) {
    return prisma.eventoProcesado.findUnique({ where: { eventoId } });
  }

  async function procesar(sobre: SobreMascotaInactivada, numero = 1) {
    await publicar(sobre);
    await verificarProcesado(sobre, entregas, colas.principal, numero);
  }

  async function verificarProcesado(
    sobre: SobreMascotaInactivada | SobreVacunaAplicada,
    spy: Entregas,
    cola: string,
    numero = 1,
  ) {
    await entrega(spy, sobre.eventoId, numero);
    const fila = await registro(sobre.eventoId);
    expect(fila).toMatchObject({ estado: 'PROCESADO', cola });
  }

  function constancia() {
    return prisma.mascotaInactivada.findUniqueOrThrow({
      where: { clinicaId_mascotaId_motivo: { clinicaId, mascotaId, motivo: 'FALLECIMIENTO' } },
    });
  }

  function guardarCita(
    estado = 'PROGRAMADA',
    inicio = fechaCita('10:00'),
    clinica = clinicaId,
    mascota = mascotaId,
    sedeId = SEDE_1,
    veterinario = VET_M0,
  ) {
    return transaccion
      .ejecutar((tx) =>
        citas.insertar(
          citaProgramada(
            {
              clinicaId: clinica,
              sedeId,
              usuarioId: USUARIO_1,
              zonaHoraria,
              agendadaEn: ahora,
              ficha: {
                ...FICHA_PACIENTE,
                mascota: { ...FICHA_PACIENTE.mascota, mascotaId: mascota },
              },
            },
            inicio,
            veterinario,
            { ...SERVICIO_AGENDA, servicioId: SERVICIO_ID },
          ),
          tx,
        ),
      )
      .then((id) =>
        prisma.cita.update({
          where: { clinicaId_id: { clinicaId: clinica, id } },
          data: { estado, actualizadoEn: new Date('2026-12-01T00:00:00Z'), version: 3 },
        }),
      );
  }

  function citaGuardada(id: string, clinica = clinicaId) {
    return prisma.cita.findUniqueOrThrow({ where: { clinicaId_id: { clinicaId: clinica, id } } });
  }

  async function verificarCancelacion(id: string) {
    expect(await citaGuardada(id)).toMatchObject({
      estado: 'CANCELADA',
      motivoCancelacion: 'MASCOTA_INACTIVADA',
      canceladaEn: ahora,
      actualizadoEn: ahora,
      actualizadoPor: USUARIO_1,
      version: 4,
    });
    expect(await cambios.listarCambios(clinicaId, id)).toEqual([
      {
        cambioId: expect.any(String),
        tipo: 'CANCELACION',
        motivo: 'MASCOTA_INACTIVADA',
        inicioAnterior: null,
        inicioNuevo: null,
        veterinarioAnterior: null,
        veterinarioNuevo: null,
        registradoPor: null,
        registradoEn: ahora,
        observacion: null,
      },
    ]);
    expect(await prisma.citaCambio.findFirst({ where: { clinicaId, citaId: id } })).toMatchObject({
      registradoPor: null,
      registradoPorNombre: null,
    });
  }

  function guardarAviso(
    estado: string,
    dosisCodigo = 'RABIA',
    clinica = clinicaId,
    mascota = mascotaId,
  ) {
    const { datos } = ejemploVacuna;
    return prisma.avisoVacuna.create({
      data: {
        clinicaId: clinica,
        sedeId: datos.sedeId,
        aplicacionId: randomUUID(),
        aplicadaEn: new Date('2026-12-01T15:00:00Z'),
        mascotaId: mascota,
        mascotaNombre: datos.mascota.nombre,
        tutorId: datos.tutor.tutorId,
        tutorNombre: datos.tutor.nombre,
        aceptaRecordatorios: estado !== 'SIN_AUTORIZACION',
        contactoActualizadoEn: new Date('2026-12-01T15:00:00Z'),
        vacunaNombre: datos.vacuna.nombre,
        dosisCodigo,
        dosisNombre: datos.vacuna.dosisNombre,
        proximaDosisFecha: new Date('2027-12-01T00:00:00Z'),
        fechaEnvio: new Date('2027-11-24T00:00:00Z'),
        zonaHoraria,
        estado,
        actualizadoEn: new Date('2026-12-01T15:00:00Z'),
      },
    });
  }

  function avisoGuardado(id: string, clinica = clinicaId) {
    return prisma.avisoVacuna.findUniqueOrThrow({
      where: { clinicaId_id: { clinicaId: clinica, id } },
    });
  }

  function hospitalizar(
    requiereAlta: boolean | null = null,
    clinica = clinicaId,
    mascota = mascotaId,
    estado = 'ACTIVA',
  ) {
    const { tutor } = FICHA_PACIENTE;
    return prisma.hospitalizacion.create({
      data: {
        clinicaId: clinica,
        id: randomUUID(),
        mascotaId: mascota,
        sedeId: SEDE_1,
        mascotaNombre: 'Luna',
        especieNombre: 'Canino',
        alertas: [],
        tutorId: tutor.tutorId,
        tutorNombre: tutor.nombre,
        tutorTipoDocumento: 'CC',
        tutorNumeroDocumento: '1234',
        veterinarioId: VET_M0.veterinarioId,
        veterinarioNombre: VET_M0.nombre,
        motivo: 'Observación',
        infeccioso: false,
        ingresoEn: fechaCita('08:00'),
        estado,
        requiereAlta,
        motivoRequiereAlta: requiereAlta ? 'FALLECIMIENTO' : null,
        creadoPor: USUARIO_1,
        actualizadoPor: USUARIO_1,
        actualizadoEn: fechaCita('08:00'),
      },
    });
  }

  function hospitalizacionGuardada(id: string, clinica = clinicaId) {
    return prisma.hospitalizacion.findUniqueOrThrow({
      where: { clinicaId_id: { clinicaId: clinica, id } },
    });
  }

  function pidAlReclamar(eventoId: string) {
    const reclamado = barrera<number>();
    const reclamar = inbox.reclamar.bind(inbox);
    jest.spyOn(inbox, 'reclamar').mockImplementation(async (sobre, cola, tx) => {
      const resultado = await reclamar(sobre, cola, tx);
      if (sobre.eventoId === eventoId) reclamado.liberar(await pidDe(tx));
      return resultado;
    });
    return reclamado.continuar;
  }

  it('Citas futuras: cancela dos citas en sedes distintas y también una cita pasada', async () => {
    const primera = await guardarCita();
    const segunda = await guardarCita(
      'PROGRAMADA',
      fechaCita('11:00'),
      clinicaId,
      mascotaId,
      SEDE_2,
    );
    const pasada = await guardarCita('PROGRAMADA', new Date('2026-12-03T15:00:00Z'));
    await procesar(evento());
    for (const cita of [primera, segunda, pasada]) await verificarCancelacion(cita.id);
  });

  it('Cita en sala: cancela y registra el cambio del sistema', async () => {
    const cita = await guardarCita('EN_SALA');
    await procesar(evento());
    await verificarCancelacion(cita.id);
  });

  it('Urgencia en sala: cancela y registra el cambio del sistema (FR-002)', async () => {
    const urgencia = citaUrgente(
      {
        clinicaId,
        sedeId: SEDE_1,
        usuarioId: USUARIO_1,
        zonaHoraria,
        agendadaEn: ahora,
        ficha: { ...FICHA_PACIENTE, mascota: { ...FICHA_PACIENTE.mascota, mascotaId } },
        motivo: 'Urgencia',
      },
      null,
    );
    const id = await transaccion.ejecutar((tx) => citas.insertar(urgencia, tx));
    expect(await citaGuardada(id)).toMatchObject({ tipo: 'URGENCIA', estado: 'EN_SALA' });
    await prisma.cita.update({
      where: { clinicaId_id: { clinicaId, id } },
      data: { version: 3 },
    });
    await procesar(evento());
    await verificarCancelacion(id);
  });

  it.each(['EN_ATENCION', 'ATENDIDA', 'NO_ASISTIO', 'CANCELADA'])(
    'Conserva una cita %s y su historial',
    async (estado) => {
      const cita = await guardarCita(estado);
      await procesar(evento());
      expect(await citaGuardada(cita.id)).toEqual(cita);
      expect(await cambios.listarCambios(clinicaId, cita.id)).toEqual([]);
    },
  );

  it.each([
    ['Avisos', 'PROGRAMADO'],
    ['Aviso sin autorización', 'SIN_AUTORIZACION'],
  ])('%s: cancela el pendiente y conserva los demás estados', async (_caso, estado) => {
    const pendiente = await guardarAviso(estado);
    const previos = await Promise.all(
      ['ENVIADO', 'NO_ENVIADO', 'REEMPLAZADO', 'CANCELADO'].map((estadoAnterior) =>
        guardarAviso(estadoAnterior),
      ),
    );
    await procesar(evento());
    expect(await avisoGuardado(pendiente.id)).toMatchObject({
      estado: 'CANCELADO',
      actualizadoEn: ahora,
    });
    for (const previo of previos) expect(await avisoGuardado(previo.id)).toEqual(previo);
  });

  it.each([null, false])(
    'Hospitalizada: marca requiere alta desde %s y deja el alta al veterinario',
    async (requiereAlta) => {
      const activa = await hospitalizar(requiereAlta);
      const cerrada = await hospitalizar(null, clinicaId, mascotaId, 'CERRADA');
      await procesar(evento());
      expect(await hospitalizacionGuardada(activa.id)).toEqual({
        ...activa,
        requiereAlta: true,
        motivoRequiereAlta: 'FALLECIMIENTO',
        version: 2,
        actualizadoEn: ahora,
      });
      expect(await hospitalizacionGuardada(cerrada.id)).toEqual(cerrada);
    },
  );

  it('Conserva una hospitalización activa que ya requiere alta', async () => {
    const activa = await hospitalizar(true);
    await procesar(evento());
    expect(await hospitalizacionGuardada(activa.id)).toEqual(activa);
  });

  it('Aislamiento entre clínicas y mascotas en citas, avisos, hospitalización y constancia', async () => {
    const otraMascota = randomUUID();
    const objetivo = await guardarCita();
    const citaOtraClinica = await guardarCita('PROGRAMADA', fechaCita('10:00'), otraClinicaId);
    const citaOtraMascota = await guardarCita(
      'PROGRAMADA',
      fechaCita('10:00'),
      clinicaId,
      otraMascota,
      SEDE_1,
      OTRO_VETERINARIO,
    );
    const avisoOtraClinica = await guardarAviso('PROGRAMADO', 'RABIA', otraClinicaId);
    const avisoOtraMascota = await guardarAviso('PROGRAMADO', 'RABIA', clinicaId, otraMascota);
    const estanciaOtraClinica = await hospitalizar(null, otraClinicaId);
    const estanciaOtraMascota = await hospitalizar(null, clinicaId, otraMascota);
    await procesar(evento());
    await verificarCancelacion(objetivo.id);
    expect(await citaGuardada(citaOtraClinica.id, otraClinicaId)).toEqual(citaOtraClinica);
    expect(await citaGuardada(citaOtraMascota.id)).toEqual(citaOtraMascota);
    expect(await avisoGuardado(avisoOtraClinica.id, otraClinicaId)).toEqual(avisoOtraClinica);
    expect(await avisoGuardado(avisoOtraMascota.id)).toEqual(avisoOtraMascota);
    expect(await hospitalizacionGuardada(estanciaOtraClinica.id, otraClinicaId)).toEqual(
      estanciaOtraClinica,
    );
    expect(await hospitalizacionGuardada(estanciaOtraMascota.id)).toEqual(estanciaOtraMascota);
    const vacunaOtraClinica = eventoVacuna(otraClinicaId);
    await publicar(vacunaOtraClinica);
    await verificarProcesado(vacunaOtraClinica, entregasVacuna, colasVacuna.principal);
    expect(
      await prisma.avisoVacuna.findFirst({
        where: { clinicaId: otraClinicaId, aplicacionId: vacunaOtraClinica.datos.aplicacionId },
      }),
    ).toMatchObject({ estado: 'PROGRAMADO' });
  });

  it('Reenvío: conserva el historial y la primera constancia con el mismo y con otro eventoId', async () => {
    const cita = await guardarCita();
    const estancia = await hospitalizar();
    const aviso = await guardarAviso('PROGRAMADO');
    const primero = evento();
    await procesar(primero);
    const original = await constancia();
    const inboxOriginal = await registro(primero.eventoId);
    expect(original).toEqual({
      clinicaId,
      mascotaId,
      motivo: 'FALLECIMIENTO',
      fecha: new Date('2026-12-04T00:00:00Z'),
      registradaEn: new Date('2026-12-05T14:00:00Z'),
      eventoId: primero.eventoId,
      procesadoEn: ahora,
    });
    const pendienteEntreEntregas = await guardarCita('PROGRAMADA', fechaCita('11:00'));
    await procesar(primero, 2);
    expect(await registro(primero.eventoId)).toEqual(inboxOriginal);
    expect(await citaGuardada(pendienteEntreEntregas.id)).toEqual(pendienteEntreEntregas);
    await procesar(evento({ fecha: '2026-12-03', registradaEn: '2026-12-06T12:00:00Z' }));
    await verificarCancelacion(cita.id);
    await verificarCancelacion(pendienteEntreEntregas.id);
    expect(await hospitalizacionGuardada(estancia.id)).toMatchObject({ version: 2 });
    expect(await avisoGuardado(aviso.id)).toMatchObject({
      estado: 'CANCELADO',
      actualizadoEn: ahora,
    });
    expect(await constancia()).toEqual(original);
  });

  it('Una mascota sin registros se procesa y deja constancia', async () => {
    const sobre = evento();
    await procesar(sobre);
    expect(await constancia()).toMatchObject({ eventoId: sobre.eventoId });
  });

  it('Vacuna tardía: registra PROCESADO y reemplaza los pendientes, sin crear aviso', async () => {
    await procesar(evento());
    const pendiente = await guardarAviso('SIN_AUTORIZACION');
    const vacuna = eventoVacuna();
    await publicar(vacuna);
    await verificarProcesado(vacuna, entregasVacuna, colasVacuna.principal);
    expect(await prisma.avisoVacuna.findMany({ where: { clinicaId, mascotaId } })).toEqual([
      { ...pendiente, estado: 'REEMPLAZADO', actualizadoEn: expect.any(Date) },
    ]);
  });

  it('Vacuna e inactivación simultáneas: la vacuna espera el bloqueo y no deja pendientes', async () => {
    const fallecimiento = evento();
    const vacuna = eventoVacuna();
    const pidVacuna = pidAlReclamar(vacuna.eventoId);
    const constanciaEscrita = barrera<number>();
    const confirmarInactivacion = barrera();
    const registrar = acceso.registrar.bind(acceso);
    jest.spyOn(acceso, 'registrar').mockImplementation(async (...args) => {
      await registrar(...args);
      constanciaEscrita.liberar(await pidDe(args[2]));
      await confirmarInactivacion.continuar;
    });

    try {
      await publicar(fallecimiento);
      const pidInactivacion = await constanciaEscrita.continuar;
      await publicar(vacuna);
      expect(await esperarBloqueo(prisma, await pidVacuna, pidInactivacion)).toBe('advisory');
    } finally {
      confirmarInactivacion.liberar();
    }

    await verificarProcesado(fallecimiento, entregas, colas.principal);
    await verificarProcesado(vacuna, entregasVacuna, colasVacuna.principal);
    expect(await prisma.avisoVacuna.count({ where: { clinicaId, mascotaId } })).toBe(0);
  }, 15_000);

  it('Reprogramación e inactivación simultáneas: ambas terminan y la cita queda CANCELADA', async () => {
    const cita = await guardarCita();
    const horarios = new PrismaHorariosRepository(prisma);
    await horarios.reemplazarFranjas(clinicaId, VET_M0, [FRANJA], 0, ahora);
    const contexto: ContextoPeticionPort = {
      clinicaId: () => clinicaId,
      obtener: () => ({
        clinicaId,
        roles: ['ADMIN_CLINICA'],
        usuarioId: USUARIO_1,
        sedeActiva: SEDE_1,
        sedes: [SEDE_1],
        zonaHoraria,
        correlacionId: randomUUID(),
      }),
      obtenerOpcional: () => undefined,
    };
    const reprogramador = new ReprogramarOCancelarCitaService(
      contexto,
      citas,
      cambios,
      horarios,
      transaccion,
      () => ahora,
    );
    const fallecimiento = evento();
    const pidInactivacion = pidAlReclamar(fallecimiento.eventoId);
    const citaBloqueada = barrera<number>();
    const continuarReprogramacion = barrera();
    const bloquear = cambios.bloquear.bind(cambios);
    jest.spyOn(cambios, 'bloquear').mockImplementation(async (...args) => {
      const bloqueada = await bloquear(...args);
      citaBloqueada.liberar(await pidDe(args[2]));
      await continuarReprogramacion.continuar;
      return bloqueada;
    });
    const reprogramacion = reprogramador.reprogramar(cita.id, {
      version: 3,
      inicio: '2026-12-21T11:00:00-05:00',
    });
    const resultado = Promise.allSettled([reprogramacion]);
    try {
      const pidReprogramacion = await citaBloqueada.continuar;
      await publicar(fallecimiento);
      expect(['transactionid', 'tuple']).toContain(
        await esperarBloqueo(prisma, await pidInactivacion, pidReprogramacion),
      );
    } finally {
      continuarReprogramacion.liberar();
      await resultado;
    }

    await expect(reprogramacion).resolves.toMatchObject({ estado: 'PROGRAMADA' });
    await verificarProcesado(fallecimiento, entregas, colas.principal);
    expect(await citaGuardada(cita.id)).toMatchObject({
      estado: 'CANCELADA',
      version: 5,
      inicio: fechaCita('11:00'),
    });
    const historial = await cambios.listarCambios(clinicaId, cita.id);
    expect(historial.map(({ tipo }) => tipo).sort()).toEqual(['CANCELACION', 'REPROGRAMACION']);
  }, 15_000);

  it('Ante un error transitorio revierte el inbox y los efectos y publica un reintento', async () => {
    const cita = await guardarCita();
    const sobre = evento();
    jest
      .spyOn(acceso, 'cancelarAvisos')
      .mockRejectedValueOnce(new Error('Fallo transitorio de prueba'));
    await publicar(sobre);
    await entrega(entregas, sobre.eventoId);
    expect(await registro(sobre.eventoId)).toBeNull();
    expect(await prisma.mascotaInactivada.count({ where: { clinicaId } })).toBe(0);
    expect(await citaGuardada(cita.id)).toEqual(cita);
    expect(await cambios.listarCambios(clinicaId, cita.id)).toEqual([]);
    expect((await canal.checkQueue(colas.reintento)).messageCount).toBe(1);
  });

  it('NFR-001: desde la publicación hasta la cancelación persistida en menos de 5 s', async () => {
    const cita = await guardarCita();
    const sobre = evento();
    const inicio = performance.now();
    await procesar(sobre);
    await verificarCancelacion(cita.id);
    expect(performance.now() - inicio).toBeLessThan(5_000);
  });
});
