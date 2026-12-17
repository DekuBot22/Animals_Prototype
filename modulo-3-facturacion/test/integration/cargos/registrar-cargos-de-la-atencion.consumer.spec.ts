// Feature M3-004
import type { ConfirmChannel } from 'amqplib';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as esperar } from 'node:timers/promises';
import { RegistrarCargosDeLaAtencionService } from '../../../src/application/services/cargos/registrar-cargos-de-la-atencion.service';
import { RecargosService } from '../../../src/application/services/configuracion/recargos.service';
import { ProcesarEventoService } from '../../../src/application/services/procesar-evento.service';
import type { SobreEvento } from '../../../src/domain/model/shared/sobre-evento';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { AtencionFinalizadaConsumer } from '../../../src/infrastructure/adapters/in/messaging/cargos/atencion-finalizada.consumer';
import {
  ConexionRabbit,
  fabricaAmqpReal,
} from '../../../src/infrastructure/adapters/out/messaging/conexion-rabbit';
import { publicarConfirmado } from '../../../src/infrastructure/adapters/out/messaging/publicador-rabbit';
import { nombresDeCola } from '../../../src/infrastructure/adapters/out/messaging/topologia';
import { PrismaCargoRepository } from '../../../src/infrastructure/adapters/out/persistence/cargos/prisma-cargo.repository';
import { esErrorPermanentePrisma } from '../../../src/infrastructure/adapters/out/persistence/clasificacion-errores-prisma';
import { PrismaFestivoRepository } from '../../../src/infrastructure/adapters/out/persistence/configuracion/prisma-festivo.repository';
import { PrismaReglaRecargoRepository } from '../../../src/infrastructure/adapters/out/persistence/configuracion/prisma-regla-recargo.repository';
import { EventoProcesadoRepository } from '../../../src/infrastructure/adapters/out/persistence/evento-procesado.repository';
import { PrismaService } from '../../../src/infrastructure/adapters/out/persistence/prisma.service';
import {
  clienteDe,
  TransaccionPrisma,
} from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { avisoAtencion } from '../../support/atencion-finalizada';
import {
  describeConBaseDeDatos,
  TEST_DATABASE_URL,
  TEST_RABBITMQ_URL,
} from '../../support/integracion';

const colas = nombresDeCola('facturacion.atencion-finalizada');
const instante = new Date('2026-12-02T03:55:00Z');
const conBroker = TEST_DATABASE_URL && TEST_RABBITMQ_URL ? describe : describe.skip;
const entorno = {
  databaseUrl: TEST_DATABASE_URL,
  rabbitmqUrl: TEST_RABBITMQ_URL,
  puerto: 3003,
  corsOrigenes: [],
  clientes: [],
};

// Ejercita el mismo efecto del consumidor sin requerir un broker en la suite de PostgreSQL.
class ConsumidorDirecto extends AtencionFinalizadaConsumer {
  procesar(sobre: SobreEvento, reintentos = 0) {
    return this.procesador.procesar(
      JSON.stringify(sobre),
      { cola: this.configuracionCola.cola, tipoEsperado: this.tipoEvento, reintentos },
      (evento, tx) => this.efecto(evento, tx),
    );
  }
}

async function hasta(condicion: () => boolean | Promise<boolean>) {
  const limite = performance.now() + 10000;
  while (!(await condicion())) {
    if (performance.now() > limite) throw new Error('No se recibió la entrega esperada.');
    await esperar(20);
  }
}

