// Feature M3-006
import type { ConfirmChannel } from 'amqplib';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as esperar } from 'node:timers/promises';
import { RegistrarCargosDeDispensacionService } from '../../../src/application/services/cargos/registrar-cargos-de-dispensacion.service';
import { RegistrarCargosDeLaAtencionService } from '../../../src/application/services/cargos/registrar-cargos-de-la-atencion.service';
import { RecargosService } from '../../../src/application/services/configuracion/recargos.service';
import { ProcesarEventoService } from '../../../src/application/services/procesar-evento.service';
import { CATEGORIAS_SERVICIO } from '../../../src/domain/model/configuracion/regla-recargo';
import type { SobreEvento } from '../../../src/domain/model/shared/sobre-evento';
import { ContextoPeticionService } from '../../../src/infrastructure/adapters/in/http/contexto/contexto-peticion.service';
import { AtencionFinalizadaConsumer } from '../../../src/infrastructure/adapters/in/messaging/cargos/atencion-finalizada.consumer';
import { ProductosDispensadosConsumer } from '../../../src/infrastructure/adapters/in/messaging/cargos/productos-dispensados.consumer';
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
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { avisoAtencion } from '../../support/atencion-finalizada';
import {
  describeConBaseDeDatos,
  TEST_DATABASE_URL,
  TEST_RABBITMQ_URL,
} from '../../support/integracion';
import { avisoDispensacion } from '../../support/productos-dispensados';

const colas = nombresDeCola('facturacion.productos-dispensados');
const entrega = new Date('2026-12-02T13:30:00Z');
const conBroker = TEST_DATABASE_URL && TEST_RABBITMQ_URL ? describe : describe.skip;
const entorno = {
  databaseUrl: TEST_DATABASE_URL,
  rabbitmqUrl: TEST_RABBITMQ_URL,
  puerto: 3003,
  corsOrigenes: [],
  clientes: [],
};

