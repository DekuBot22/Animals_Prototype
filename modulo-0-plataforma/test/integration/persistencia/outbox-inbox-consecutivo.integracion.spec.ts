// Feature BASE
// Integración con PostgreSQL REAL (TEST_DATABASE_URL, con `prisma migrate deploy` ya aplicado):
// En M0 solo se prueban los consecutivos sin huecos.
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { ProcesarEventoService } from '../../../src/application/services/procesar-evento.service';
import { RelevoOutboxService } from '../../../src/application/services/relevo-outbox.service';
import { construirSobre } from '../../../src/domain/model/shared/sobre-evento';
import { OutboxRepository } from '../../../src/infrastructure/adapters/out/messaging/outbox.repository';
import { ConsecutivoService } from '../../../src/infrastructure/adapters/out/persistence/consecutivo.service';
import { EventoProcesadoRepository } from '../../../src/infrastructure/adapters/out/persistence/evento-procesado.repository';
import { TransaccionPrisma } from '../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { MODULO_PRUEBA as MODULO } from '../../support/modulo-prueba';
import { PublicadorFalso } from '../../support/dobles';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';
import { CLINICA_A } from '../../support/tokens';

const CORRELACION = '99999999-9999-4999-8999-999999999999';
const sobreAlta = () =>
  construirSobre({
    tipoEvento: 'ALTA_REGISTRADA',
    moduloOrigen: MODULO.codigoOrigen,
    clinicaId: CLINICA_A,
    correlacionId: CORRELACION,
    datos: { total: '120000.00' },
  });

