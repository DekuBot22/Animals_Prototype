// Feature BASE
// Los adaptadores de persistencia se prueban con un cliente que registra el SQL crudo: aquí no hay
// PostgreSQL. La ejecución real contra la base está en test/integration (se salta sin TEST_DATABASE_URL).
import { OutboxRepository } from '../../../../src/infrastructure/adapters/out/messaging/outbox.repository';
import { ConsecutivoService } from '../../../../src/infrastructure/adapters/out/persistence/consecutivo.service';
import { EventoProcesadoRepository } from '../../../../src/infrastructure/adapters/out/persistence/evento-procesado.repository';
import { TransaccionPrisma } from '../../../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';
import { SobreEventoInvalidoError } from '../../../../src/domain/errors/error-dominio';
import { MODULO_PRUEBA as MODULO } from '../../../support/modulo-prueba';
import { crearClienteSqlFalso } from '../../../support/sql-falso';
import { CLINICA_A } from '../../../support/tokens';
import { sobreAtencionFinalizada } from '../../../support/sobres';
import { construirSobre } from '../../../../src/domain/model/shared/sobre-evento';
import { CORRELACION } from '../../../support/sobres';

const sobreAlta = () =>
  construirSobre({
    tipoEvento: 'ALTA_REGISTRADA',
    moduloOrigen: 'AGENDA',
    clinicaId: CLINICA_A,
    correlacionId: CORRELACION,
    datos: { total: '1.00' },
  });

describe('OutboxRepository', () => {
  it('agregar inserta el sobre completo con la routing key de modulo.config.ts, en la transacción dada', async () => {
    const { tx, llamadas } = crearClienteSqlFalso();
    const sobre = sobreAlta();
    await new OutboxRepository(MODULO).agregar(sobre, tx);

    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].sql).toContain(
      'INSERT INTO outbox_evento (id, evento_id, tipo_evento, routing_key, sobre)',
    );
    expect(llamadas[0].valores[1]).toBe(sobre.eventoId);
    expect(llamadas[0].valores[2]).toBe('ALTA_REGISTRADA');
    expect(llamadas[0].valores[3]).toBe('agenda.alta.registrada');
    expect(JSON.parse(llamadas[0].valores[4] as string)).toEqual(sobre);
  });

  it('rechaza publicar un evento que el servicio no declara', async () => {
    const { tx, llamadas } = crearClienteSqlFalso();
    await expect(
      new OutboxRepository(MODULO).agregar(sobreAtencionFinalizada(), tx),
    ).rejects.toBeInstanceOf(SobreEventoInvalidoError);
    expect(llamadas).toHaveLength(0);
  });

  it('tomarPendientes usa FOR UPDATE SKIP LOCKED, solo pendientes, en orden y con límite', async () => {
    const sobre = sobreAlta();
    const { tx, llamadas } = crearClienteSqlFalso({
      queryRaw: [
        [
          {
            id: 'a',
            eventoId: sobre.eventoId,
            tipoEvento: 'ALTA_REGISTRADA',
            routingKey: 'agenda.alta.registrada',
            sobre,
            intentos: '2',
          },
        ],
      ],
    });
    const filas = await new OutboxRepository(MODULO).tomarPendientes(25, tx);

    expect(llamadas[0].sql).toContain('WHERE publicado_en IS NULL');
    expect(llamadas[0].sql).toContain('ORDER BY creado_en, id');
    expect(llamadas[0].sql).toContain('FOR UPDATE SKIP LOCKED');
    expect(llamadas[0].valores).toEqual([25]);
    expect(filas[0]).toMatchObject({ id: 'a', intentos: 2 });
  });

  it('marcarPublicado fija publicado_en y limpia ultimo_error; registrarFallo suma intentos y guarda el error', async () => {
    const { tx, llamadas } = crearClienteSqlFalso();
    const repo = new OutboxRepository(MODULO);
    await repo.marcarPublicado('uno', tx);
    await repo.registrarFallo('dos', 'sin confirmación', tx);

    expect(llamadas[0].sql).toContain('publicado_en = now()');
    expect(llamadas[0].sql).toContain('ultimo_error = NULL');
    expect(llamadas[0].valores).toEqual(['uno']);
    expect(llamadas[1].sql).toContain('intentos = intentos + 1');
    expect(llamadas[1].valores).toEqual(['sin confirmación', 'dos']);
  });
});

