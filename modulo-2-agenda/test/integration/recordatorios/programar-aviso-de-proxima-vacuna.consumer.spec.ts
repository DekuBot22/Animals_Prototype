// Feature M2-016
// Feature M2-011
import { connect, type ChannelModel, type ConfirmChannel } from 'amqplib';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as esperar } from 'node:timers/promises';
import { ProcesarEventoService } from '../../../src/application/services/procesar-evento.service';
import { ProgramarAvisoDeProximaVacunaService } from '../../../src/application/services/recordatorios/programar-aviso-de-proxima-vacuna.service';
import { ESTADOS_AVISO_PENDIENTE } from '../../../src/domain/model/recordatorios/aviso-vacuna';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { VacunaAplicadaConsumer } from '../../../src/infrastructure/adapters/in/messaging/recordatorios/vacuna-aplicada.consumer';
import {
  ConexionRabbit,
  fabricaAmqpReal,
} from '../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { PublicadorRabbit } from '../../../src/infrastructure/adapters/out/messaging/publicador-rabbit';
import { nombresDeCola } from '../../../src/infrastructure/adapters/out/messaging/topologia';
import { esErrorPermanentePrisma } from '../../../src/infrastructure/adapters/out/persistence/clasificacion-errores-prisma';
import { bloqueosAgendaPrisma } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-bloqueos-agenda';
import { PrismaMascotaInactivadaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-mascota-inactivada.repository';
import { barrera, esperarBloqueo, pidDe } from '../../support/bloqueos-postgres';
import { EventoProcesadoRepository } from '../../../src/infrastructure/adapters/out/persistence/evento-procesado.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { PrismaAvisoVacunaRepository } from '../../../src/infrastructure/adapters/out/persistence/recordatorios/prisma-aviso-vacuna.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { TEST_DATABASE_URL, TEST_RABBITMQ_URL } from '../../support/integracion';
import {
  ejemploVacunaAplicada as ejemplo,
  type SobreVacunaAplicada,
} from '../../support/vacuna-aplicada';

const colas = nombresDeCola('agenda.vacuna-aplicada');
const routingKey = 'pacientes.vacuna.aplicada';
const ahora = new Date('2026-12-03T02:00:00Z');
const describirIntegracion = TEST_DATABASE_URL && TEST_RABBITMQ_URL ? describe : describe.skip;

async function hasta(condicion: () => boolean, limiteMs = 5_000): Promise<void> {
  const limite = performance.now() + limiteMs;
  while (!condicion()) {
    if (performance.now() >= limite) throw new Error('RabbitMQ no entregó el aviso a tiempo.');
    await esperar(20);
  }
}

describirIntegracion('M2-016: PostgreSQL y RabbitMQ reales', () => {
  let prisma: PrismaService;
  let conexion: ConexionRabbit;
  let admin: ChannelModel;
  let canal: ConfirmChannel;
  let publicador: PublicadorRabbit;
  let acceso: PrismaAvisoVacunaRepository;
  let inbox: EventoProcesadoRepository;
  let consumidor: VacunaAplicadaConsumer;
  let entregas: jest.SpyInstance<
    ReturnType<VacunaAplicadaConsumer['manejarMensaje']>,
    Parameters<VacunaAplicadaConsumer['manejarMensaje']>
  >;
  let clinicaId: string;
  let otraClinicaId: string;
  const idsEventos = new Set<string>();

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
    acceso = new PrismaAvisoVacunaRepository();
    inbox = new EventoProcesadoRepository(prisma);
    const procesador = new ProcesarEventoService(new TransaccionPrisma(prisma), inbox, {
      esErrorPermanente: esErrorPermanentePrisma,
    });
    conexion = new ConexionRabbit(entorno, fabricaAmqpReal);
    publicador = new PublicadorRabbit(conexion);
    consumidor = new VacunaAplicadaConsumer(
      conexion,
      procesador,
      new ContextoPeticionService(),
      new ProgramarAvisoDeProximaVacunaService(
        acceso,
        () => ahora,
        bloqueosAgendaPrisma,
        new PrismaMascotaInactivadaRepository(),
      ),
    );
    conexion.onModuleInit();
    await hasta(() => conexion.estaConectada());
    admin = await connect(TEST_RABBITMQ_URL);
    canal = await admin.createConfirmChannel();
    await consumidor.onModuleInit();
  }, 15_000);

  beforeEach(async () => {
    clinicaId = randomUUID();
    otraClinicaId = randomUUID();
    idsEventos.clear();
    entregas = jest.spyOn(consumidor, 'manejarMensaje');
    for (const cola of Object.values(colas)) await canal.purgeQueue(cola);
  });

  afterEach(async () => {
    await Promise.allSettled(entregas?.mock.results.map(({ value }) => value) ?? []);
    jest.restoreAllMocks();
    if (!clinicaId) return;
    await prisma.avisoVacuna.deleteMany({
      where: { clinicaId: { in: [clinicaId, otraClinicaId] } },
    });
    await prisma.eventoProcesado.deleteMany({ where: { eventoId: { in: [...idsEventos] } } });
  });

  afterAll(async () => {
    await conexion?.onModuleDestroy();
    await canal?.close();
    await admin?.close();
    await prisma?.$disconnect();
  });

  function aviso(
    datos: Partial<SobreVacunaAplicada['datos']> = {},
    clinica = clinicaId,
  ): SobreVacunaAplicada {
    const eventoId = randomUUID();
    idsEventos.add(eventoId);
    return {
      ...ejemplo,
      eventoId,
      clinicaId: clinica,
      datos: { ...ejemplo.datos, aplicacionId: randomUUID(), ...datos },
    };
  }

  function publicar(sobre: SobreVacunaAplicada) {
    return publicador.publicar(routingKey, sobre);
  }

  async function esperarEntrega(eventoId: string, numero = 1, limiteMs = 5_000) {
    const indices = () =>
      entregas.mock.calls.flatMap(([, mensaje], indice) =>
        mensaje?.properties.messageId === eventoId ? [indice] : [],
      );
    await hasta(() => indices().length >= numero, limiteMs);
    const indice = indices()[numero - 1];
    await entregas.mock.results[indice].value;
    return entregas.mock.calls[indice][1];
  }

  function fila(sobre: SobreVacunaAplicada) {
    const { clinicaId, datos } = sobre;
    return prisma.avisoVacuna.findUniqueOrThrow({
      where: { clinicaId_aplicacionId: { clinicaId, aplicacionId: datos.aplicacionId } },
    });
  }

  function registro(eventoId: string) {
    return prisma.eventoProcesado.findUnique({ where: { eventoId } });
  }

  async function entregar(sobre: SobreVacunaAplicada, numero = 1) {
    await publicar(sobre);
    await esperarEntrega(sobre.eventoId, numero);
    expect(await registro(sobre.eventoId)).toMatchObject({
      cola: colas.principal,
      estado: 'PROCESADO',
    });
  }

  it('Programar: guarda la fecha, la vacuna y el contacto del contrato', async () => {
    const sobre = aviso();
    await entregar(sobre);
    expect(await fila(sobre)).toMatchObject({
      clinicaId,
      aplicacionId: sobre.datos.aplicacionId,
      aplicadaEn: new Date('2026-12-02T15:10:00Z'),
      sedeId: ejemplo.datos.sedeId,
      mascotaId: ejemplo.datos.mascota.mascotaId,
      mascotaNombre: 'Luna',
      tutorId: ejemplo.datos.tutor.tutorId,
      tutorNombre: 'Ana Pérez',
      tutorEmail: 'ana@example.com',
      tutorTelefono: '3001234567',
      aceptaRecordatorios: true,
      contactoActualizadoEn: new Date('2026-12-02T15:15:00Z'),
      vacunaNombre: 'Vacuna antirrábica',
      dosisCodigo: 'RABIA',
      dosisNombre: 'Rabia (refuerzo anual)',
      zonaHoraria: 'America/Bogota',
      proximaDosisFecha: new Date('2027-12-02T00:00:00Z'),
      fechaEnvio: new Date('2027-11-25T00:00:00Z'),
      estado: 'PROGRAMADO',
      creadoEn: expect.any(Date),
      actualizadoEn: expect.any(Date),
    });
  });

  it('Sin próxima dosis: la fecha nula no crea aviso', async () => {
    await entregar(aviso({ proximaDosisFecha: null }));
    expect(await prisma.avisoVacuna.count({ where: { clinicaId } })).toBe(0);
  });

  it('Sin autorización: guarda SIN_AUTORIZACION incluso si faltan correo y teléfono', async () => {
    const tutor = {
      ...ejemplo.datos.tutor,
      aceptaRecordatorios: false,
      email: null,
      telefono: null,
    };
    const sobre = aviso({ tutor });
    await entregar(sobre);
    expect(await fila(sobre)).toMatchObject({
      estado: 'SIN_AUTORIZACION',
      aceptaRecordatorios: false,
      tutorEmail: null,
      tutorTelefono: null,
    });
  });

  it('Próxima dosis muy cercana: con tres días programa para hoy en Bogotá', async () => {
    const sobre = aviso({ proximaDosisFecha: '2026-12-05' });
    await entregar(sobre);
    expect(await fila(sobre)).toMatchObject({
      fechaEnvio: new Date('2026-12-02T00:00:00Z'),
      estado: 'PROGRAMADO',
    });
  });

  it('Reemplazo: coincide por mascota y dosis, incluye SIN_AUTORIZACION y permite aplicadaEn igual', async () => {
    const tutor = { ...ejemplo.datos.tutor, aceptaRecordatorios: false };
    const anterior = aviso({ tutor });
    const otraMascota = aviso({ mascota: { ...ejemplo.datos.mascota, mascotaId: randomUUID() } });
    const otraDosis = aviso({ vacuna: { ...ejemplo.datos.vacuna, dosisCodigo: 'OTRA_DOSIS' } });
    await entregar(anterior);
    await entregar(otraMascota);
    await entregar(otraDosis);

    const nueva = aviso({ vacuna: { ...ejemplo.datos.vacuna, productoId: randomUUID() } });
    await entregar(nueva);
    expect(await fila(anterior)).toMatchObject({ estado: 'REEMPLAZADO' });
    expect(await fila(nueva)).toMatchObject({ estado: 'PROGRAMADO' });
    expect(await fila(otraMascota)).toMatchObject({ estado: 'PROGRAMADO' });
    expect(await fila(otraDosis)).toMatchObject({ estado: 'PROGRAMADO' });
  });

  it('Reemplazo sin nueva dosis: reemplaza el pendiente y conserva un aviso enviado', async () => {
    const enviado = aviso({ aplicadaEn: '2026-12-01T10:10:00-05:00' });
    await entregar(enviado);
    const { id } = await fila(enviado);
    await prisma.avisoVacuna.update({
      where: { clinicaId_id: { clinicaId, id } },
      data: { estado: 'ENVIADO' },
    });

    const anterior = aviso();
    await entregar(anterior);
    await entregar(aviso({ aplicadaEn: '2026-12-02T11:00:00-05:00', proximaDosisFecha: null }));
    expect(await fila(anterior)).toMatchObject({ estado: 'REEMPLAZADO' });
    expect(await fila(enviado)).toMatchObject({ estado: 'ENVIADO' });
    expect(await prisma.avisoVacuna.count({ where: { clinicaId } })).toBe(2);
  });

  it('Reenvío: conserva el aviso con el mismo eventoId y con otro eventoId', async () => {
    const original = aviso();
    await entregar(original);
    const guardado = await fila(original);
    const procesado = await registro(original.eventoId);

    await entregar(original, 2);
    expect(await registro(original.eventoId)).toEqual(procesado);
    expect(await fila(original)).toStrictEqual(guardado);

    const reenvio = aviso({
      aplicacionId: original.datos.aplicacionId,
      aplicadaEn: '2026-12-02T10:12:00-05:00',
      proximaDosisFecha: '2027-12-09',
      tutor: { ...original.datos.tutor, email: 'otro@example.com', telefono: '3007654321' },
    });
    await publicar(reenvio);
    // Comprobar el inbox tras la primera entrega evita esperar el reintento de RabbitMQ.
    await esperarEntrega(reenvio.eventoId);
    expect(await registro(reenvio.eventoId)).toEqual(
      expect.objectContaining({ cola: colas.principal, estado: 'PROCESADO' }),
    );
    expect(await fila(original)).toStrictEqual(guardado);
    expect(await prisma.avisoVacuna.count({ where: { clinicaId } })).toBe(1);
  });

  it('aísla las clínicas al buscar la aplicación repetida, el aviso posterior y el pendiente', async () => {
    const primera = aviso({}, otraClinicaId);
    await entregar(primera);
    const guardada = await fila(primera);
    const mismaAplicacion = aviso({
      aplicacionId: primera.datos.aplicacionId,
      aplicadaEn: '2026-12-01T10:10:00-05:00',
    });
    await entregar(mismaAplicacion);
    expect(await fila(mismaAplicacion)).toMatchObject({ estado: 'PROGRAMADO' });

    const nueva = aviso({ aplicadaEn: '2026-12-02T11:00:00-05:00' });
    await entregar(nueva);
    expect(await fila(nueva)).toMatchObject({ estado: 'PROGRAMADO' });
    expect(await fila(mismaAplicacion)).toMatchObject({ estado: 'REEMPLAZADO' });
    expect(await fila(primera)).toEqual(guardada);
  });

  it('el índice único parcial permite solo un pendiente aunque los estados sean distintos', async () => {
    const sobre = aviso();
    await entregar(sobre);
    const existente = await fila(sobre);
    const datos = {
      ...existente,
      id: existente.aplicacionId,
      aplicacionId: randomUUID(),
      estado: 'SIN_AUTORIZACION',
    };
    await expect(prisma.avisoVacuna.create({ data: datos })).rejects.toMatchObject({
      code: 'P2002',
      meta: { target: ['clinica_id', 'mascota_id', 'dosis_codigo'] },
    });
    await expect(
      prisma.avisoVacuna.create({ data: { ...datos, estado: 'REEMPLAZADO' } }),
    ).resolves.toMatchObject({ estado: 'REEMPLAZADO' });
  });

  it('dos aplicaciones simultáneas esperan el bloqueo de mascota y dejan la más reciente', async () => {
    const anterior = aviso();
    const reciente = aviso({ aplicadaEn: '2026-12-02T11:00:00-05:00' });
    const primeraInsercion = barrera<number>();
    const confirmarAnterior = barrera();
    const entregadaReciente = barrera<number>();
    const insertar = acceso.insertar.bind(acceso);
    jest.spyOn(acceso, 'insertar').mockImplementation(async (datos, tx) => {
      await insertar(datos, tx);
      if (datos.aplicacionId === anterior.datos.aplicacionId) {
        primeraInsercion.liberar(await pidDe(tx));
        await confirmarAnterior.continuar;
      }
    });
    const reclamar = inbox.reclamar.bind(inbox);
    jest.spyOn(inbox, 'reclamar').mockImplementation(async (sobre, cola, tx) => {
      const resultado = await reclamar(sobre, cola, tx);
      if (sobre.eventoId === reciente.eventoId) entregadaReciente.liberar(await pidDe(tx));
      return resultado;
    });

    try {
      await publicar(anterior);
      const pidAnterior = await primeraInsercion.continuar;
      await publicar(reciente);
      const pidReciente = await entregadaReciente.continuar;
      expect(await esperarBloqueo(prisma, pidReciente, pidAnterior)).toBe('advisory');
    } finally {
      confirmarAnterior.liberar();
    }

    await Promise.all([esperarEntrega(anterior.eventoId), esperarEntrega(reciente.eventoId)]);
    expect(await registro(anterior.eventoId)).toMatchObject({ estado: 'PROCESADO' });
    expect(await registro(reciente.eventoId)).toMatchObject({ estado: 'PROCESADO' });
    expect((await canal.checkQueue(colas.reintento)).messageCount).toBe(0);
    expect(await canal.get(colas.dlq, { noAck: true })).toBe(false);
    const pendientes = await prisma.avisoVacuna.findMany({
      where: { clinicaId, estado: { in: [...ESTADOS_AVISO_PENDIENTE] } },
    });
    expect(pendientes.map(({ aplicacionId }) => aplicacionId)).toEqual([
      reciente.datos.aplicacionId,
    ]);
    expect(await fila(anterior)).toMatchObject({ estado: 'REEMPLAZADO' });
  }, 15_000);

  it('Llegada fuera de orden: reprocesar un aviso anterior conserva el más nuevo incluso ENVIADO', async () => {
    const reciente = aviso({ aplicadaEn: '2026-12-02T11:00:00-05:00' });
    const anterior = aviso();
    await inbox.registrarEstado({
      eventoId: anterior.eventoId,
      tipoEvento: anterior.tipoEvento,
      cola: colas.principal,
      estado: 'REVISION_MANUAL',
      codigoError: 'REINTENTOS_AGOTADOS',
      motivo: 'Entrega anterior agotada',
    });
    await entregar(reciente);
    const { id } = await fila(reciente);
    const enviada = await prisma.avisoVacuna.update({
      where: { clinicaId_id: { clinicaId, id } },
      data: { estado: 'ENVIADO' },
    });

    await entregar(anterior);
    expect(await prisma.avisoVacuna.findMany({ where: { clinicaId } })).toEqual([enviada]);
  });

  it('manda el sobre sin clínica a RECHAZADO y DLQ sin reintentos', async () => {
    const sobre = aviso({ proximaDosisFecha: null });
    const { clinicaId: _omitida, ...invalido } = sobre;
    await publicador.publicar(routingKey, invalido as SobreVacunaAplicada);
    await esperarEntrega(sobre.eventoId);
    expect(await registro(sobre.eventoId)).toMatchObject({
      estado: 'RECHAZADO',
      codigoError: 'SOBRE_INVALIDO',
    });
    const dlq = await canal.get(colas.dlq, { noAck: true });
    if (dlq === false) throw new Error('Faltó el aviso en la DLQ.');
    expect(dlq.properties.messageId).toBe(sobre.eventoId);
    expect(dlq.properties.headers).toMatchObject({ 'x-estado': 'RECHAZADO' });
    expect(dlq.properties.headers).not.toHaveProperty('x-retry-count');
    expect((await canal.checkQueue(colas.reintento)).messageCount).toBe(0);
  });

  it('NFR-001: de la publicación al aviso persistido en menos de 5 s', async () => {
    const sobre = aviso();
    const inicio = performance.now();
    await entregar(sobre);
    expect(await fila(sobre)).toMatchObject({ estado: 'PROGRAMADO' });
    expect(performance.now() - inicio).toBeLessThan(5_000);
  });
});