describeConBaseDeDatos('PostgreSQL: outbox, inbox y consecutivos', () => {
  let prisma: PrismaClient;
  let transaccion: TransaccionPrisma;

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    transaccion = new TransaccionPrisma(prisma);
    // contador_consecutivo no está en todas las instancias: la prueba la crea si falta.
    await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS contador_consecutivo (
      clinica_id UUID NOT NULL, tipo TEXT NOT NULL, ultimo_valor INTEGER NOT NULL DEFAULT 0,
      actualizado_en TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (clinica_id, tipo))`);
  });

  beforeEach(async () => {
    await prisma.$executeRaw`TRUNCATE contador_consecutivo`;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // M0 no publica eventos y su migración base no crea outbox_evento.
  describe.skip('outbox', () => {
    const outbox = new OutboxRepository(MODULO);

    it('el evento se guarda en la misma transacción que el cambio: si la transacción falla, no queda', async () => {
      await expect(
        transaccion.ejecutar(async (tx) => {
          await outbox.agregar(sobreAlta(), tx);
          throw new Error('falló el cambio de negocio');
        }),
      ).rejects.toThrow('falló el cambio de negocio');
      expect(await prisma.$queryRaw`SELECT 1 FROM outbox_evento`).toHaveLength(0);
    });

    it('agregar + relevo: publica una vez, marca publicado_en e intentos', async () => {
      const sobre = sobreAlta();
      await transaccion.ejecutar((tx) => outbox.agregar(sobre, tx));
      const publicador = new PublicadorFalso();
      const relevo = new RelevoOutboxService(transaccion, outbox, publicador);

      expect(await relevo.ejecutarCiclo()).toEqual({ publicados: 1, fallidos: 0 });
      expect(await relevo.ejecutarCiclo()).toEqual({ publicados: 0, fallidos: 0 });

      expect(publicador.publicados[0]).toMatchObject({ routingKey: 'agenda.alta.registrada' });
      const [fila] = await prisma.$queryRaw<
        Array<{
          publicado_en: Date | null;
          intentos: number;
          ultimo_error: string | null;
          sobre: unknown;
        }>
      >`SELECT publicado_en, intentos, ultimo_error, sobre FROM outbox_evento`;
      expect(fila.publicado_en).not.toBeNull();
      expect(fila.intentos).toBe(1);
      expect(fila.ultimo_error).toBeNull();
      expect(fila.sobre).toEqual(sobre);
    });

    it('si el broker falla, deja intentos y ultimo_error y el siguiente ciclo lo publica', async () => {
      await transaccion.ejecutar((tx) => outbox.agregar(sobreAlta(), tx));
      const publicador = new PublicadorFalso();
      publicador.fallosPendientes = 1;
      const relevo = new RelevoOutboxService(transaccion, outbox, publicador);

      expect(await relevo.ejecutarCiclo()).toEqual({ publicados: 0, fallidos: 1 });
      const [pendiente] = await prisma.$queryRaw<
        Array<{ intentos: number; ultimo_error: string }>
      >`SELECT intentos, ultimo_error FROM outbox_evento`;
      expect(pendiente).toEqual({ intentos: 1, ultimo_error: 'RabbitMQ no confirmó' });
      expect(await relevo.ejecutarCiclo()).toEqual({ publicados: 1, fallidos: 0 });
    });

    it('dos relevos en paralelo no publican el mismo evento dos veces (FOR UPDATE SKIP LOCKED)', async () => {
      for (let i = 0; i < 20; i += 1)
        await transaccion.ejecutar((tx) => outbox.agregar(sobreAlta(), tx));
      const publicadorLento = (): PublicadorFalso => {
        const p = new PublicadorFalso();
        const original = p.publicar.bind(p);
        p.publicar = async (rk, s) => {
          await new Promise((r) => setTimeout(r, 5));
          return original(rk, s);
        };
        return p;
      };
      const [a, b] = [publicadorLento(), publicadorLento()];
      await Promise.all([
        new RelevoOutboxService(transaccion, outbox, a, {
          tamanoLote: 10,
          timeoutTransaccionMs: 30000,
        }).ejecutarCiclo(),
        new RelevoOutboxService(transaccion, outbox, b, {
          tamanoLote: 10,
          timeoutTransaccionMs: 30000,
        }).ejecutarCiclo(),
      ]);
      const ids = [...a.publicados, ...b.publicados].map((p) => p.sobre.eventoId);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toHaveLength(20);
    });

    it('evento_id es único: el mismo sobre no entra dos veces', async () => {
      const sobre = sobreAlta();
      await transaccion.ejecutar((tx) => outbox.agregar(sobre, tx));
      await expect(transaccion.ejecutar((tx) => outbox.agregar(sobre, tx))).rejects.toThrow();
    });
  });

  // M0 no consume eventos y su migración base no crea evento_procesado.
  describe.skip('inbox (evento_procesado)', () => {
    const eventos = (): EventoProcesadoRepository => new EventoProcesadoRepository(prisma);
    const sobreRecibido = () => ({
      ...sobreAlta(),
      tipoEvento: 'ATENCION_FINALIZADA',
      moduloOrigen: 'PACIENTES',
    });
    const cola = 'agenda.atencion-finalizada';

    it('efecto y evento_procesado en la misma transacción: si el efecto falla, no queda el registro', async () => {
      const procesador = new ProcesarEventoService(transaccion, eventos());
      const sobre = sobreRecibido();
      const r = await procesador.procesar(
        JSON.stringify(sobre),
        { cola, reintentos: 0 },
        async () => {
          throw new Error('falló el efecto');
        },
      );
      expect(r.accion).toBe('REINTENTAR');
      expect(await prisma.$queryRaw`SELECT 1 FROM evento_procesado`).toHaveLength(0);
    });

    it('el mismo evento entregado varias veces EN PARALELO aplica el efecto una sola vez', async () => {
      const procesador = new ProcesarEventoService(transaccion, eventos());
      const sobre = sobreRecibido();
      let efectos = 0;
      const entregas = await Promise.all(
        Array.from({ length: 6 }, () =>
          procesador.procesar(JSON.stringify(sobre), { cola, reintentos: 0 }, async () => {
            efectos += 1;
            await new Promise((r) => setTimeout(r, 20));
          }),
        ),
      );
      expect(efectos).toBe(1);
      expect(entregas.every((e) => e.accion === 'ACK')).toBe(true);
      const [fila] = await prisma.$queryRaw<
        Array<{ estado: string }>
      >`SELECT estado FROM evento_procesado`;
      expect(fila.estado).toBe('PROCESADO');
    });

    it('RECHAZADO y REVISION_MANUAL se registran con código y motivo, y un REVISION_MANUAL se reprocesa', async () => {
      const repo = eventos();
      const procesador = new ProcesarEventoService(transaccion, repo);
      const sobre = sobreRecibido();
      await procesador.procesar(JSON.stringify(sobre), { cola, reintentos: 5 }, async () => {
        throw new Error('base caída');
      });
      let [fila] = await prisma.$queryRaw<
        Array<{ estado: string; codigo_error: string; motivo: string }>
      >`SELECT estado, codigo_error, motivo FROM evento_procesado`;
      expect(fila).toEqual({
        estado: 'REVISION_MANUAL',
        codigo_error: 'REINTENTOS_AGOTADOS',
        motivo: 'base caída',
      });

      await procesador.procesar(
        JSON.stringify(sobre),
        { cola, reintentos: 0 },
        async () => undefined,
      );
      [fila] = await prisma.$queryRaw`SELECT estado, codigo_error, motivo FROM evento_procesado`;
      expect(fila).toEqual({ estado: 'PROCESADO', codigo_error: null, motivo: null });

      await repo.registrarEstado({
        eventoId: sobre.eventoId,
        tipoEvento: sobre.tipoEvento,
        cola,
        estado: 'RECHAZADO',
        codigoError: 'X',
      });
      [fila] = await prisma.$queryRaw`SELECT estado, codigo_error, motivo FROM evento_procesado`;
      expect(fila.estado).toBe('PROCESADO'); // nunca se pisa un PROCESADO
    });

    it('la restricción de la base rechaza un estado inventado', async () => {
      await expect(
        prisma.$executeRaw`INSERT INTO evento_procesado (evento_id, tipo_evento, cola, estado) VALUES (${randomUUID()}::uuid, 'X', 'c', 'INVENTADO')`,
      ).rejects.toThrow();
    });
  });

  describe('consecutivos', () => {
    const consecutivos = new ConsecutivoService();

    it('numera desde 1 por clínica y tipo, sin mezclar', async () => {
      const otraClinica = randomUUID();
      const numeros = await transaccion.ejecutar(async (tx) => [
        await consecutivos.siguiente(CLINICA_A, 'FACTURA', tx),
        await consecutivos.siguiente(CLINICA_A, 'FACTURA', tx),
        await consecutivos.siguiente(CLINICA_A, 'RECETA', tx),
        await consecutivos.siguiente(otraClinica, 'FACTURA', tx),
      ]);
      expect(numeros).toEqual([1, 2, 1, 1]);
    });

    it('20 transacciones concurrentes obtienen 1..20 sin repetir ni saltar', async () => {
      const numeros = await Promise.all(
        Array.from({ length: 20 }, () =>
          transaccion.ejecutar((tx) => consecutivos.siguiente(CLINICA_A, 'FACTURA', tx)),
        ),
      );
      expect([...numeros].sort((a, b) => a - b)).toEqual(
        Array.from({ length: 20 }, (_, i) => i + 1),
      );
    });

    it('un rollback no deja huecos: el número vuelve a estar disponible (a diferencia de una secuencia)', async () => {
      await transaccion.ejecutar((tx) => consecutivos.siguiente(CLINICA_A, 'FACTURA', tx));
      await expect(
        transaccion.ejecutar(async (tx) => {
          await consecutivos.siguiente(CLINICA_A, 'FACTURA', tx);
          throw new Error('se cae la factura');
        }),
      ).rejects.toThrow();
      expect(
        await transaccion.ejecutar((tx) => consecutivos.siguiente(CLINICA_A, 'FACTURA', tx)),
      ).toBe(2);
    });
  });
});
