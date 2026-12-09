// Feature BASE
import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { esErrorPermanentePrisma } from '../../../src/infrastructure/adapters/out/persistence/clasificacion-errores-prisma';
import { describeConBaseDeDatos, TEST_DATABASE_URL } from '../../support/integracion';

async function comprobarClasificacion(
  prisma: PrismaClient,
  operacion: (tx: Prisma.TransactionClient) => Promise<unknown>,
  esperado: Partial<Prisma.PrismaClientKnownRequestError>,
  permanente: boolean,
): Promise<void> {
  const error: unknown = await prisma
    .$transaction(async (tx) => {
      await operacion(tx);
      throw new Error('PostgreSQL aceptó una operación que debía rechazar');
    })
    .catch((falla: unknown) => falla);
  expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
  expect(error).toMatchObject(esperado);
  expect(esErrorPermanentePrisma(error)).toBe(permanente);
}

const datosOutbox = () => ({
  id: randomUUID(),
  eventoId: randomUUID(),
  tipoEvento: 'EVENTO_PRUEBA',
  routingKey: 'evento.prueba',
  sobre: {},
});

describeConBaseDeDatos('PostgreSQL: clasificación de violaciones de restricciones', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('una clave foránea real produce P2003 y es permanente', async () => {
    await comprobarClasificacion(
      prisma,
      async (tx) => {
        // La migración base no tiene claves foráneas. El rollback retira la de la prueba.
        await tx.$executeRaw`
          ALTER TABLE outbox_evento ADD FOREIGN KEY (evento_id) REFERENCES outbox_evento (id) NOT VALID
        `;
        await tx.outboxEvento.create({ data: datosOutbox() });
      },
      { code: 'P2003' },
      true,
    );
  });

  it('el CHECK del inbox por SQL crudo produce 23514 y es permanente', async () => {
    await comprobarClasificacion(
      prisma,
      (tx) => tx.$executeRaw`
        INSERT INTO evento_procesado (evento_id, tipo_evento, cola, estado)
        VALUES (${randomUUID()}::uuid, 'EVENTO_PRUEBA', 'evento.prueba', 'INVENTADO')
      `,
      { code: 'P2010', meta: { code: '23514' } },
      true,
    );
  });

  it('un eventoId duplicado produce P2002 y se puede reintentar', async () => {
    const datos = datosOutbox();
    await comprobarClasificacion(
      prisma,
      async (tx) => {
        await tx.outboxEvento.create({ data: datos });
        await tx.outboxEvento.create({ data: { ...datos, id: randomUUID() } });
      },
      { code: 'P2002' },
      false,
    );
  });
});
