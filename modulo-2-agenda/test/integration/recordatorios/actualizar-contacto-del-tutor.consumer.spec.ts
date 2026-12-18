// Feature M2-018
import type { Prisma } from '@prisma/client';
import { connect, type ChannelModel, type ConfirmChannel, type ConsumeMessage } from 'amqplib';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as esperar } from 'node:timers/promises';
import { ProcesarEventoService } from '../../../src/application/services/procesar-evento.service';
import { ActualizarContactoDelTutorService } from '../../../src/application/services/recordatorios/actualizar-contacto-del-tutor.service';
import { EnviarRecordatoriosService } from '../../../src/application/services/recordatorios/enviar-recordatorios.service';
import { ProgramarAvisoDeProximaVacunaService } from '../../../src/application/services/recordatorios/programar-aviso-de-proxima-vacuna.service';
import { decidirRecordatorio } from '../../../src/domain/model/recordatorios/elegibilidad-recordatorio';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { TutorActualizadoConsumer } from '../../../src/infrastructure/adapters/in/messaging/recordatorios/tutor-actualizado.consumer';
import { VacunaAplicadaConsumer } from '../../../src/infrastructure/adapters/in/messaging/recordatorios/vacuna-aplicada.consumer';
import {
  ConexionRabbit,
  fabricaAmqpReal,
} from '../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import {
  PublicadorRabbit,
  publicarConfirmado,
} from '../../../src/infrastructure/adapters/out/messaging/publicador-rabbit';
import {
  CABECERA_REINTENTOS,
  nombresDeCola,
} from '../../../src/infrastructure/adapters/out/messaging/topologia';
import { bloqueosAgendaPrisma } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-bloqueos-agenda';
import { PrismaMascotaInactivadaRepository } from '../../../src/infrastructure/adapters/out/persistence/citas/prisma-mascota-inactivada.repository';
import { esErrorPermanentePrisma } from '../../../src/infrastructure/adapters/out/persistence/clasificacion-errores-prisma';
import { EventoProcesadoRepository } from '../../../src/infrastructure/adapters/out/persistence/evento-procesado.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import { PrismaAvisoVacunaRepository } from '../../../src/infrastructure/adapters/out/persistence/recordatorios/prisma-aviso-vacuna.repository';
import { PrismaContactoCopiadoRepository } from '../../../src/infrastructure/adapters/out/persistence/recordatorios/prisma-contacto-copiado.repository';
import { PrismaEnvioRecordatorioRepository } from '../../../src/infrastructure/adapters/out/persistence/recordatorios/prisma-envio-recordatorio.repository';
import {
  TransaccionPrisma,
  clienteDe,
} from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { barrera, esperarBloqueo, pidDe } from '../../support/bloqueos-postgres';
import { TEST_DATABASE_URL, TEST_RABBITMQ_URL } from '../../support/integracion';
import {
  ejemploTutorActualizado as ejemplo,
  type SobreTutorActualizado,
} from '../../support/tutor-actualizado';
import { ejemploVacunaAplicada } from '../../support/vacuna-aplicada';

const colas = nombresDeCola('agenda.tutor-actualizado');
const colasVacuna = nombresDeCola('agenda.vacuna-aplicada');
const routingKey = 'pacientes.tutor.actualizado';
const ahora = new Date('2026-12-12T15:00:00Z');
const contactoAnterior = new Date('2026-12-02T15:00:00Z');
const zonaHoraria = 'America/Bogota';
const describirIntegracion = TEST_DATABASE_URL && TEST_RABBITMQ_URL ? describe : describe.skip;

async function hasta<T>(obtener: () => T | undefined): Promise<T> {
  const limite = performance.now() + 5_000;
  for (;;) {
    const resultado = obtener();
    if (resultado !== undefined) return resultado;
    if (performance.now() >= limite) throw new Error('RabbitMQ no entregó el aviso a tiempo.');
    await esperar(20);
  }
}

type Entregas = jest.SpyInstance<Promise<void>, [ConfirmChannel, ConsumeMessage | null]>;

