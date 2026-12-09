// Feature BASE
import { Prisma } from '@prisma/client';
import { esErrorPermanentePrisma } from '../../../../src/infrastructure/adapters/out/persistence/clasificacion-errores-prisma';

describe('Clasificación de errores permanentes de Prisma', () => {
  it.each([
    ['P2000', true],
    ['P2003', true],
    ['P2004', true],
    ['P2011', true],
    ['P2002', false],
    ['P2034', false],
  ])('clasifica %s como permanente: %s', (code, permanente) => {
    const error = new Prisma.PrismaClientKnownRequestError('Fallo de persistencia', {
      code,
      clientVersion: Prisma.prismaVersion.client,
    });
    expect(esErrorPermanentePrisma(error)).toBe(permanente);
  });

  it('reconoce un CHECK de PostgreSQL en la metadata de un error de SQL crudo', () => {
    const error = new Prisma.PrismaClientKnownRequestError('Falló la consulta', {
      code: 'P2010',
      clientVersion: Prisma.prismaVersion.client,
      meta: { code: '23514' },
    });
    expect(esErrorPermanentePrisma(error)).toBe(true);
  });

  it('reconoce un CHECK en un SQLSTATE directo o en el mensaje de Prisma', () => {
    expect(esErrorPermanentePrisma({ code: '23514' })).toBe(true);
    const error = new Prisma.PrismaClientUnknownRequestError('PostgresError { code: "23514" }', {
      clientVersion: Prisma.prismaVersion.client,
    });
    expect(esErrorPermanentePrisma(error)).toBe(true);
  });

  it('un fallo de conexión no es permanente', () => {
    const error = new Prisma.PrismaClientInitializationError(
      'No se pudo conectar',
      Prisma.prismaVersion.client,
      'P1001',
    );
    expect(esErrorPermanentePrisma(error)).toBe(false);
  });
});
