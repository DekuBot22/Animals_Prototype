// Feature BASE
import { Prisma } from '@prisma/client';

const CODIGOS_PERMANENTES = new Set(['P2000', 'P2003', 'P2004', 'P2011']);
const SQLSTATE_CHECK = '23514';

export function esErrorPermanentePrisma(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    // P2002 se reintenta porque una carrera por la clave natural puede resolverse como reenvío.
    if (error.code === 'P2002') return false;
    if (CODIGOS_PERMANENTES.has(error.code) || error.meta?.code === SQLSTATE_CHECK) return true;
  }

  return (
    (typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === SQLSTATE_CHECK) ||
    (error instanceof Error &&
      /violates check constraint|\b(?:SQLSTATE|code)[\s:="`']+23514\b/i.test(error.message))
  );
}
