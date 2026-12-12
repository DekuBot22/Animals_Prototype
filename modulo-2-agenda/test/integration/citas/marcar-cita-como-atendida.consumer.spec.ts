// Feature M2-010
import { connect, type ChannelModel, type ConfirmChannel } from 'amqplib';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as esperar } from 'node:timers/promises';
import { ConsultarSalaDeEsperaService } from '../../../src/application/services/citas/consultar-sala-de-espera.service';
import { MarcarCitaComoAtendidaService } from '../../../src/application/services/citas/marcar-cita-como-atendida.service';
import { ReprogramarOCancelarCitaService } from '../../../src/application/services/citas/reprogramar-o-cancelar-cita.service';
import type { EstadoAgenda } from '../../../src/domain/model/citas/agenda';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { AtencionFinalizadaConsumer } from '../../../src/infrastructure/adapters/in/messaging/citas/atencion-finalizada.consumer';
import { ProcesadorConRevisionManual } from '../../../src/infrastructure/adapters/in/messaging/procesador-con-revision-manual';
import {
  ConexionRabbit,
  fabricaAmqpReal,
} from '../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import {
  PublicadorRabbit,
  publicarConfirmado,
} from '../../../src/infrastructure/adapters/out/messaging/publicador-rabbit';
import {
  EXCHANGE_EVENTOS,
  nombresDeCola,
} from '../../../src/infrastructure/adapters/out/messaging/topologia';
import { PrismaCitaCambioRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita-cambio.repository';
import { PrismaCitaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita.repository';
import { PrismaSalaEsperaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-sala-espera.repository';
import { esErrorPermanentePrisma } from '../../../src/infrastructure/adapters/out/persistence/clasificacion-errores-prisma';
import { EventoProcesadoRepository } from '../../../src/infrastructure/adapters/out/persistence/evento-procesado.repository';
import { PrismaHorariosRepository } from '../../../src/infrastructure/adapters/out/persistence/horarios/prisma-horarios.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { TEST_DATABASE_URL, TEST_RABBITMQ_URL } from '../../support/integracion';
import { sobreAtencionFinalizada } from '../../support/sobres';
import { SEDE_1, USUARIO_1 } from '../../support/tokens';

const colas = nombresDeCola('agenda.atencion-finalizada');
const routingKey = 'pacientes.atencion.finalizada';
const finalizadaEn = '2026-12-01T23:40:00-05:00';
const ahora = new Date('2026-12-02T06:00:00-05:00');
const inicio = new Date('2026-12-01T23:00:00-05:00');
const fin = new Date('2026-12-01T23:30:00-05:00');
const zonaHoraria = 'America/Bogota';
const autor = '7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2910';
const describirIntegracion = TEST_DATABASE_URL && TEST_RABBITMQ_URL ? describe : describe.skip;

async function hasta(condicion: () => boolean | Promise<boolean>, limiteMs = 5000): Promise<void> {
  const limite = performance.now() + limiteMs;
  while (!(await condicion())) {
    if (performance.now() >= limite)
      throw new Error('La condición de integración no se cumplió a tiempo.');
    await esperar(20);
  }
}

function pausa() {
  let entrar!: () => void;
  let liberar!: () => void;
  const retenida = new Promise<void>((resolver) => {
    entrar = resolver;
  });
  const continuar = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  return { entrar, retenida, continuar, liberar };
}

describirIntegracion('M2-010: PostgreSQL y RabbitMQ reales', () => {
  let prisma: PrismaService;
  let conexion: ConexionRabbit;
  let admin: ChannelModel;
  let canal: ConfirmChannel;
  let citas: PrismaCitaCambioRepository;
  let transaccion: TransaccionPrisma;
  let servicio: MarcarCitaComoAtendidaService;
  let consumidor: AtencionFinalizadaConsumer;
  let entregas: jest.SpyInstance<
    ReturnType<AtencionFinalizadaConsumer['manejarMensaje']>,
    Parameters<AtencionFinalizadaConsumer['manejarMensaje']>
  >;
  let a: string;
  let b: string;
  const idsEventos = new Set<string>();

  beforeAll(async () => {
    const entorno = {
      databaseUrl: TEST_DATABASE_URL,
      rabbitmqUrl: TEST_RABBITMQ_URL,
      puerto: 3002,
      corsOrigenes: [],
      clientes: [],
    };
    prisma = new PrismaService(entorno);
    await prisma.$connect();
    citas = new PrismaCitaCambioRepository(prisma);
    transaccion = new TransaccionPrisma(prisma);
    servicio = new MarcarCitaComoAtendidaService(citas, () => ahora);
    const inbox = new EventoProcesadoRepository(prisma);
    conexion = new ConexionRabbit(entorno, fabricaAmqpReal);
    consumidor = new AtencionFinalizadaConsumer(
      conexion,
      new ProcesadorConRevisionManual(transaccion, inbox, esErrorPermanentePrisma),
      new ContextoPeticionService(),
      servicio,
    );
    conexion.onModuleInit();
    await hasta(() => conexion.estaConectada());
    admin = await connect(TEST_RABBITMQ_URL);
    canal = await admin.createConfirmChannel();
    await consumidor.onModuleInit();
  }, 20_000);

  beforeEach(async () => {
    a = randomUUID();
    b = randomUUID();
    idsEventos.clear();
    entregas = jest.spyOn(consumidor, 'manejarMensaje');
    for (const cola of Object.values(colas)) await canal.purgeQueue(cola);
  });

  afterEach(async () => {
    await Promise.allSettled(entregas?.mock.results.map(({ value }) => value) ?? []);
    jest.restoreAllMocks();
    if (!prisma || !a) return;
    for (const clinicaId of [a, b]) {
      await prisma.citaCambio.deleteMany({ where: { clinicaId } });
      await prisma.cita.deleteMany({ where: { clinicaId } });
    }
    await prisma.eventoProcesado.deleteMany({ where: { eventoId: { in: [...idsEventos] } } });
  });

  afterAll(async () => {
    await conexion?.onModuleDestroy();
    await canal?.close();
    await admin?.close();
    await prisma?.$disconnect();
  });

  function sembrar(estado: EstadoAgenda, clinicaId = a, id: string = randomUUID()) {
    return prisma.cita.create({
      data: {
        clinicaId,
        id,
        estado,
        sedeId: SEDE_1,
        tipo: 'PROGRAMADA',
        inicio,
        fin,
        zonaHoraria,
        agendadaEn: inicio,
        llegadaEn: inicio,
        duracionMin: 30,
        mascotaId: '9a8b7c6d-5e4f-4a3b-2c1d-0e9f8a7b6c5d',
        mascotaNombre: 'Luna',
        especieNombre: 'Canino',
        alertas: [],
        tutorId: randomUUID(),
        tutorNombre: 'Ana',
        aceptaRecordatorios: false,
        veterinarioId: USUARIO_1,
        veterinarioNombre: 'Dra. Ana',
        servicioId: randomUUID(),
        servicioCodigo: 'CONS',
        servicioNombre: 'Consulta',
        creadoPor: USUARIO_1,
        actualizadoPor: USUARIO_1,
        atencionIniciadaEn: inicio,
        atiendeVeterinarioId: USUARIO_1,
        atiendeVeterinarioNombre: 'Dra. Ana',
        canceladaEn: estado === 'CANCELADA' ? fin : null,
        motivoCancelacion: estado === 'CANCELADA' ? 'DECISION_CLINICA' : null,
      },
    });
  }

  function fila(id: string, clinicaId = a) {
    return prisma.cita.findUniqueOrThrow({ where: { clinicaId_id: { clinicaId, id } } });
  }

  function aviso(citaId: string | null, atencionId: string = randomUUID()) {
    const sobre = sobreAtencionFinalizada({
      clinicaId: a,
      datos: {
        citaId,
        atencionId,
        finalizadaEn,
        sedeId: randomUUID(),
        veterinario: { usuarioId: autor },
        tipo: citaId === null ? 'EVOLUCION' : 'CONSULTA',
      },
    });
    idsEventos.add(sobre.eventoId);
    return { ...sobre, datos: sobre.datos as { atencionId: string } };
  }

  function publicar(sobre: ReturnType<typeof aviso>) {
    return new PublicadorRabbit(conexion).publicar(routingKey, sobre);
  }

  async function esperarEntrega(eventoId: string, numero = 1) {
    const indices = () =>
      entregas.mock.calls.flatMap(([, mensaje], indice) =>
        mensaje?.properties.messageId === eventoId ? [indice] : [],
      );
    await hasta(() => indices().length >= numero);
    await entregas.mock.results[indices()[numero - 1]].value;
  }

  function registro(eventoId: string) {
    return prisma.eventoProcesado.findUniqueOrThrow({ where: { eventoId } });
  }

  async function verificarDlq(eventoId: string, estado: string, codigoError: string) {
    expect(await registro(eventoId)).toMatchObject({ estado, codigoError });
    const mensaje = await canal.get(colas.dlq, { noAck: true });
    if (mensaje === false) throw new Error('Faltó el aviso en la DLQ.');
    expect(mensaje.properties.messageId).toBe(eventoId);
    expect(mensaje.properties.headers).toMatchObject({
      'x-estado': estado,
      'x-codigo-error': codigoError,
    });
    expect(mensaje.properties.headers).not.toHaveProperty('x-retry-count');
    expect((await canal.checkQueue(colas.reintento)).messageCount).toBe(0);
  }

  function contextoManual() {
    const datos = {
      clinicaId: a,
      usuarioId: USUARIO_1,
      nombre: 'Dra. Ana',
      roles: ['VETERINARIO', 'RECEPCIONISTA'],
      sedes: [SEDE_1],
      sedeActiva: SEDE_1,
      zonaHoraria,
      correlacionId: randomUUID(),
    };
    return { clinicaId: () => a, obtener: () => datos, obtenerOpcional: () => datos };
  }

  it('Cierre: guarda el hecho con su fecha y autor y tarda menos de 5 s (NFR-001)', async () => {
    const cita = await sembrar('EN_ATENCION');
    const sobre = aviso(cita.id);
    const salida = performance.now();
    await publicar(sobre);
    await hasta(async () => (await fila(cita.id)).estado === 'ATENDIDA');
    expect(performance.now() - salida).toBeLessThan(5000);
    await esperarEntrega(sobre.eventoId);
    expect(await fila(cita.id)).toEqual({
      ...cita,
      estado: 'ATENDIDA',
      version: 2,
      atencionId: sobre.datos.atencionId,
      atendidaEn: new Date(finalizadaEn),
      actualizadoPor: autor,
      actualizadoEn: ahora,
    });
    expect(await registro(sobre.eventoId)).toMatchObject({ estado: 'PROCESADO' });
    expect(await prisma.citaCambio.count({ where: { clinicaId: a, citaId: cita.id } })).toBe(0);
  }, 15_000);

  it('Sin cita: registra la evolución sin efecto', async () => {
    const cita = await sembrar('EN_ATENCION');
    const sobre = aviso(null);
    await publicar(sobre);
    await esperarEntrega(sobre.eventoId);
    expect(await registro(sobre.eventoId)).toMatchObject({ estado: 'PROCESADO' });
    expect(await fila(cita.id)).toEqual(cita);
  }, 15_000);

  it('Reenvío: el mismo eventoId y otro eventoId con la misma atención dejan la fila intacta', async () => {
    const cita = await sembrar('EN_ATENCION');
    const sobre = aviso(cita.id);
    await publicar(sobre);
    await esperarEntrega(sobre.eventoId);
    const aplicada = await fila(cita.id);
    expect(aplicada).toMatchObject({ estado: 'ATENDIDA', version: 2 });
    const otro = aviso(cita.id, sobre.datos.atencionId);
    await publicar(sobre);
    await publicar(otro);
    await Promise.all([esperarEntrega(sobre.eventoId, 2), esperarEntrega(otro.eventoId)]);
    expect(await fila(cita.id)).toEqual(aplicada);
    expect(await registro(otro.eventoId)).toMatchObject({ estado: 'PROCESADO' });
    expect(await registro(sobre.eventoId)).toMatchObject({ estado: 'PROCESADO' });
  }, 15_000);

  it.each([
    ['Cita cancelada', 'CANCELADA'],
    ['Cita que no asistió', 'NO_ASISTIO'],
  ] as const)(
    '%s: registra el hecho con el espacio ya ocupado',
    async (_escenario, estado) => {
      const cita = await sembrar(estado);
      const ocupante = await sembrar('PROGRAMADA');
      const sobre = aviso(cita.id);
      await publicar(sobre);
      await esperarEntrega(sobre.eventoId);
      expect(await fila(cita.id)).toEqual({
        ...cita,
        estado: 'ATENDIDA',
        version: 2,
        atencionId: sobre.datos.atencionId,
        atendidaEn: new Date(finalizadaEn),
        actualizadoPor: autor,
        actualizadoEn: ahora,
      });
      expect(await fila(ocupante.id)).toEqual(ocupante);
      expect(await registro(sobre.eventoId)).toMatchObject({ estado: 'PROCESADO' });
    },
    15_000,
  );

  it('aísla las clínicas aunque compartan el UUID de la cita', async () => {
    const cita = await sembrar('EN_ATENCION');
    const ajena = await sembrar('EN_ATENCION', b, cita.id);
    const sobre = aviso(cita.id);
    await publicar(sobre);
    await esperarEntrega(sobre.eventoId);
    expect(await fila(cita.id)).toMatchObject({ estado: 'ATENDIDA', version: 2 });
    expect(await fila(cita.id, b)).toEqual(ajena);
  }, 15_000);

  it('Cita inexistente: si solo existe en otra clínica va a revisión manual y conserva la otra cita', async () => {
    const ajena = await sembrar('EN_ATENCION', b);
    const sobre = aviso(ajena.id);
    await publicar(sobre);
    await esperarEntrega(sobre.eventoId);
    await verificarDlq(sobre.eventoId, 'REVISION_MANUAL', 'CITA_NO_ENCONTRADA');
    expect(await fila(ajena.id, b)).toEqual(ajena);
  }, 15_000);

  it('Otra atención: va a revisión manual y conserva el cierre original', async () => {
    const cita = await sembrar('EN_ATENCION');
    const sobre = aviso(cita.id);
    await publicar(sobre);
    await esperarEntrega(sobre.eventoId);
    const aplicada = await fila(cita.id);
    const otro = aviso(cita.id);
    await publicar(otro);
    await esperarEntrega(otro.eventoId);
    await verificarDlq(otro.eventoId, 'REVISION_MANUAL', 'TRANSICION_NO_PERMITIDA');
    expect(await fila(cita.id)).toEqual(aplicada);
  }, 15_000);

  it('Sobre sin clinicaId: va a RECHAZADO y a la DLQ sin reintento', async () => {
    const cita = await sembrar('EN_ATENCION');
    const { clinicaId: _omitida, ...sobre } = aviso(cita.id);
    await publicarConfirmado(
      canal,
      EXCHANGE_EVENTOS,
      routingKey,
      Buffer.from(JSON.stringify(sobre)),
      {
        messageId: sobre.eventoId,
      },
    );
    await esperarEntrega(sobre.eventoId);
    await verificarDlq(sobre.eventoId, 'RECHAZADO', 'SOBRE_INVALIDO');
    expect(await fila(cita.id)).toEqual(cita);
  }, 15_000);

  it('serializa devolver a la sala cuando la acción manual adquiere primero la fila', async () => {
    const cita = await sembrar('EN_ATENCION');
    const manual = pausa();
    const devolver = new ConsultarSalaDeEsperaService(
      contextoManual(),
      new PrismaSalaEsperaRepository(prisma),
      {
        bloquear: async (...args) => {
          const bloqueada = await citas.bloquear(...args);
          manual.entrar();
          await manual.continuar;
          return bloqueada;
        },
        actualizar: citas.actualizar.bind(citas),
      },
      transaccion,
      () => ahora,
      'https://pacientes.test',
    );
    const bloqueosAviso = jest.spyOn(citas, 'bloquear');
    const accion = devolver.devolver(cita.id, { version: 1 });
    const sobre = aviso(cita.id);
    try {
      await Promise.race([manual.retenida, accion]);
      bloqueosAviso.mockClear();
      await publicar(sobre);
      await hasta(() => bloqueosAviso.mock.calls.length === 1);
    } finally {
      manual.liberar();
      await accion;
    }
    await esperarEntrega(sobre.eventoId);
    expect(await registro(sobre.eventoId)).toMatchObject({ estado: 'PROCESADO' });
    expect(await fila(cita.id)).toMatchObject({
      estado: 'ATENDIDA',
      version: 3,
      atiendeVeterinarioId: null,
      llegadaEn: inicio,
    });
  }, 15_000);

  it('serializa cancelar cuando el aviso adquiere primero la fila y conserva el estado final', async () => {
    const cita = await sembrar('EN_SALA');
    const avisoRetenido = pausa();
    const bloquear = citas.bloquear.bind(citas);
    const bloqueos = jest.spyOn(citas, 'bloquear').mockImplementationOnce(async (...args) => {
      const bloqueada = await bloquear(...args);
      avisoRetenido.entrar();
      await avisoRetenido.continuar;
      return bloqueada;
    });
    const cancelar = new ReprogramarOCancelarCitaService(
      contextoManual(),
      new PrismaCitaRepository(prisma),
      citas,
      new PrismaHorariosRepository(prisma),
      transaccion,
      () => ahora,
    );
    const sobre = aviso(cita.id);
    const solicitud = { version: 1, motivo: 'SOLICITUD_TUTOR' };
    try {
      await publicar(sobre);
      await hasta(() => bloqueos.mock.calls.length === 1);
      await avisoRetenido.retenida;
      const accion = expect(cancelar.cancelar(cita.id, solicitud)).rejects.toMatchObject({
        codigo: 'VERSION_EN_CONFLICTO',
      });
      await hasta(() => bloqueos.mock.calls.length === 2);
      avisoRetenido.liberar();
      await accion;
    } finally {
      avisoRetenido.liberar();
    }
    await esperarEntrega(sobre.eventoId);
    await expect(cancelar.cancelar(cita.id, { ...solicitud, version: 2 })).rejects.toMatchObject({
      codigo: 'TRANSICION_NO_PERMITIDA',
    });
    expect(await fila(cita.id)).toMatchObject({ estado: 'ATENDIDA', version: 2 });
    expect(await registro(sobre.eventoId)).toMatchObject({ estado: 'PROCESADO' });
  }, 15_000);

  it('dos avisos simultáneos con la misma atención se registran y solo uno actualiza', async () => {
    const cita = await sembrar('EN_ATENCION');
    const primero = aviso(cita.id);
    const segundo = aviso(cita.id, primero.datos.atencionId);
    const avisoRetenido = pausa();
    const bloquear = citas.bloquear.bind(citas);
    const bloqueos = jest.spyOn(citas, 'bloquear').mockImplementationOnce(async (...args) => {
      const bloqueada = await bloquear(...args);
      avisoRetenido.entrar();
      await avisoRetenido.continuar;
      return bloqueada;
    });
    try {
      await Promise.all([publicar(primero), publicar(segundo)]);
      await hasta(() => bloqueos.mock.calls.length === 2);
      await avisoRetenido.retenida;
    } finally {
      avisoRetenido.liberar();
    }
    await Promise.all([esperarEntrega(primero.eventoId), esperarEntrega(segundo.eventoId)]);
    expect(await fila(cita.id)).toMatchObject({
      estado: 'ATENDIDA',
      version: 2,
      atencionId: primero.datos.atencionId,
    });
    expect(await registro(primero.eventoId)).toMatchObject({ estado: 'PROCESADO' });
    expect(await registro(segundo.eventoId)).toMatchObject({ estado: 'PROCESADO' });
    expect(await canal.get(colas.dlq, { noAck: true })).toBe(false);
  }, 15_000);
});