describe('EventoProcesadoRepository', () => {
  it('reclamar inserta PROCESADO con ON CONFLICT y devuelve si reclamó', async () => {
    const reclamado = crearClienteSqlFalso({ executeRaw: [1] });
    const repo = new EventoProcesadoRepository(reclamado.cliente as never);
    expect(await repo.reclamar({ eventoId: 'e1', tipoEvento: 'T' }, 'agenda.x', reclamado.tx)).toBe(
      true,
    );
    expect(reclamado.llamadas[0].sql).toContain('ON CONFLICT (evento_id) DO UPDATE');
    expect(reclamado.llamadas[0].sql).toContain(
      "WHERE evento_procesado.estado = 'REVISION_MANUAL'",
    );
    expect(reclamado.llamadas[0].valores).toEqual(['e1', 'T', 'agenda.x']);

    const duplicado = crearClienteSqlFalso({ executeRaw: [0] });
    expect(
      await new EventoProcesadoRepository(duplicado.cliente as never).reclamar(
        { eventoId: 'e1', tipoEvento: 'T' },
        'c',
        duplicado.tx,
      ),
    ).toBe(false);
  });

  it('registrarEstado nunca pisa un PROCESADO', async () => {
    const { cliente, llamadas } = crearClienteSqlFalso();
    await new EventoProcesadoRepository(cliente as never).registrarEstado({
      eventoId: 'e1',
      tipoEvento: 'T',
      cola: 'c',
      estado: 'RECHAZADO',
      codigoError: 'X',
      motivo: 'porque sí',
    });
    expect(llamadas[0].sql).toContain("WHERE evento_procesado.estado <> 'PROCESADO'");
    expect(llamadas[0].valores).toEqual(['e1', 'T', 'c', 'RECHAZADO', 'X', 'porque sí']);
  });
});

describe('ConsecutivoService', () => {
  it('crea la fila si no existe, la bloquea con FOR UPDATE y suma uno, en ese orden y con la misma transacción', async () => {
    const { tx, llamadas } = crearClienteSqlFalso({
      queryRaw: [[{ ultimo_valor: 41 }], [{ ultimo_valor: 42 }]],
    });
    const numero = await new ConsecutivoService().siguiente(CLINICA_A, 'FACTURA', tx);

    expect(numero).toBe(42);
    expect(llamadas.map((l) => l.sql.split(' ')[0])).toEqual(['INSERT', 'SELECT', 'UPDATE']);
    expect(llamadas[0].sql).toContain('ON CONFLICT (clinica_id, tipo) DO NOTHING');
    expect(llamadas[1].sql).toContain('FOR UPDATE');
    expect(llamadas[2].sql).toContain('ultimo_valor = ultimo_valor + 1');
    for (const llamada of llamadas) expect(llamada.valores).toEqual([CLINICA_A, 'FACTURA']);
  });
});

describe('TransaccionPrisma', () => {
  it('ejecuta el trabajo en $transaction con timeout y le pasa el cliente transaccional', async () => {
    const cliente = { marca: 'tx' };
    const prisma = {
      $transaction: jest.fn(async (fn: (c: unknown) => unknown, _opciones?: unknown) =>
        fn(cliente),
      ),
    };
    const resultado = await new TransaccionPrisma(prisma as never).ejecutar(
      async (tx) => (tx as unknown) === cliente,
      { timeoutMs: 1234 },
    );
    expect(resultado).toBe(true);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 5000,
      timeout: 1234,
    });
  });

  it('propaga el error del trabajo (Prisma hace el rollback)', async () => {
    const prisma = {
      $transaction: jest.fn(async (fn: (c: unknown) => unknown, _opciones?: unknown) => fn({})),
    };
    await expect(
      new TransaccionPrisma(prisma as never).ejecutar(async () => {
        throw new Error('falló');
      }),
    ).rejects.toThrow('falló');
    expect(prisma.$transaction.mock.calls[0][1]).toMatchObject({ timeout: 10000 });
  });
});