// Ejercita el mismo efecto del consumidor sin requerir un broker en la suite de PostgreSQL.
class ConsumidorDirecto extends ProductosDispensadosConsumer {
  procesar(sobre: SobreEvento, reintentos = 0) {
    return this.procesador.procesar(
      JSON.stringify(sobre),
      { cola: this.configuracionCola.cola, tipoEsperado: this.tipoEvento, reintentos },
      (evento, tx) => this.efecto(evento, tx),
    );
  }
}
class ConsumidorDeAtencion extends AtencionFinalizadaConsumer {
  procesar(sobre: SobreEvento) {
    return this.procesador.procesar(
      JSON.stringify(sobre),
      { cola: this.configuracionCola.cola, tipoEsperado: this.tipoEvento, reintentos: 0 },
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

describeConBaseDeDatos('M3-006 con PostgreSQL', () => {
  let prisma: PrismaService;
  let consumidor: ConsumidorDirecto;
  let deAtencion: ConsumidorDeAtencion;
  let conexion: ConexionRabbit;
  let clinicaId: string;
  let otra: string;
  const ids = new Set<string>();
  const fallos: unknown[] = [];
  beforeAll(async () => {
    prisma = new PrismaService(entorno);
    await prisma.$connect();
    const tx = new TransaccionPrisma(prisma);
    const recargos = new RecargosService(
      new PrismaReglaRecargoRepository(prisma),
      new PrismaFestivoRepository(prisma),
      tx,
    );
    const procesador = new ProcesarEventoService(tx, new EventoProcesadoRepository(prisma), {
      esErrorPermanente(error) {
        fallos.push(error);
        return esErrorPermanentePrisma(error);
      },
    });
    conexion = new ConexionRabbit(entorno, fabricaAmqpReal);
    const cargos = new PrismaCargoRepository();
    consumidor = new ConsumidorDirecto(
      conexion,
      procesador,
      new ContextoPeticionService(),
      new RegistrarCargosDeDispensacionService(cargos),
    );
    deAtencion = new ConsumidorDeAtencion(
      conexion,
      procesador,
      new ContextoPeticionService(),
      new RegistrarCargosDeLaAtencionService(cargos, recargos),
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
    await prisma.eventoProcesado.deleteMany({ where: { eventoId: { in: [...ids] } } });
  });
  function aviso(id = clinicaId) {
    const eventoId = randomUUID();
    ids.add(eventoId);
    return { ...avisoDispensacion(), clinicaId: id, eventoId };
  }
  const cargos = (id = clinicaId) =>
    prisma.cargo.findMany({
      where: { clinicaId: id },
      orderBy: [{ origen: 'asc' }, { origenId: 'asc' }, { origenLinea: 'asc' }],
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
  function nocturnaParaTodas() {
    const usuario = randomUUID();
    return prisma.reglaRecargo.create({
      data: {
        clinicaId,
        tipo: 'NOCTURNO',
        activa: true,
        categoriasServicio: [...CATEGORIAS_SERVICIO],
        porcentaje: '30.00',
        horaInicio: new Date('1970-01-01T19:00:00Z'),
        horaFin: new Date('1970-01-01T07:00:00Z'),
        creadoPor: usuario,
        actualizadoPor: usuario,
        creadoEn: entrega,
        actualizadoEn: entrega,
      },
    });
  }

  it('Cargo: 14 tabletas de amoxicilina a 1200 dejan un cargo PRODUCTO de 14 × 1200', async () => {
    const sobre = aviso();
    await procesado(sobre);
    const { datos } = sobre;
    const filas = await cargos();
    expect(filas).toMatchObject([
      {
        clinicaId,
        sedeId: datos.sedeId,
        origen: 'DISPENSACION',
        origenId: datos.dispensacionId,
        origenLinea: datos.items[0].lineaId,
        tipo: 'PRODUCTO',
        hospitalizacionId: null,
        tutorId: datos.tutor.tutorId,
        tutorNombre: 'Ana Pérez',
        tutorTipoDocumento: 'CC',
        tutorNumeroDocumento: '1082345678',
        mascotaId: datos.mascota.mascotaId,
        mascotaNombre: 'Luna',
        codigo: null,
        descripcion: 'Amoxicilina 250 mg tabletas',
        categoriaServicio: null,
        categoriaImpuesto: 'EXCLUIDO',
        recargoTipo: null,
        recargoPorcentaje: null,
        recargoValor: null,
        fechaServicio: entrega,
        estado: 'PENDIENTE',
        facturaId: null,
        creadoEn: expect.any(Date),
      },
    ]);
    expect([filas[0].cantidad.toFixed(2), filas[0].precioUnitario.toFixed(2)]).toEqual([
      '14.00',
      '1200.00',
    ]);
  });

  it('Dispensación parcial: dos entregas de la misma receta dejan los cargos de cada una', async () => {
    const primera = aviso();
    const segunda = aviso();
    // Misma receta y misma sede; la segunda entrega repite el lineaId de la primera y suma otra línea.
    segunda.datos.dispensacionId = randomUUID();
    segunda.datos.dispensadaEn = '2026-12-03T09:00:00-05:00';
    segunda.datos.items.push({
      ...segunda.datos.items[0],
      lineaId: randomUUID(),
      nombre: 'Meloxicam 15 mg tabletas',
    });
    await procesado(primera);
    await procesado(segunda);
    const filas = await cargos();
    expect(filas).toHaveLength(3);
    expect(
      filas.filter((f) => f.origenId === primera.datos.dispensacionId).map((f) => f.origenLinea),
    ).toEqual([primera.datos.items[0].lineaId]);
    expect(
      filas.filter((f) => f.origenId === segunda.datos.dispensacionId).map((f) => f.origenLinea),
    ).toEqual(segunda.datos.items.map((i) => i.lineaId).sort());
    expect(segunda.datos.recetaId).toBe(primera.datos.recetaId);
  });

  it('Reenvío: el mismo eventoId y otro eventoId con la misma dispensación no duplican nada', async () => {
    const sobre = aviso();
    await procesado(sobre);
    const iniciales = await cargos();
    expect(iniciales).toHaveLength(1);
    expect(await consumidor.procesar(sobre)).toMatchObject({ accion: 'ACK', duplicado: true });
    const otroEvento = aviso();
    otroEvento.datos.items[0].precioBase = '1.00';
    otroEvento.datos.items[0].nombre = 'Otro nombre';
    await procesado(otroEvento);
    expect(await cargos()).toEqual(iniciales);
  });

  it('T014 el producto no lleva recargo aunque haya una regla nocturna activa y la entrega sea de noche', async () => {
    await nocturnaParaTodas();
    const sobre = aviso();
    sobre.datos.dispensadaEn = '2026-12-02T22:30:00-05:00';
    await procesado(sobre);
    expect(await cargos()).toMatchObject([
      {
        tipo: 'PRODUCTO',
        categoriaServicio: null,
        recargoTipo: null,
        recargoPorcentaje: null,
        recargoValor: null,
        fechaServicio: new Date('2026-12-03T03:30:00Z'),
      },
    ]);
  });

  it.each([
    'línea cuyo total no cabe en numeric(12,2)',
    'carácter nulo en tutor.nombre',
    'cantidad cero',
    'moduloOrigen de otro módulo',
  ])('un aviso inválido (%s) queda RECHAZADO sin reintentos ni cargos', async (caso) => {
    const sobre = aviso();
    sobre.datos.items.push({
      ...sobre.datos.items[0],
      lineaId: randomUUID(),
    });
    if (caso.startsWith('línea')) {
      Object.assign(sobre.datos.items[1], { cantidad: '2', precioBase: '6000000000.00' });
    } else if (caso.startsWith('carácter')) {
      sobre.datos.tutor.nombre = 'Ana\u0000 Pérez';
    } else if (caso === 'cantidad cero') {
      sobre.datos.items[1].cantidad = '0';
    } else {
      sobre.moduloOrigen = 'PACIENTES';
    }
    expect(await consumidor.procesar(sobre)).toMatchObject({ accion: 'DLQ', estado: 'RECHAZADO' });
    expect(await registro(sobre.eventoId)).toMatchObject({ estado: 'RECHAZADO' });
    expect(await cargos()).toEqual([]);
  });

  it('Aislamiento entre clínicas con la misma dispensación y las mismas líneas', async () => {
    await procesado(aviso());
    const ajeno = aviso(otra);
    ajeno.datos.tutor.nombre = 'Otro tutor';
    await procesado(ajeno);
    expect(await cargos()).toMatchObject([{ tutorNombre: 'Ana Pérez' }]);
    expect(await cargos(otra)).toMatchObject([{ tutorNombre: 'Otro tutor' }]);
  });

  it('Convive con M3-004: una atención y una dispensación con el mismo identificador dejan sus dos cargos', async () => {
    const dispensacion = aviso();
    const atencion = { ...avisoAtencion(), clinicaId, eventoId: randomUUID() };
    ids.add(atencion.eventoId);
    // Mismo origen_id y mismo origen_linea: solo cambia el origen.
    atencion.datos.atencionId = dispensacion.datos.dispensacionId;
    atencion.datos.servicios[0].lineaId = dispensacion.datos.items[0].lineaId;
    atencion.datos.insumos = [];
    expect(await deAtencion.procesar(atencion)).toMatchObject({ estado: 'PROCESADO' });
    await procesado(dispensacion);
    expect((await cargos()).map((f) => [f.origen, f.tipo])).toEqual([
      ['ATENCION', 'SERVICIO'],
      ['DISPENSACION', 'PRODUCTO'],
    ]);
  });

  it.each(['mismo eventoId', 'distintos eventoId y orden inverso'])(
    'Concurrencia con %s',
    async (caso) => {
      const primero = aviso();
      primero.datos.items.push({
        ...primero.datos.items[0],
        lineaId: 'bbbbbbbb-2222-4333-8444-555555555555',
        nombre: 'Segundo producto',
      });
      const segundo = caso === 'mismo eventoId' ? primero : aviso();
      if (segundo !== primero) segundo.datos.items = [...primero.datos.items].reverse();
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
        primero.datos.items.map((l) => l.lineaId).sort(),
      );
    },
    30000,
  );

  it('NFR-001 y SC-001 procesa el ejemplo en menos de 5 s y deja su cargo', async () => {
    const sobre = aviso();
    const inicio = performance.now();
    const resultado = await consumidor.procesar(sobre);
    expect(performance.now() - inicio).toBeLessThan(5000);
    expect(resultado.accion).toBe('ACK');
    expect((await cargos()).map((f) => f.origenLinea)).toEqual([sobre.datos.items[0].lineaId]);
  }, 15000);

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
        'farmacia.productos.dispensados',
        Buffer.from(JSON.stringify(sobre)),
        { messageId: sobre.eventoId, persistent: true, contentType: 'application/json' },
      );
      await hasta(
        async () =>
          !!(await prisma.eventoProcesado.findUnique({ where: { eventoId: sobre.eventoId } })),
      );
    }
    it('T003 declara las tres colas y procesa el ejemplo publicado', async () => {
      for (const cola of Object.values(colas))
        expect((await canal.checkQueue(cola)).queue).toBe(cola);
      const sobre = aviso();
      await publicar(sobre);
      expect(await registro(sobre.eventoId)).toMatchObject({
        estado: 'PROCESADO',
        cola: colas.principal,
      });
      expect(await cargos()).toMatchObject([
        { tipo: 'PRODUCTO', origen: 'DISPENSACION', origenLinea: sobre.datos.items[0].lineaId },
      ]);
    }, 15000);
    it('Sin clinicaId llega a facturacion.productos-dispensados.dlq como RECHAZADO', async () => {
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