describirIntegracion('M2-018: PostgreSQL y RabbitMQ reales', () => {
  let prisma: PrismaService;
  let inbox: EventoProcesadoRepository;
  let conexion: ConexionRabbit;
  let admin: ChannelModel;
  let canal: ConfirmChannel;
  let publicador: PublicadorRabbit;
  let consumidor: TutorActualizadoConsumer;
  let vacuna: VacunaAplicadaConsumer;
  let acceso: PrismaContactoCopiadoRepository;
  let entregas: Entregas;
  let entregasVacuna: Entregas;
  let clinicaId: string;
  let otraClinicaId: string;
  let sedeId: string;
  let tutorId: string;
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
    const transaccion = new TransaccionPrisma(prisma);
    inbox = new EventoProcesadoRepository(prisma);
    const procesador = new ProcesarEventoService(transaccion, inbox, {
      esErrorPermanente: esErrorPermanentePrisma,
    });
    const contexto = new ContextoPeticionService();
    acceso = new PrismaContactoCopiadoRepository();
    conexion = new ConexionRabbit(entorno, fabricaAmqpReal);
    publicador = new PublicadorRabbit(conexion);
    consumidor = new TutorActualizadoConsumer(
      conexion,
      procesador,
      contexto,
      new ActualizarContactoDelTutorService(acceso, () => ahora),
    );
    vacuna = new VacunaAplicadaConsumer(
      conexion,
      procesador,
      contexto,
      new ProgramarAvisoDeProximaVacunaService(
        new PrismaAvisoVacunaRepository(),
        () => ahora,
        bloqueosAgendaPrisma,
        new PrismaMascotaInactivadaRepository(),
      ),
    );
    conexion.onModuleInit();
    await hasta(() => conexion.estaConectada() || undefined);
    admin = await connect(TEST_RABBITMQ_URL);
    canal = await admin.createConfirmChannel();
    await consumidor.onModuleInit();
    await vacuna.onModuleInit();
  }, 15_000);

  beforeEach(async () => {
    clinicaId = randomUUID();
    otraClinicaId = randomUUID();
    sedeId = randomUUID();
    tutorId = randomUUID();
    mascotaId = randomUUID();
    eventos.clear();
    entregas = jest.spyOn(consumidor, 'manejarMensaje');
    entregasVacuna = jest.spyOn(vacuna, 'manejarMensaje');
    for (const cola of [...Object.values(colas), ...Object.values(colasVacuna)]) {
      await canal.purgeQueue(cola);
    }
  });

  afterEach(async () => {
    await Promise.allSettled(
      [entregas, entregasVacuna].flatMap((espia) => espia.mock.results.map(({ value }) => value)),
    );
    jest.restoreAllMocks();
    const where = { clinicaId: { in: [clinicaId, otraClinicaId] } };
    await prisma.envioRecordatorio.deleteMany({ where });
    await prisma.hospitalizacion.deleteMany({ where });
    await prisma.avisoVacuna.deleteMany({ where });
    await prisma.cita.deleteMany({ where });
    await prisma.datosSede.deleteMany({ where });
    await prisma.datosClinica.deleteMany({ where });
    await prisma.eventoProcesado.deleteMany({ where: { eventoId: { in: [...eventos] } } });
  });

  afterAll(async () => {
    await conexion?.onModuleDestroy();
    await canal?.close();
    await admin?.close();
    await prisma?.$disconnect();
  });

  function avisoTutor(datos: Partial<SobreTutorActualizado['datos']> = {}) {
    const eventoId = randomUUID();
    eventos.add(eventoId);
    return {
      ...ejemplo,
      eventoId,
      clinicaId,
      datos: { ...ejemplo.datos, tutor: { ...ejemplo.datos.tutor, tutorId }, ...datos },
    };
  }

  function crearCita(datos: Partial<Prisma.CitaUncheckedCreateInput> = {}) {
    const inicio = datos.inicio instanceof Date ? datos.inicio : new Date('2026-12-13T15:00:00Z');
    return prisma.cita.create({
      data: {
        id: randomUUID(),
        clinicaId,
        sedeId,
        mascotaId,
        tutorId,
        tipo: 'PROGRAMADA',
        estado: 'PROGRAMADA',
        mascotaNombre: 'Luna',
        especieNombre: 'Canina',
        alertas: [],
        tutorNombre: 'Ana',
        tutorEmail: 'anterior@example.com',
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
        mascotaId,
        tutorId,
        mascotaNombre: 'Luna',
        aplicacionId: randomUUID(),
        aplicadaEn: contactoAnterior,
        contactoActualizadoEn: contactoAnterior,
        tutorNombre: 'Ana',
        tutorEmail: 'anterior@example.com',
        aceptaRecordatorios: true,
        vacunaNombre: 'Rabia',
        dosisCodigo: randomUUID(),
        dosisNombre: 'Refuerzo',
        proximaDosisFecha: new Date('2026-12-19T00:00:00Z'),
        fechaEnvio: new Date('2026-12-12T00:00:00Z'),
        estado: 'PROGRAMADO',
        zonaHoraria,
        ...datos,
      },
    });
  }

  function leerCita({ clinicaId, id }: { clinicaId: string; id: string }) {
    return prisma.cita.findUniqueOrThrow({ where: { clinicaId_id: { clinicaId, id } } });
  }

  function leerAviso({ clinicaId, id }: { clinicaId: string; id: string }) {
    return prisma.avisoVacuna.findUniqueOrThrow({ where: { clinicaId_id: { clinicaId, id } } });
  }

  function registro(eventoId: string) {
    return prisma.eventoProcesado.findUnique({ where: { eventoId } });
  }

  async function esperarEntrega(eventoId: string, numero = 1, espia = entregas) {
    const indice = await hasta(() =>
      espia.mock.calls
        .flatMap(([, recibido], i) => (recibido?.properties.messageId === eventoId ? [i] : []))
        .at(numero - 1),
    );
    await espia.mock.results[indice].value;
  }

  async function entregar(sobre: SobreTutorActualizado, numero = 1) {
    await publicador.publicar(routingKey, sobre);
    await esperarEntrega(sobre.eventoId, numero);
    expect(await registro(sobre.eventoId)).toMatchObject({
      cola: colas.principal,
      estado: 'PROCESADO',
    });
  }

  async function sacarMensaje(cola: string, eventoId: string) {
    const mensaje = await canal.get(cola, { noAck: true });
    if (mensaje === false) throw new Error(`Falta el aviso en ${cola}.`);
    expect(mensaje.properties.messageId).toBe(eventoId);
    return mensaje;
  }

  it('T008 Retiro de autorización: desactiva la cita y suspende el aviso', async () => {
    const cita = await crearCita();
    const aviso = await crearAviso();
    await entregar(avisoTutor());
    expect(await leerCita(cita)).toMatchObject({
      aceptaRecordatorios: false,
      estado: 'PROGRAMADA',
    });
    expect(await leerAviso(aviso)).toMatchObject({
      aceptaRecordatorios: false,
      estado: 'SIN_AUTORIZACION',
    });
  });

  it('T009 Nueva autorización: reactiva desde hoy en la zona del aviso y conserva los avisos pasados', async () => {
    const pendiente = { estado: 'SIN_AUTORIZACION', aceptaRecordatorios: false };
    const hoy = await crearAviso(pendiente);
    const futuro = await crearAviso({ ...pendiente, fechaEnvio: new Date('2026-12-13T00:00:00Z') });
    const pasado = await crearAviso({ ...pendiente, zonaHoraria: 'Pacific/Kiritimati' });
    await entregar(
      avisoTutor({ tutor: { ...ejemplo.datos.tutor, tutorId, aceptaRecordatorios: true } }),
    );
    expect(await leerAviso(hoy)).toMatchObject({ estado: 'PROGRAMADO', aceptaRecordatorios: true });
    expect(await leerAviso(futuro)).toMatchObject({
      estado: 'PROGRAMADO',
      aceptaRecordatorios: true,
    });
    expect(await leerAviso(pasado)).toMatchObject({
      estado: 'SIN_AUTORIZACION',
      aceptaRecordatorios: true,
    });
  });

  it('T010 Cambio de correo: actualiza ambas citas del tutor, incluso con contacto sin fecha', async () => {
    const primera = await crearCita();
    const segunda = await crearCita({
      mascotaId: randomUUID(),
      contactoActualizadoEn: contactoAnterior,
    });
    const ajena = await crearCita({ tutorId: randomUUID(), mascotaId: randomUUID() });
    await entregar(
      avisoTutor({
        tutor: { ...ejemplo.datos.tutor, tutorId, email: ' nuevo@example.com ', telefono: ' ' },
      }),
    );
    for (const cita of [primera, segunda]) {
      expect(await leerCita(cita)).toMatchObject({
        tutorId,
        tutorEmail: 'nuevo@example.com',
        tutorTelefono: null,
        contactoActualizadoEn: new Date(ejemplo.datos.actualizadoEn),
      });
    }
    expect(await leerCita(ajena)).toEqual(ajena);
  });

  it('T011 Cambio de tutor: actualiza a Luna y conserva las copias de la otra mascota', async () => {
    const cita = await crearCita();
    const aviso = await crearAviso({
      estado: 'SIN_AUTORIZACION',
      aceptaRecordatorios: false,
      fechaEnvio: new Date('2026-12-13T00:00:00Z'),
    });
    const otraMascota = randomUUID();
    const otraCita = await crearCita({ mascotaId: otraMascota });
    const otroAviso = await crearAviso({ mascotaId: otraMascota });
    const nuevoTutor = randomUUID();
    await entregar(
      avisoTutor({
        motivo: 'CAMBIO_DE_TUTOR',
        mascotaId,
        tutor: {
          ...ejemplo.datos.tutor,
          tutorId: nuevoTutor,
          nombre: 'Carlos',
          aceptaRecordatorios: true,
        },
      }),
    );
    const contacto = {
      tutorId: nuevoTutor,
      tutorNombre: 'Carlos',
      tutorEmail: ejemplo.datos.tutor.email,
      aceptaRecordatorios: true,
    };
    expect(await leerCita(cita)).toMatchObject(contacto);
    expect(await leerAviso(aviso)).toMatchObject({ ...contacto, estado: 'PROGRAMADO' });
    expect(await leerCita(otraCita)).toEqual(otraCita);
    expect(await leerAviso(otroAviso)).toEqual(otroAviso);
  });

  it('T012 Evento viejo: compara la hora del cambio con cada copia', async () => {
    const cita = await crearCita();
    const aviso = await crearAviso();
    await entregar(avisoTutor());
    const [citaReciente, avisoReciente] = await Promise.all([leerCita(cita), leerAviso(aviso)]);
    const otra = await crearCita({ mascotaId: randomUUID() });
    const viejo = avisoTutor({
      actualizadoEn: '2026-12-03T09:00:00-05:00',
      tutor: {
        ...ejemplo.datos.tutor,
        tutorId,
        email: 'viejo@example.com',
        aceptaRecordatorios: true,
      },
    });
    await entregar(viejo);
    expect(await leerCita(cita)).toEqual(citaReciente);
    expect(await leerAviso(aviso)).toEqual(avisoReciente);
    expect(await leerCita(otra)).toMatchObject({ tutorEmail: 'viejo@example.com' });
  });

  it('T013 Reenvío: el inbox y las copias se revierten juntos, y solo se aplica una vez', async () => {
    const cita = await crearCita();
    const aviso = await crearAviso();
    const sobre = avisoTutor();
    const actualizar = acceso.actualizarAvisos.bind(acceso);
    const cambio = jest
      .spyOn(acceso, 'actualizarAvisos')
      .mockImplementationOnce(async (...args) => {
        await actualizar(...args);
        throw new Error('Falla después de actualizar el contacto.');
      });
    await publicador.publicar(routingKey, sobre);
    await esperarEntrega(sobre.eventoId);
    expect(await registro(sobre.eventoId)).toBeNull();
    expect(await leerCita(cita)).toEqual(cita);
    expect(await leerAviso(aviso)).toEqual(aviso);
    await sacarMensaje(colas.reintento, sobre.eventoId);

    await entregar(sobre, 2);
    const [citaActualizada, avisoActualizado, procesado] = await Promise.all([
      leerCita(cita),
      leerAviso(aviso),
      registro(sobre.eventoId),
    ]);
    await entregar(sobre, 3);
    expect(cambio).toHaveBeenCalledTimes(2);
    expect(await registro(sobre.eventoId)).toEqual(procesado);
    expect(await leerCita(cita)).toEqual(citaActualizada);
    expect(await leerAviso(aviso)).toEqual(avisoActualizado);
  });

  // Tramo de integración: M1 publica `actualizadoEn` con precisión de segundos; dos cambios en el mismo
  // segundo son dos eventos distintos con la misma hora y el segundo no se pierde.
  it('T022 Misma hora: un evento distinto con la misma actualizadoEn también se aplica, y su reenvío no cambia nada', async () => {
    const cita = await crearCita();
    const aviso = await crearAviso();
    const retiro = avisoTutor({
      tutor: {
        ...ejemplo.datos.tutor,
        tutorId,
        email: 'retiro@example.com',
        aceptaRecordatorios: false,
      },
    });
    const autoriza = avisoTutor({
      tutor: {
        ...ejemplo.datos.tutor,
        tutorId,
        email: 'autoriza@example.com',
        aceptaRecordatorios: true,
      },
    });
    expect(autoriza.datos.actualizadoEn).toBe(retiro.datos.actualizadoEn);
    expect(autoriza.eventoId).not.toBe(retiro.eventoId);

    await entregar(retiro);
    expect(await leerCita(cita)).toMatchObject({
      tutorEmail: 'retiro@example.com',
      aceptaRecordatorios: false,
    });
    expect(await leerAviso(aviso)).toMatchObject({
      tutorEmail: 'retiro@example.com',
      estado: 'SIN_AUTORIZACION',
    });

    await entregar(autoriza);
    const final = {
      tutorEmail: 'autoriza@example.com',
      aceptaRecordatorios: true,
      contactoActualizadoEn: new Date(retiro.datos.actualizadoEn),
    };
    expect(await leerCita(cita)).toMatchObject(final);
    expect(await leerAviso(aviso)).toMatchObject({ ...final, estado: 'PROGRAMADO' });

    // La entrega repetida del primero la descarta el inbox: no deshace el segundo.
    await publicador.publicar(routingKey, retiro);
    await esperarEntrega(retiro.eventoId, 2);
    expect(await leerCita(cita)).toMatchObject(final);
    expect(await leerAviso(aviso)).toMatchObject({ ...final, estado: 'PROGRAMADO' });
  });

  it('espera el bloqueo de la cita futura durante el SELECT y confirma el cambio al liberarlo', async () => {
    const cita = await crearCita();
    const sobre = avisoTutor();
    const liberarCita = barrera();
    const continuarEfecto = barrera();
    let pidBloqueador: number | undefined;
    let pidConsumidor: number | undefined;
    const bloquearCitas = acceso.bloquearCitas.bind(acceso);
    jest.spyOn(acceso, 'bloquearCitas').mockImplementationOnce(async (datos, fecha, tx) => {
      pidConsumidor = await pidDe(tx);
      const ids = await bloquearCitas(datos, fecha, tx);
      // Mantiene el UPDATE fuera de la comprobación del bloqueo del SELECT.
      await continuarEfecto.continuar;
      return ids;
    });
    const bloqueo = new TransaccionPrisma(prisma).ejecutar(async (tx) => {
      await clienteDe(tx).$queryRaw`
        SELECT id FROM cita WHERE clinica_id = ${clinicaId}::uuid AND id = ${cita.id}::uuid
        FOR UPDATE
      `;
      pidBloqueador = await pidDe(tx);
      await liberarCita.continuar;
    });
    const resultadoBloqueo = Promise.allSettled([bloqueo]);
    try {
      const bloqueador = await hasta(() => pidBloqueador);
      await publicador.publicar(routingKey, sobre);
      const consumidor = await hasta(() => pidConsumidor);
      expect(['transactionid', 'tuple']).toContain(
        await esperarBloqueo(prisma, consumidor, bloqueador),
      );
      expect(await registro(sobre.eventoId)).toBeNull();
      expect(await leerCita(cita)).toEqual(cita);
    } finally {
      liberarCita.liberar();
      await resultadoBloqueo;
      continuarEfecto.liberar();
    }
    await bloqueo;
    await esperarEntrega(sobre.eventoId);
    expect(await leerCita(cita)).toMatchObject({
      tutorEmail: sobre.datos.tutor.email,
      aceptaRecordatorios: false,
    });
    expect(await registro(sobre.eventoId)).toMatchObject({ estado: 'PROCESADO' });
  }, 15_000);

  it('T017 conserva citas fuera de estado o de futuro y avisos fuera de los estados pendientes', async () => {
    const activa = await crearCita();
    const citas = [
      await crearCita({ inicio: new Date('2026-12-10T15:00:00Z') }),
      await crearCita({ inicio: ahora }),
    ];
    for (const estado of ['EN_SALA', 'EN_ATENCION', 'ATENDIDA', 'CANCELADA', 'NO_ASISTIO']) {
      citas.push(await crearCita({ estado, mascotaId: randomUUID() }));
    }
    const avisos = [];
    for (const estado of ['ENVIADO', 'NO_ENVIADO', 'REEMPLAZADO', 'CANCELADO']) {
      avisos.push(await crearAviso({ estado }));
    }
    await entregar(avisoTutor());
    expect(await leerCita(activa)).toMatchObject({ aceptaRecordatorios: false });
    for (const cita of citas) expect(await leerCita(cita)).toEqual(cita);
    for (const aviso of avisos) expect(await leerAviso(aviso)).toEqual(aviso);
  });

  it('T018 conserva el tutor del ingreso en la estancia activa', async () => {
    const estancia = await prisma.hospitalizacion.create({
      data: {
        id: randomUUID(),
        clinicaId,
        sedeId,
        mascotaId,
        tutorId,
        mascotaNombre: 'Luna',
        especieNombre: 'Canina',
        alertas: [],
        tutorNombre: 'Ana',
        tutorTipoDocumento: 'CC',
        tutorNumeroDocumento: '1082345678',
        veterinarioId: randomUUID(),
        veterinarioNombre: 'Paula',
        motivo: 'Observación',
        infeccioso: false,
        ingresoEn: contactoAnterior,
        creadoPor: randomUUID(),
        actualizadoPor: randomUUID(),
      },
    });
    await entregar(
      avisoTutor({
        motivo: 'CAMBIO_DE_TUTOR',
        mascotaId,
        tutor: { ...ejemplo.datos.tutor, tutorId: randomUUID(), nombre: 'Carlos' },
      }),
    );
    expect(
      await prisma.hospitalizacion.findUniqueOrThrow({
        where: { clinicaId_id: { clinicaId, id: estancia.id } },
      }),
    ).toEqual(estancia);
  });

  it('T019 VACUNA_APLICADA tardía conserva el contacto anterior hasta el siguiente cambio', async () => {
    const cita = await crearCita();
    await entregar(avisoTutor());
    expect(await leerCita(cita)).toMatchObject({ tutorEmail: ejemplo.datos.tutor.email });
    const sobre = {
      ...ejemploVacunaAplicada,
      eventoId: randomUUID(),
      clinicaId,
      datos: {
        ...ejemploVacunaAplicada.datos,
        aplicacionId: randomUUID(),
        sedeId,
        mascota: { ...ejemploVacunaAplicada.datos.mascota, mascotaId },
        tutor: { ...ejemploVacunaAplicada.datos.tutor, tutorId, email: 'anterior@example.com' },
      },
    };
    eventos.add(sobre.eventoId);
    await publicador.publicar('pacientes.vacuna.aplicada', sobre);
    await esperarEntrega(sobre.eventoId, 1, entregasVacuna);
    expect(await registro(sobre.eventoId)).toMatchObject({ estado: 'PROCESADO' });
    const aviso = await prisma.avisoVacuna.findUniqueOrThrow({
      where: { clinicaId_aplicacionId: { clinicaId, aplicacionId: sobre.datos.aplicacionId } },
    });
    expect(aviso).toMatchObject({ tutorEmail: 'anterior@example.com' });
    await entregar(avisoTutor({ actualizadoEn: '2026-12-03T10:01:00-05:00' }));
    expect(await leerAviso(aviso)).toMatchObject({ tutorEmail: ejemplo.datos.tutor.email });
  });

  it('aísla las clínicas con los mismos UUID de cita, aviso, tutor y mascota', async () => {
    const cita = await crearCita();
    const aviso = await crearAviso();
    const otraCita = await crearCita({ clinicaId: otraClinicaId, id: cita.id });
    const otroAviso = await crearAviso({
      clinicaId: otraClinicaId,
      id: aviso.id,
      aplicacionId: aviso.aplicacionId,
    });
    await entregar(avisoTutor());
    expect(await leerCita(cita)).toMatchObject({ aceptaRecordatorios: false });
    expect(await leerAviso(aviso)).toMatchObject({ aceptaRecordatorios: false });
    expect(await leerCita(otraCita)).toEqual(otraCita);
    expect(await leerAviso(otroAviso)).toEqual(otroAviso);
  });

  it('marca PROCESADO si el tutor no tiene copias', async () => {
    await entregar(avisoTutor());
    expect(await prisma.cita.count({ where: { clinicaId } })).toBe(0);
    expect(await prisma.avisoVacuna.count({ where: { clinicaId } })).toBe(0);
    expect((await canal.checkQueue(colas.dlq)).messageCount).toBe(0);
  });

  it('registra RECHAZADO y manda directo a la DLQ el sobre sin clínica', async () => {
    const sobre = avisoTutor();
    const invalido: Partial<SobreTutorActualizado> = { ...sobre };
    delete invalido.clinicaId;
    await publicador.publicar(routingKey, invalido as SobreTutorActualizado);
    await esperarEntrega(sobre.eventoId);
    expect(await registro(sobre.eventoId)).toMatchObject({
      estado: 'RECHAZADO',
      codigoError: 'SOBRE_INVALIDO',
    });
    const dlq = await sacarMensaje(colas.dlq, sobre.eventoId);
    expect(dlq.properties.headers).toMatchObject({ 'x-estado': 'RECHAZADO' });
    expect(dlq.properties.headers).not.toHaveProperty(CABECERA_REINTENTOS);
    expect((await canal.checkQueue(colas.reintento)).messageCount).toBe(0);
  });

  it.each(['40P01', '40001'])(
    'reintenta SQLSTATE %s y agota a DLQ con REVISION_MANUAL',
    async (codigo) => {
      jest.spyOn(acceso, 'bloquearCitas').mockImplementation(async (_datos, _ahora, tx) => {
        if (codigo === '40P01') {
          await clienteDe(tx)
            .$executeRaw`DO $$ BEGIN RAISE EXCEPTION 'deadlock detected' USING ERRCODE = '40P01'; END $$`;
        } else {
          await clienteDe(tx)
            .$executeRaw`DO $$ BEGIN RAISE EXCEPTION 'could not serialize access due to concurrent update' USING ERRCODE = '40001'; END $$`;
        }
        return [];
      });
      const sobre = avisoTutor();
      await publicador.publicar(routingKey, sobre);
      for (let intento = 1; intento <= 5; intento++) {
        await esperarEntrega(sobre.eventoId, intento);
        expect(await registro(sobre.eventoId)).toBeNull();
        const reintento = await sacarMensaje(colas.reintento, sobre.eventoId);
        expect(reintento.properties.headers).toMatchObject({ [CABECERA_REINTENTOS]: intento });
        expect((await canal.checkQueue(colas.dlq)).messageCount).toBe(0);
        // Devuelve la entrega preservando sus cabeceras, sin esperar los 30 s del TTL.
        await publicarConfirmado(canal, 'agenda.direct', colas.principal, reintento.content, {
          messageId: sobre.eventoId,
          headers: reintento.properties.headers,
        });
      }
      await esperarEntrega(sobre.eventoId, 6);
      const dlq = await sacarMensaje(colas.dlq, sobre.eventoId);
      expect(dlq.properties.headers).toMatchObject({
        [CABECERA_REINTENTOS]: 5,
        'x-estado': 'REVISION_MANUAL',
        'x-codigo-error': 'REINTENTOS_AGOTADOS',
      });
      expect(await registro(sobre.eventoId)).toMatchObject({
        estado: 'REVISION_MANUAL',
        codigoError: 'REINTENTOS_AGOTADOS',
      });
      expect((await canal.checkQueue(colas.reintento)).messageCount).toBe(0);
    },
  );

  it('reprocesa un evento en REVISION_MANUAL y aplica el contacto', async () => {
    const cita = await crearCita();
    const aviso = await crearAviso();
    const sobre = avisoTutor();
    await inbox.registrarEstado({
      eventoId: sobre.eventoId,
      tipoEvento: sobre.tipoEvento,
      cola: colas.principal,
      estado: 'REVISION_MANUAL',
      codigoError: 'REINTENTOS_AGOTADOS',
      motivo: 'Entrega anterior agotada',
    });
    await entregar(sobre);
    expect(await leerCita(cita)).toMatchObject({ aceptaRecordatorios: false });
    expect(await leerAviso(aviso)).toMatchObject({ estado: 'SIN_AUTORIZACION' });
    expect(await registro(sobre.eventoId)).toMatchObject({ codigoError: null, motivo: null });
    expect((await canal.checkQueue(colas.dlq)).messageCount).toBe(0);
  });

  it('registra REVISION_MANUAL y envía a la DLQ una violación permanente de datos', async () => {
    const cita = await crearCita();
    jest.spyOn(acceso, 'actualizarCitas').mockImplementation(async (_datos, _ids, tx) => {
      await clienteDe(tx).$executeRaw`
        UPDATE cita SET estado = 'INVALIDO' WHERE clinica_id = ${clinicaId}::uuid AND id = ${cita.id}::uuid
      `;
    });
    const sobre = avisoTutor();
    await publicador.publicar(routingKey, sobre);
    await esperarEntrega(sobre.eventoId);
    const estado = { estado: 'REVISION_MANUAL', codigoError: 'ERROR_PERMANENTE_DE_DATOS' };
    expect(await registro(sobre.eventoId)).toMatchObject(estado);
    const dlq = await sacarMensaje(colas.dlq, sobre.eventoId);
    expect(dlq.properties.headers).toMatchObject({
      'x-estado': estado.estado,
      'x-codigo-error': estado.codigoError,
    });
    expect(await leerCita(cita)).toEqual(cita);
    expect((await canal.checkQueue(colas.reintento)).messageCount).toBe(0);
  });

  it('T020 NFR-001: publica y confirma el cambio en menos de 5 s', async () => {
    const cita = await crearCita();
    const aviso = await crearAviso();
    const inicio = performance.now();
    await entregar(avisoTutor());
    expect(await leerCita(cita)).toMatchObject({ aceptaRecordatorios: false });
    expect(await leerAviso(aviso)).toMatchObject({ estado: 'SIN_AUTORIZACION' });
    expect(performance.now() - inicio).toBeLessThan(5_000);
  });

  it('T021 SC-001: M2-017 no envía por cita ni por vacuna después del retiro', async () => {
    const cita = await crearCita();
    const aviso = await crearAviso();
    await prisma.datosClinica.create({
      data: { clinicaId, nombreComercial: 'Clínica', zonaHoraria, sincronizadoEn: ahora },
    });
    await prisma.datosSede.create({
      data: {
        clinicaId,
        sedeId,
        nombre: 'Sede',
        direccion: 'Calle 10',
        activa: true,
        sincronizadoEn: ahora,
      },
    });
    const accesoEnvios = new PrismaEnvioRecordatorioRepository(prisma);
    for (const [tipo, referenciaId] of [
      ['CITA', cita.id],
      ['VACUNA', aviso.id],
    ] as const) {
      const candidato = (await accesoEnvios.listar(tipo, ahora, 100)).find(
        (fila) => fila.clinicaId === clinicaId && fila.referenciaId === referenciaId,
      );
      if (!candidato || candidato.programadoPara === null)
        throw new Error(`Falta candidato de ${tipo}.`);
      expect(
        decidirRecordatorio({ ...candidato, programadoPara: candidato.programadoPara }, ahora),
      ).toBe('ENVIAR');
    }
    await entregar(avisoTutor());
    const enviar = jest.fn().mockResolvedValue(undefined);
    const servicio = new EnviarRecordatoriosService(accesoEnvios, { enviar }, () => ahora);
    await expect(servicio.ejecutar()).resolves.toEqual({ mensajesFallidos: 0 });
    expect(enviar).not.toHaveBeenCalled();
    expect(await prisma.envioRecordatorio.count({ where: { clinicaId } })).toBe(0);
  });
});
