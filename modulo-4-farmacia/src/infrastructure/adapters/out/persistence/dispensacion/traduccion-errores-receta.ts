// Feature M4-008
// Feature M4-010 (se exporta `esViolacionDeCheck` para reutilizar el mismo criterio en `mover`)
// Distingue las violaciones permanentes de la base (reintentar nunca las arregla) de las fallas
// transitorias (conexión, tiempo de espera, bloqueo). Las permanentes se lanzan como error de negocio
// para que el consumidor las mande a REVISION_MANUAL + DLQ en vez de reintentarlas cinco veces.
import { Prisma } from '@prisma/client';
import { RecetaNoGuardableError } from '../../../../../domain/errors/receta-no-guardable.error';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';

/** Códigos de Prisma que son violaciones permanentes: valor largo, única, clave foránea, restricción. */
export const CODIGOS_PRISMA_PERMANENTES: ReadonlySet<string> = new Set([
  'P2000',
  'P2002',
  'P2003',
  'P2004',
]);

/** `23514` de PostgreSQL: violación de CHECK (Prisma puede entregarla sin código `P20xx`). */
export const esViolacionDeCheck = (error: unknown): boolean => {
  const texto = error instanceof Error ? error.message : '';
  const meta =
    error instanceof Prisma.PrismaClientKnownRequestError ? JSON.stringify(error.meta) : '';
  return /violates check constraint|23514/i.test(`${texto} ${meta ?? ''}`);
};

/** ¿La violación única es la de la idempotencia por `recetaId` (la PK/única de la receta)? */
export function esConflictoDeRecetaId(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  const target = (error.meta as { target?: unknown } | undefined)?.target;
  const campos = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
  return campos.some((c) =>
    ['id', 'receta_por_dispensar_pkey', 'uq_receta_por_dispensar_clinica_receta'].includes(c),
  );
}

/**
 * Permanente = reintentar no la arregla. La única que NO lo es: la violación de la idempotencia por
 * `recetaId` (la receta ya estaba; con `skipDuplicates` ni siquiera se lanza). Si llegara, se trata como
 * falla simple: el reintento encuentra la receta guardada y termina como reenvío sin efecto.
 */
export function esViolacionPermanente(error: unknown): boolean {
  if (esConflictoDeRecetaId(error)) return false;
  return (
    (error instanceof Prisma.PrismaClientKnownRequestError &&
      CODIGOS_PRISMA_PERMANENTES.has(error.code)) ||
    esViolacionDeCheck(error)
  );
}

/** Violación permanente → `RecetaNoGuardableError`; cualquier otra → falla transitoria sin datos internos. */
export function traducirErrorDeReceta(error: unknown, que: string): Error {
  if (esViolacionPermanente(error)) return new RecetaNoGuardableError();
  return errorSinDatos(error, que);
}
