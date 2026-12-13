// Feature M2-015
// Feature M2-011
import { randomUUID } from 'node:crypto';
import { connect, type ConfirmChannel, type ConsumeMessage } from 'amqplib';
import { CancelarCitasDeMascotaInactivaService } from '../../../src/application/services/citas/cancelar-citas-de-mascota-inactiva.service';
import { RegistrarAltaHospitalariaService } from '../../../src/application/services/hospitalizacion/registrar-alta-hospitalaria.service';
import { RegistrarIngresoAHospitalizacionService } from '../../../src/application/services/hospitalizacion/registrar-ingreso-a-hospitalizacion.service';
import { TrasladarDeJaulaService } from '../../../src/application/services/hospitalizacion/trasladar-de-jaula.service';
import { ProcesarEventoService } from '../../../src/application/services/procesar-evento.service';
import { RelevoOutboxService } from '../../../src/application/services/relevo-outbox.service';
import type { OutboxPort } from '../../../src/domain/ports/out/outbox.port';
import type { TransaccionPort } from '../../../src/domain/ports/out/transaccion.port';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { MascotaInactivadaConsumer } from '../../../src/infrastructure/adapters/in/messaging/citas/mascota-inactivada.consumer';
import {
  ConexionRabbit,
  fabricaAmqpReal,
} from '../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { OutboxRepository } from '../../../src/infrastructure/adapters/out/messaging/outbox.repository';
import { PublicadorRabbit } from '../../../src/infrastructure/adapters/out/messaging/publicador-rabbit';
import { EXCHANGE_EVENTOS } from '../../../src/infrastructure/adapters/out/messaging/topologia';
import { bloqueosAgendaPrisma } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-bloqueos-agenda';
import { PrismaCitaCambioRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-cita-cambio.repository';
import { PrismaMascotaInactivadaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-mascota-inactivada.repository';
import { EventoProcesadoRepository } from '../../../src/infrastructure/adapters/out/persistence/evento-procesado.repository';
import { PrismaAltaRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-alta.repository';
import { PrismaConsultaHospitalizacionRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-consulta-hospitalizacion.repository';
import { PrismaHospitalizacionRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-hospitalizacion.repository';
import { PrismaJaulaRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-jaula.repository';
import { PrismaOcupacionJaulas } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-ocupacion-jaulas.adapter';
import { PrismaTramoHospitalizacionRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-tramo-hospitalizacion.repository';
import { PrismaTrasladoRepository } from '../../../src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-traslado.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  clienteDe,
  TransaccionPrisma,
} from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { MODULO } from '../../../src/infrastructure/config/modulo.config';
import { AHORA_ALTA, contextoAlta, INGRESO_ALTA } from '../../support/alta-hospitalaria';
import { entornoDePrueba } from '../../support/app-e2e';
import { barrera, esperarBloqueo, pidDe } from '../../support/bloqueos-postgres';
import {
  describeConBaseDeDatos,
  TEST_DATABASE_URL,
  TEST_RABBITMQ_URL,
} from '../../support/integracion';
import { CAMPOS_JAULA } from '../../support/jaulas';
import { ejemploMascotaInactivada } from '../../support/mascota-inactivada';
import { FICHA_PACIENTE, MASCOTA_ID, OTRA_MASCOTA_ID } from '../../support/pacientes';
import { SEDE_1, USUARIO_1 } from '../../support/tokens';

const TRASLADO_EN = new Date('2026-12-03T10:00:00-05:00');
const ROUTING_ALTA = 'agenda.alta.registrada';
const pacientes = {
  obtenerFicha: async (mascotaId: string) => ({
    ...FICHA_PACIENTE,
    mascota: { ...FICHA_PACIENTE.mascota, mascotaId },
  }),
};

describeConBaseDeDatos('Alta hospitalaria en PostgreSQL', () => {
  let prisma: PrismaService;
  let transaccion: TransaccionPrisma;
  let jaulas: PrismaJaulaRepository;
  let ocupacion: PrismaOcupacionJaulas;
  let traslados: PrismaTrasladoRepository;
  let consultas: PrismaConsultaHospitalizacionRepository;
  let clinicaId: string;
  let otraClinica: string;
  let origen: string;
  let destino: string;
  let eventoId: string;
  const tramos = new PrismaTramoHospitalizacionRepository();
  const altas = new PrismaAltaRepository();
  const outbox = new OutboxRepository(MODULO);

  beforeAll(async () => {
    const anterior = process.env.VERIFICAR_FILTRO_CLINICA;
    process.env.VERIFICAR_FILTRO_CLINICA = 'true';
    try {
      prisma = new PrismaService(entornoDePrueba({ databaseUrl: TEST_DATABASE_URL }));
    } finally {
      if (anterior === undefined) delete process.env.VERIFICAR_FILTRO_CLINICA;
      else process.env.VERIFICAR_FILTRO_CLINICA = anterior;
    }
    await prisma.$connect();
    transaccion = new TransaccionPrisma(prisma);
    jaulas = new PrismaJaulaRepository(prisma);
    ocupacion = new PrismaOcupacionJaulas(prisma);
    traslados = new PrismaTrasladoRepository(prisma);
    consultas = new PrismaConsultaHospitalizacionRepository(prisma);
  });

  beforeEach(async () => {
    clinicaId = randomUUID();
    otraClinica = randomUUID();
    origen = randomUUID();
    destino = randomUUID();
    eventoId = randomUUID();
    await prisma.jaula.createMany({
      data: [clinicaId, otraClinica].flatMap((clinicaId) =>
        [
          { id: origen, codigo: 'G-03', tarifaNoche: '80000.00' },
          { id: destino, codigo: 'UCI-01', area: 'UCI', tarifaNoche: '150000.00' },
        ].map((jaula) => ({
          ...CAMPOS_JAULA,
          ...jaula,
          clinicaId,
          sedeId: SEDE_1,
          creadoPor: USUARIO_1,
          actualizadoPor: USUARIO_1,
        })),
      ),
    });
  });

  afterEach(async () => {
    await prisma.eventoProcesado.deleteMany({ where: { eventoId } });
    for (const clinica of [clinicaId, otraClinica]) {
      const where = { clinicaId: clinica };
      await prisma.outboxEvento.deleteMany({ where: eventosDe(clinica) });
      await prisma.mascotaInactivada.deleteMany({ where });
      await prisma.tramoHospitalizacion.deleteMany({ where });
      await prisma.hospitalizacion.deleteMany({ where });
      await prisma.jaula.deleteMany({ where });
    }
  });

  afterAll(async () => prisma?.$disconnect());

  function eventosDe(clinica = clinicaId) {
    return { tipoEvento: 'ALTA_REGISTRADA', sobre: { path: ['clinicaId'], equals: clinica } };
  }

  function leerEstancia(id: string, clinica = clinicaId) {
    return prisma.hospitalizacion.findUniqueOrThrow({
      where: { clinicaId_id: { clinicaId: clinica, id } },
    });
  }

  function leerTramos(hospitalizacionId: string, clinica = clinicaId) {
    return prisma.tramoHospitalizacion.findMany({
      where: { clinicaId: clinica, hospitalizacionId },
      orderBy: { desde: 'asc' },
    });
  }

  async function ingresar(mascotaId = MASCOTA_ID, ahora = INGRESO_ALTA) {
    const ingreso = await new RegistrarIngresoAHospitalizacionService(
      contextoAlta(clinicaId),
      pacientes,
      jaulas,
      new PrismaHospitalizacionRepository(),
      tramos,
      ocupacion,
      transaccion,
      () => ahora,
    ).registrar({ mascotaId, jaulaId: origen, motivo: 'Observación', infeccioso: false });
    return ingreso.hospitalizacionId;
  }

  function trasladar(id: string, tx: TransaccionPort = transaccion) {
    return new TrasladarDeJaulaService(
      contextoAlta(clinicaId),
      pacientes,
      jaulas,
      traslados,
      tramos,
      ocupacion,
      tx,
      () => TRASLADO_EN,
    ).trasladar(id, { jaulaId: destino, motivo: 'Cuidados intensivos', version: 1 });
  }

  function darAlta(
    id: string,
    {
      version = 1,
      motivoAlta = 'MEJORIA',
      tx = transaccion,
      escritor = outbox,
    }: {
      version?: number;
      motivoAlta?: string;
      tx?: TransaccionPort;
      escritor?: Pick<OutboxPort, 'agregar'>;
    } = {},
  ) {
    return new RegistrarAltaHospitalariaService(
      contextoAlta(clinicaId),
      altas,
      traslados,
      consultas,
      escritor,
      tx,
      () => AHORA_ALTA,
    ).registrar(id, { motivoAlta, version });
  }

  async function inactivar(tx: TransaccionPort = transaccion) {
    const consumidor = new MascotaInactivadaConsumer(
      new ConexionRabbit(entornoDePrueba({ rabbitmqUrl: '' }), fabricaAmqpReal),
      new ProcesarEventoService(tx, new EventoProcesadoRepository(prisma)),
      new ContextoPeticionService(),
      new CancelarCitasDeMascotaInactivaService(
        new PrismaMascotaInactivadaRepository(),
        new PrismaCitaCambioRepository(prisma),
        bloqueosAgendaPrisma,
        () => TRASLADO_EN,
      ),
    );
    const sobre = {
      ...ejemploMascotaInactivada,
      clinicaId,
      eventoId,
      datos: { ...ejemploMascotaInactivada.datos, mascotaId: MASCOTA_ID },
    };
    const mensaje = {
      content: Buffer.from(JSON.stringify(sobre)),
      properties: {},
    } as ConsumeMessage;
    const canal = { ack: jest.fn(), nack: jest.fn() };
    await consumidor.manejarMensaje(canal as unknown as ConfirmChannel, mensaje);
    expect(canal.ack).toHaveBeenCalledWith(mensaje);
    expect(canal.nack).not.toHaveBeenCalled();
    expect(await prisma.eventoProcesado.findUnique({ where: { eventoId } })).toMatchObject({
      estado: 'PROCESADO',
    });
  }

  async function cruzar(
    primera: (tx: TransaccionPort) => Promise<unknown>,
    segunda: (tx: TransaccionPort) => Promise<unknown>,
  ) {
    const pidPrimera = barrera<number>();
    const pidSegunda = barrera<number>();
    const confirmar = barrera();
    const primeraEnCurso = primera({
      ejecutar: (trabajo, opciones) =>
        transaccion.ejecutar(async (tx) => {
          const resultado = await trabajo(tx);
          pidPrimera.liberar(await pidDe(tx));
          await confirmar.continuar;
          return resultado;
        }, opciones),
    });
    const resultadoPrimera = Promise.allSettled([primeraEnCurso]);
    let segundaEnCurso: Promise<unknown> | undefined;
    try {
      const bloqueador = await Promise.race([
        pidPrimera.continuar,
        resultadoPrimera.then(() => {
          throw new Error('La primera operación terminó antes de confirmar.');
        }),
      ]);
      segundaEnCurso = segunda({
        ejecutar: (trabajo, opciones) =>
          transaccion.ejecutar(async (tx) => {
            pidSegunda.liberar(await pidDe(tx));
            return trabajo(tx);
          }, opciones),
      });
      const resultadoSegunda = Promise.allSettled([segundaEnCurso]);
      const bloqueado = await Promise.race([
        pidSegunda.continuar,
        resultadoSegunda.then(() => {
          throw new Error('La segunda operación terminó antes del bloqueo.');
        }),
      ]);
      expect(await esperarBloqueo(prisma, bloqueado, bloqueador)).not.toBeNull();
    } finally {
      confirmar.liberar();
      await Promise.allSettled(
        segundaEnCurso ? [primeraEnCurso, segundaEnCurso] : [primeraEnCurso],
      );
    }
    return Promise.allSettled([primeraEnCurso, segundaEnCurso]);
  }

  it('Aísla el cierre, la liquidación y el evento con los mismos UUID en dos clínicas', async () => {
    const id = await ingresar();
    const estancia = await leerEstancia(id);
    const [tramo] = await leerTramos(id);
    await prisma.hospitalizacion.create({
      data: { ...estancia, clinicaId: otraClinica, mascotaNombre: 'Otra mascota', alertas: [] },
    });
    await prisma.tramoHospitalizacion.create({
      data: { ...tramo, clinicaId: otraClinica, tarifaNoche: '12345.00' },
    });
    const respuesta = await darAlta(id);
    expect(respuesta.noches.map(({ tarifaNoche }) => tarifaNoche)).toEqual([
      '80000.00',
      '80000.00',
    ]);
    expect(await leerEstancia(id)).toMatchObject({
      estado: 'CERRADA',
      version: 2,
      actualizadoPor: USUARIO_1,
    });
    expect(await leerTramos(id)).toMatchObject([{ id: tramo.id, hasta: AHORA_ALTA }]);
    expect(await leerEstancia(id, otraClinica)).toMatchObject({ estado: 'ACTIVA', version: 1 });
    expect(await leerTramos(id, otraClinica)).toMatchObject([{ id: tramo.id, hasta: null }]);
    expect(await prisma.outboxEvento.findMany({ where: eventosDe() })).toMatchObject([
      { sobre: { datos: { mascota: { nombre: estancia.mascotaNombre } } } },
    ]);
    expect(await prisma.outboxEvento.count({ where: eventosDe(otraClinica) })).toBe(0);
  });

  it('Alta: libera la jaula para un nuevo ingreso en PostgreSQL', async () => {
    const id = await ingresar();
    await darAlta(id);
    const siguiente = await ingresar(OTRA_MASCOTA_ID, AHORA_ALTA);
    expect(await leerTramos(siguiente)).toMatchObject([{ jaulaId: origen, hasta: null }]);
  });

  it('SC-002: Con traslado cobra la tarifa del tramo aunque cambie la tarifa actual de ambas jaulas', async () => {
    const id = await ingresar();
    await trasladar(id);
    await prisma.jaula.updateMany({ where: { clinicaId }, data: { tarifaNoche: '99999.00' } });
    const respuesta = await darAlta(id, { version: 2 });
    expect(
      respuesta.noches.map(({ fecha, jaulaCodigo, tarifaNoche }) => [
        fecha,
        jaulaCodigo,
        tarifaNoche,
      ]),
    ).toEqual([
      ['2026-12-02', 'G-03', '80000.00'],
      ['2026-12-03', 'UCI-01', '150000.00'],
    ]);
    expect(await prisma.outboxEvento.findMany({ where: eventosDe() })).toMatchObject([
      { sobre: { datos: { noches: respuesta.noches } } },
    ]);
  });

  it('NFR-001: revierte el alta y el outbox si hay un fallo después de escribir el evento', async () => {
    const id = await ingresar();
    const fallo = new Error('Fallo forzado después de persistir el sobre');
    await expect(
      darAlta(id, {
        escritor: {
          async agregar(sobre, tx) {
            await outbox.agregar(sobre, tx);
            expect(
              await clienteDe(tx).outboxEvento.count({ where: { eventoId: sobre.eventoId } }),
            ).toBe(1);
            throw fallo;
          },
        },
      }),
    ).rejects.toBe(fallo);
    expect(await prisma.outboxEvento.count({ where: eventosDe() })).toBe(0);
    expect(await leerEstancia(id)).toMatchObject({ estado: 'ACTIVA', altaEn: null, version: 1 });
    expect(await leerTramos(id)).toMatchObject([{ hasta: null }]);

    const alta = await darAlta(id);
    expect(await leerEstancia(id)).toMatchObject({
      estado: 'CERRADA',
      altaEn: AHORA_ALTA,
      version: 2,
    });
    expect(await prisma.outboxEvento.findMany({ where: eventosDe() })).toMatchObject([
      { publicadoEn: null, routingKey: ROUTING_ALTA, sobre: { datos: { altaEn: alta.altaEn } } },
    ]);
  });

  it.each(['alta', 'traslado'])(
    'Alta y traslado concurrentes con %s primero',
    async (primero) => {
      const id = await ingresar();
      const alta = (tx: TransaccionPort) => darAlta(id, { tx });
      const traslado = (tx: TransaccionPort) => trasladar(id, tx);
      const ganaAlta = primero === 'alta';
      const resultados = ganaAlta ? await cruzar(alta, traslado) : await cruzar(traslado, alta);
      expect(resultados).toMatchObject([
        { status: 'fulfilled' },
        {
          status: 'rejected',
          reason: {
            http: 409,
            codigo: ganaAlta ? 'HOSPITALIZACION_CERRADA' : 'VERSION_EN_CONFLICTO',
          },
        },
      ]);
      expect(await leerEstancia(id)).toMatchObject({
        estado: ganaAlta ? 'CERRADA' : 'ACTIVA',
        version: 2,
      });
      expect((await leerTramos(id)).filter(({ hasta }) => hasta === null)).toHaveLength(
        ganaAlta ? 0 : 1,
      );
      expect(await prisma.outboxEvento.count({ where: eventosDe() })).toBe(ganaAlta ? 1 : 0);
    },
    20_000,
  );

  it.each(['alta', 'inactivación'])(
    'Alta y MASCOTA_INACTIVADA concurrentes con %s primero',
    async (primero) => {
      const id = await ingresar();
      const alta = (tx: TransaccionPort) => darAlta(id, { tx });
      if (primero === 'alta') {
        expect(await cruzar(alta, inactivar)).toMatchObject([
          { status: 'fulfilled' },
          { status: 'fulfilled' },
        ]);
        expect(await leerEstancia(id)).toMatchObject({
          estado: 'CERRADA',
          requiereAlta: null,
          version: 2,
        });
        expect(await leerTramos(id)).toMatchObject([{ hasta: AHORA_ALTA }]);
        expect(await prisma.outboxEvento.count({ where: eventosDe() })).toBe(1);
      } else {
        expect(await cruzar(inactivar, alta)).toMatchObject([
          { status: 'fulfilled' },
          { status: 'rejected', reason: { http: 409, codigo: 'VERSION_EN_CONFLICTO' } },
        ]);
        expect(await leerEstancia(id)).toMatchObject({
          estado: 'ACTIVA',
          requiereAlta: true,
          version: 2,
        });
        expect(await leerTramos(id)).toMatchObject([{ hasta: null }]);
        expect(await prisma.outboxEvento.count({ where: eventosDe() })).toBe(0);
      }
    },
    20_000,
  );

  it('T018 de M2-011: una estancia marcada por MASCOTA_INACTIVADA se cierra y publica FALLECIMIENTO', async () => {
    const id = await ingresar();
    await inactivar();
    expect(await leerEstancia(id)).toMatchObject({
      estado: 'ACTIVA',
      requiereAlta: true,
      motivoRequiereAlta: 'FALLECIMIENTO',
      version: 2,
    });
    await darAlta(id, { motivoAlta: 'FALLECIMIENTO', version: 2 });
    expect(await leerEstancia(id)).toMatchObject({
      estado: 'CERRADA',
      motivoAlta: 'FALLECIMIENTO',
      altaEn: AHORA_ALTA,
      version: 3,
    });
    expect(await leerTramos(id)).toMatchObject([{ hasta: AHORA_ALTA }]);
    expect(await prisma.outboxEvento.findMany({ where: eventosDe() })).toMatchObject([
      {
        routingKey: ROUTING_ALTA,
        sobre: { datos: { hospitalizacionId: id, motivoAlta: 'FALLECIMIENTO' } },
      },
    ]);
  });

  const probarRabbit = TEST_RABBITMQ_URL ? it : it.skip;
  probarRabbit(
    'El relevo publica el mismo sobre en una cola temporal de RabbitMQ',
    async () => {
      const admin = await connect(TEST_RABBITMQ_URL, { timeout: 3_000 });
      const entorno = entornoDePrueba({ rabbitmqUrl: TEST_RABBITMQ_URL });
      const conexion = new ConexionRabbit(entorno, fabricaAmqpReal, undefined, {
        ...MODULO,
        colasConsumidas: [],
      });
      try {
        const canal = await admin.createChannel();
        await canal.assertExchange(EXCHANGE_EVENTOS, 'topic', { durable: true });
        const { queue } = await canal.assertQueue('', { exclusive: true });
        await canal.bindQueue(queue, EXCHANGE_EVENTOS, ROUTING_ALTA);
        await new Promise<void>((resolver, rechazar) => {
          const limite = setTimeout(
            () => rechazar(new Error('El publicador no conectó con RabbitMQ.')),
            3_000,
          );
          void conexion.alConectar(() => {
            clearTimeout(limite);
            resolver();
          });
          conexion.onModuleInit();
        });
        const id = await ingresar();
        await darAlta(id);
        const fila = await prisma.outboxEvento.findFirstOrThrow({ where: eventosDe() });
        const relevo = new RelevoOutboxService(transaccion, outbox, new PublicadorRabbit(conexion));
        await relevo.ejecutarCiclo();
        const mensaje = await canal.get(queue, { noAck: true });
        expect(mensaje && mensaje.fields.exchange).toBe(EXCHANGE_EVENTOS);
        expect(mensaje && mensaje.fields.routingKey).toBe(ROUTING_ALTA);
        expect(mensaje && JSON.parse(mensaje.content.toString())).toEqual(fila.sobre);
        expect(await prisma.outboxEvento.findUnique({ where: { id: fila.id } })).toMatchObject({
          publicadoEn: expect.any(Date),
          intentos: 1,
        });
      } finally {
        await conexion.onModuleDestroy();
        await admin.close();
      }
    },
    15_000,
  );
});