describeConBaseDeDatos('M3-004 con PostgreSQL', () => {
  let prisma: PrismaService;
  let consumidor: ConsumidorDirecto;
  let procesador: ProcesarEventoService;
  let conexion: ConexionRabbit;
  let recargos: RecargosService;
  let clinicaId: string;
  let otra: string;
  const ids = new Set<string>();
  const fallos: unknown[] = [];
  beforeAll(async () => {
    prisma = new PrismaService(entorno);
    await prisma.$connect();
    const tx = new TransaccionPrisma(prisma);
    recargos = new RecargosService(
      new PrismaReglaRecargoRepository(prisma),
      new PrismaFestivoRepository(prisma),
      tx,
    );
    procesador = new ProcesarEventoService(tx, new EventoProcesadoRepository(prisma), {
      esErrorPermanente(error) {
        fallos.push(error);
        return esErrorPermanentePrisma(error);
      },
    });
    conexion = new ConexionRabbit(entorno, fabricaAmqpReal);
    consumidor = new ConsumidorDirecto(
      conexion,
      procesador,
      new ContextoPeticionService(),
      new RegistrarCargosDeLaAtencionService(new PrismaCargoRepository(), recargos),
    );
  }, 60000);
  afterAll(async () => {
    try {
      await conexion?.onModuleDestroy();
    } finally {
      await prisma?.$disconnect();
    }
  }, 60000);
  beforeEach(() => {
    clinicaId = randomUUID();
    otra = randomUUID();
    ids.clear();
    fallos.length = 0;
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    if (!prisma || !clinicaId) return;
    const where = { clinicaId: { in: [clinicaId, otra] } };
    await prisma.cargo.deleteMany({ where });
    await prisma.reglaRecargo.deleteMany({ where });
    await prisma.festivo.deleteMany({ where });
    await prisma.eventoProcesado.deleteMany({ where: { eventoId: { in: [...ids] } } });
  });
  function aviso(id = clinicaId) {
    const eventoId = randomUUID();
    ids.add(eventoId);
    return { ...avisoAtencion(), clinicaId: id, eventoId };
  }
  const cargos = (id = clinicaId) =>
    prisma.cargo.findMany({
      where: { clinicaId: id },
      orderBy: [{ origenId: 'asc' }, { origenLinea: 'asc' }],
    });
  const registro = (eventoId: string) =>
    prisma.eventoProcesado.findUniqueOrThrow({ where: { eventoId } });
  async function procesado(sobre: SobreEvento) {
    expect(await consumidor.procesar(sobre)).toMatchObject({ accion: 'ACK', estado: 'PROCESADO' });
    expect(await registro(sobre.eventoId)).toMatchObject({
      estado: 'PROCESADO',
      cola: colas.principal,
    });
  }
  function regla(tipo: 'NOCTURNO' | 'FESTIVO' = 'NOCTURNO') {
    const usuario = randomUUID();
    return prisma.reglaRecargo.create({
      data: {
        clinicaId,
        tipo,
        activa: true,
        categoriasServicio: ['URGENCIA'],
        creadoPor: usuario,
        actualizadoPor: usuario,
        creadoEn: instante,
        actualizadoEn: instante,
        ...(tipo === 'NOCTURNO'
          ? {
              porcentaje: '30.00',
              horaInicio: new Date('1970-01-01T19:00:00Z'),
              horaFin: new Date('1970-01-01T07:00:00Z'),
            }
          : { porcentaje: '25.00', incluyeDomingos: false }),
      },
    });
  }
  it('Cargos', async () => {
    const sobre = aviso();
    await procesado(sobre);
    const filas = await cargos();
    const { datos } = sobre;
    const comunes = {
      clinicaId,
      sedeId: datos.sedeId,
      estado: 'PENDIENTE',
      origen: 'ATENCION',
      origenId: datos.atencionId,
      hospitalizacionId: null,
      tutorId: datos.tutor.tutorId,
      tutorNombre: 'Ana Pérez',
      tutorTipoDocumento: 'CC',
      tutorNumeroDocumento: '1082345678',
      mascotaId: datos.mascota.mascotaId,
      mascotaNombre: 'Luna',
      fechaServicio: instante,
      recargoTipo: null,
      recargoValor: null,
      recargoPorcentaje: null,
      creadoEn: expect.any(Date),
    };
    expect(filas).toMatchObject([
      {
        ...comunes,
        tipo: 'SERVICIO',
        origenLinea: datos.servicios[0].lineaId,
        codigo: 'URG-001',
        descripcion: 'Consulta de urgencia',
        categoriaServicio: 'URGENCIA',
        categoriaImpuesto: 'GENERAL',
      },
      {
        ...comunes,
        tipo: 'PRODUCTO',
        origenLinea: datos.insumos[0].lineaId,
        codigo: null,
        descripcion: 'Meloxicam inyectable 2 ml',
        categoriaServicio: null,
        categoriaImpuesto: 'EXCLUIDO',
      },
    ]);
    expect(filas.map((f) => [f.cantidad.toFixed(2), f.precioUnitario.toFixed(2)])).toEqual([
      ['1.00', '95000.00'],
      ['1.00', '18000.00'],
    ]);
  });
  it('Recargo', async () => {
    await regla();
    await procesado(aviso());
    const [servicio, insumo] = await cargos();
    expect(servicio.recargoTipo).toBe('NOCTURNO');
    expect(servicio.recargoPorcentaje?.toFixed(2)).toBe('30.00');
    expect(servicio.recargoValor?.toFixed(2)).toBe('28500.00');
    expect(insumo).toMatchObject({
      recargoTipo: null,
      recargoPorcentaje: null,
      recargoValor: null,
    });
  });
  it('Insumo no facturable', async () => {
    const sobre = aviso();
    sobre.datos.insumos[0].facturable = false;
    await procesado(sobre);
    expect(await cargos()).toMatchObject([{ tipo: 'SERVICIO' }]);
  });
  it('Evolución', async () => {
    const sobre = aviso();
    const hospitalizacionId = randomUUID();
    Object.assign(sobre.datos, { tipo: 'EVOLUCION', hospitalizacionId, citaId: null });
    await procesado(sobre);
    expect(await cargos()).toMatchObject([{ hospitalizacionId }, { hospitalizacionId }]);
  });
  it('Reenvío', async () => {
    const sobre = aviso();
    await procesado(sobre);
    const iniciales = await cargos();
    expect(iniciales).toHaveLength(2);
    expect(await consumidor.procesar(sobre)).toMatchObject({ accion: 'ACK', duplicado: true });
    const segundo = aviso();
    segundo.datos.servicios[0].precioBase = '1.00';
    segundo.datos.insumos[0].nombre = 'Otro nombre';
    await procesado(segundo);
    expect(await cargos()).toEqual(iniciales);
  });
  it('T017 calcula por zona del sobre para el mismo instante', async () => {
    await regla();
    const dia = aviso();
    dia.zonaHoraria = 'Asia/Tokyo';
    dia.datos.atencionId = randomUUID();
    await procesado(aviso());
    await procesado(dia);
    const servicios = (await cargos()).filter((f) => f.tipo === 'SERVICIO');
    expect(servicios).toHaveLength(2);
    for (const fila of servicios) {
      expect(fila.fechaServicio).toEqual(instante);
      expect(fila.recargoTipo).toBe(fila.origenId === dia.datos.atencionId ? null : 'NOCTURNO');
    }
  });
  it.each(['insumo inválido', 'zona inválida'])(
    'T018 rechaza sin cargos ni reintentos por %s',
    async (caso) => {
      const sobre = aviso();
      if (caso === 'insumo inválido') sobre.datos.insumos[0].precioBase = '-0.01';
      else sobre.zonaHoraria = 'America/Inexistente';
      const consulta = jest.spyOn(recargos, 'recargo');
      expect(await consumidor.procesar(sobre)).toMatchObject({
        accion: 'DLQ',
        estado: 'RECHAZADO',
      });
      expect(await registro(sobre.eventoId)).toMatchObject({ estado: 'RECHAZADO' });
      expect(consulta).not.toHaveBeenCalled();
      expect(await cargos()).toEqual([]);
    },
  );
  it.each(['línea cuyo total no cabe en numeric(12,2)', 'carácter nulo en tutor.nombre'])(
    'Correcciones de M3-004: %s queda RECHAZADO sin reintentos ni cargos',
    async (caso) => {
      const sobre = aviso();
      if (caso.startsWith('línea')) {
        Object.assign(sobre.datos.insumos[0], { cantidad: '2', precioBase: '6000000000.00' });
      } else {
        sobre.datos.tutor.nombre = 'Ana\u0000 Pérez';
      }
      expect(await consumidor.procesar(sobre)).toMatchObject({
        accion: 'DLQ',
        estado: 'RECHAZADO',
      });
      expect(await registro(sobre.eventoId)).toMatchObject({
        estado: 'RECHAZADO',
        codigoError: 'SOBRE_EVENTO_INVALIDO',
      });
      expect(await cargos()).toEqual([]);
    },
  );
  it('Aislamiento entre clínicas con la misma atención y las mismas líneas', async () => {
    await regla();
    await procesado(aviso());
    const ajeno = aviso(otra);
    ajeno.datos.tutor.nombre = 'Otro tutor';
    await procesado(ajeno);
    expect(await cargos()).toMatchObject([
      { tutorNombre: 'Ana Pérez', recargoTipo: 'NOCTURNO' },
      { tutorNombre: 'Ana Pérez' },
    ]);
    expect(await cargos(otra)).toMatchObject([
      { tutorNombre: 'Otro tutor', recargoTipo: null },
      { tutorNombre: 'Otro tutor' },
    ]);
  });
  it.each(['mismo eventoId', 'distintos eventoId y orden inverso'])(
    'Concurrencia con %s',
    async (caso) => {
      const primero = aviso();
      primero.datos.servicios.push({
        ...primero.datos.servicios[0],
        lineaId: 'bbbbbbbb-2222-4333-8444-555555555555',
        nombre: 'Segundo servicio',
      });
      const segundo = caso === 'mismo eventoId' ? primero : aviso();
      if (segundo !== primero) segundo.datos.servicios = [...primero.datos.servicios].reverse();
      const sobres = [primero, segundo];
      const resultados = await Promise.all(sobres.map((s) => consumidor.procesar(s)));
      expect(resultados.some((r) => r.accion === 'ACK')).toBe(true);
      for (const [i, resultado] of resultados.entries()) {
        const final =
          resultado.accion === 'REINTENTAR'
            ? await consumidor.procesar(sobres[i], resultado.intento)
            : resultado;
        expect(final).toMatchObject({ accion: 'ACK', estado: 'PROCESADO' });
        expect(await registro(sobres[i].eventoId)).toMatchObject({
          estado: 'PROCESADO',
          codigoError: null,
        });
      }
      for (const error of fallos)
        expect(String(error) + JSON.stringify(error)).not.toMatch(/40P01|deadlock|interbloqueo/i);
      expect((await cargos()).map((f) => f.origenLinea)).toEqual(
        [...primero.datos.servicios, ...primero.datos.insumos].map((l) => l.lineaId).sort(),
      );
    },
    30000,
  );
  it('NFR-001 y SC-001 procesa el ejemplo en menos de 5 s con todas las líneas', async () => {
    const sobre = aviso();
    const inicio = performance.now();
    const resultado = await consumidor.procesar(sobre);
    expect(performance.now() - inicio).toBeLessThan(5000);
    expect(resultado.accion).toBe('ACK');
    expect((await cargos()).map((f) => f.origenLinea)).toEqual([
      sobre.datos.servicios[0].lineaId,
      sobre.datos.insumos[0].lineaId,
    ]);
  }, 15000);
  it('M3-002 T027 (SC-002): la urgencia nocturna de un festivo guarda un solo recargo, el mayor', async () => {
    await regla();
    await regla('FESTIVO');
    await prisma.festivo.create({
      data: {
        clinicaId,
        fecha: new Date('2026-12-01T00:00:00Z'),
        nombre: 'Fiesta local',
        origen: 'MANUAL',
        creadoPor: randomUUID(),
        creadoEn: instante,
      },
    });
    // 22:55 del 2026-12-01: cae en la regla nocturna (30 %) y en la festiva (25 %).
    await procesado(aviso());
    const servicios = (await cargos()).filter((f) => f.tipo === 'SERVICIO');
    expect(servicios).toHaveLength(1);
    expect(servicios[0].recargoTipo).toBe('NOCTURNO');
    expect(servicios[0].recargoPorcentaje?.toFixed(2)).toBe('30.00');
    expect(servicios[0].recargoValor?.toFixed(2)).toBe('28500.00');
  });
  it('M3-002 T024 y M3-003 T022 conservan los cargos nocturno y festivo', async () => {
    await regla();
    await regla('FESTIVO');
    await procesado(aviso());
    await prisma.festivo.create({
      data: {
        clinicaId,
        fecha: new Date('2026-12-01T00:00:00Z'),
        nombre: 'Fiesta local',
        origen: 'MANUAL',
        creadoPor: randomUUID(),
        creadoEn: instante,
      },
    });
    const festivo = aviso();
    festivo.datos.atencionId = randomUUID();
    festivo.datos.iniciadaEn = '2026-12-01T12:00:00-05:00';
    await procesado(festivo);
    const antes = await cargos();
    expect(antes).toHaveLength(4);
    expect(
      antes
        .filter((f) => f.tipo === 'SERVICIO')
        .map((f) => [f.recargoTipo, f.recargoPorcentaje?.toFixed(2), f.recargoValor?.toFixed(2)]),
    ).toEqual(
      expect.arrayContaining([
        ['NOCTURNO', '30.00', '28500.00'],
        ['FESTIVO', '25.00', '23750.00'],
      ]),
    );
    expect(
      (
        await prisma.reglaRecargo.updateMany({
          where: { clinicaId },
          data: { porcentaje: '10.00' },
        })
      ).count,
    ).toBe(2);
    expect(await cargos()).toEqual(antes);
    expect(
      (await prisma.reglaRecargo.updateMany({ where: { clinicaId }, data: { activa: false } }))
        .count,
    ).toBe(2);
    expect(await cargos()).toEqual(antes);
    expect((await prisma.festivo.deleteMany({ where: { clinicaId } })).count).toBe(1);
    expect(await cargos()).toEqual(antes);
  });

  conBroker('PostgreSQL y RabbitMQ', () => {
    let canal: ConfirmChannel;
    beforeAll(async () => {
      conexion.onModuleInit();
      await hasta(() => conexion.estaConectada());
      canal = await conexion.crearCanal();
      await consumidor.onModuleInit();
    }, 60000);
    async function publicar(sobre: SobreEvento) {
      await publicarConfirmado(
        canal,
        'veterinaria.events',
        'pacientes.atencion.finalizada',
        Buffer.from(JSON.stringify(sobre)),
        { messageId: sobre.eventoId, persistent: true, contentType: 'application/json' },
      );
      await hasta(
        async () =>
          !!(await prisma.eventoProcesado.findUnique({ where: { eventoId: sobre.eventoId } })),
      );
    }
    it('T004 declara las tres colas y procesa el ejemplo publicado', async () => {
      for (const cola of Object.values(colas))
        expect((await canal.checkQueue(cola)).queue).toBe(cola);
      const sobre = aviso();
      await publicar(sobre);
      expect(await registro(sobre.eventoId)).toMatchObject({
        estado: 'PROCESADO',
        cola: colas.principal,
      });
      expect(await cargos()).toMatchObject([
        { tipo: 'SERVICIO', origenLinea: sobre.datos.servicios[0].lineaId },
        { tipo: 'PRODUCTO', origenLinea: sobre.datos.insumos[0].lineaId },
      ]);
    }, 15000);
    it('T012: revierte los cargos en cada entrega y guarda REVISION_MANUAL tras cinco reintentos', async () => {
      const sobre = aviso();
      const procesar = procesador.procesar.bind(procesador);
      const cargosAntesDelFallo: number[] = [];
      jest.spyOn(procesador, 'procesar').mockImplementation((contenido, opciones, efecto) =>
        procesar(contenido, opciones, async (evento, tx) => {
          await efecto(evento, tx);
          if (evento.eventoId !== sobre.eventoId) return;
          const db = clienteDe(tx);
          cargosAntesDelFallo.push(await db.cargo.count({ where: { clinicaId } }));
          await db.$executeRaw`DO $$ BEGIN RAISE EXCEPTION 'could not serialize access due to concurrent update' USING ERRCODE = '40001'; END $$`;
        }),
      );
      async function comprobarReversion(entrega: number) {
        expect(cargosAntesDelFallo).toHaveLength(entrega);
        expect(cargosAntesDelFallo[entrega - 1]).toBe(2);
        expect(await cargos()).toEqual([]);
      }
      const lectura = await conexion.crearCanal();
      async function cabeceras(cola: string) {
        let headers: Record<string, unknown> = {};
        await hasta(async () => {
          const mensaje = await lectura.get(cola, { noAck: false });
          if (!mensaje || mensaje.properties.messageId !== sobre.eventoId) return false;
          expect(JSON.parse(mensaje.content.toString())).toEqual(sobre);
          headers = mensaje.properties.headers ?? {};
          lectura.ack(mensaje);
          return true;
        });
        return headers;
      }
      try {
        const contenido = Buffer.from(JSON.stringify(sobre));
        const propiedades = {
          messageId: sobre.eventoId,
          persistent: true,
          contentType: 'application/json',
        };
        await publicarConfirmado(
          canal,
          'veterinaria.events',
          'pacientes.atencion.finalizada',
          contenido,
          propiedades,
        );
        for (let intento = 1; intento <= 5; intento++) {
          const headers = await cabeceras(colas.reintento);
          expect(headers['x-retry-count']).toBe(intento);
          await comprobarReversion(intento);
          expect(
            await prisma.eventoProcesado.findUnique({ where: { eventoId: sobre.eventoId } }),
          ).toBeNull();
          // Simula el vencimiento del TTL sin alterar la cuenta del consumidor.
          await publicarConfirmado(canal, 'facturacion.direct', colas.principal, contenido, {
            ...propiedades,
            headers,
          });
        }
        expect(await cabeceras(colas.dlq)).toMatchObject({
          'x-retry-count': 5,
          'x-estado': 'REVISION_MANUAL',
          'x-codigo-error': 'REINTENTOS_AGOTADOS',
        });
        expect(await registro(sobre.eventoId)).toMatchObject({
          cola: colas.principal,
          estado: 'REVISION_MANUAL',
          codigoError: 'REINTENTOS_AGOTADOS',
        });
        await comprobarReversion(6);
      } finally {
        // Devuelve al broker las entregas ajenas que quedaron sin confirmar.
        await lectura.close();
      }
    }, 30_000);
    it('Sin clinicaId llega a facturacion.atencion-finalizada.dlq como RECHAZADO', async () => {
      const sobre = aviso();
      Reflect.deleteProperty(sobre, 'clinicaId');
      await publicar(sobre);
      expect(await registro(sobre.eventoId)).toMatchObject({
        estado: 'RECHAZADO',
        codigoError: 'SOBRE_INVALIDO',
      });
      await hasta(async () => {
        const mensaje = await canal.get(colas.dlq, { noAck: false });
        if (!mensaje || mensaje.properties.messageId !== sobre.eventoId) return false;
        canal.ack(mensaje);
        expect(mensaje.properties.headers).toMatchObject({
          'x-estado': 'RECHAZADO',
          'x-codigo-error': 'SOBRE_INVALIDO',
        });
        expect(mensaje.properties.headers).not.toHaveProperty('x-retry-count');
        return true;
      });
      expect(await cargos()).toEqual([]);
    }, 15000);
  });
});
