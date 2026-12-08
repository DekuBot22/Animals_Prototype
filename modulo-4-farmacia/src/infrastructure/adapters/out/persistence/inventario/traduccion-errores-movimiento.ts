// Feature M4-010
// Mismo criterio que M4-008 (`traduccion-errores-receta.ts`) para lo que escribe `mover`: una violación
// permanente de la base (valor fuera de rango, clave foránea, restricción CHECK) se lanza como error de
// negocio para que el consumidor mande el aviso a REVISION_MANUAL + DLQ en vez de reintentarlo cinco
// veces. La violación de `uq_movimiento_origen_linea` NO es permanente: significa que otro aviso de la
// misma línea ganó la carrera; el reintento ve la línea registrada y termina como reenvío sin efecto.
import { Prisma } from '@prisma/client';
import { MovimientoNoRegistrableError } from '../../../../../domain/errors/movimiento-no-registrable.error';
import { errorSinDatos } from '../catalogo/traduccion-errores-prisma';
import {
  CODIGOS_PRISMA_PERMANENTES,
  esViolacionDeCheck,
} from '../dispensacion/traduccion-errores-receta';

/** ¿La violación única es la de la idempotencia por línea de origen (`uq_movimiento_origen_linea`)? */
export function esConflictoDeLineaDeOrigen(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  const target = (error.meta as { target?: unknown } | undefined)?.target;
  const campos = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
  return campos.some((c) => ['uq_movimiento_origen_linea', 'origen_linea_id'].includes(c));
}

/**
 * Permanente = reintentar no la arregla: P2000, P2002, P2003, P2004 o CHECK, salvo la violación de la
 * idempotencia por línea de origen.
 */
export function esViolacionPermanenteDeMovimiento(error: unknown): boolean {
  if (esConflictoDeLineaDeOrigen(error)) return false;
  return (
    (error instanceof Prisma.PrismaClientKnownRequestError &&
      CODIGOS_PRISMA_PERMANENTES.has(error.code)) ||
    esViolacionDeCheck(error)
  );
}

/** Violación permanente → `MovimientoNoRegistrableError`; cualquier otra → falla transitoria sin datos internos. */
export function traducirErrorDeMovimiento(error: unknown, que: string): Error {
  if (esViolacionPermanenteDeMovimiento(error)) {
    return new MovimientoNoRegistrableError();
  }
  return errorSinDatos(error, que);
}
