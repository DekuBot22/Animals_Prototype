// Feature M3-001
import type { Prisma } from '@prisma/client';
import type { CambioFiscal } from '../../../../../domain/ports/out/configuracion/configuracion-fiscal.repository.port';

/** PostgreSQL conserva YYYY-MM-DD en DATE. El Date de Prisma solo transporta ese día. */
export function aFechaSql(fecha: string): Date {
  return new Date(`${fecha}T00:00:00.000Z`);
}

export function deFechaSql(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

export async function auditoriaActualizacion(
  db: Prisma.TransactionClient,
  { usuarioId }: CambioFiscal,
) {
  const [{ ahora }] = await db.$queryRaw<Array<{ ahora: Date }>>`SELECT now() AS ahora`;
  return { actualizadoPor: usuarioId, actualizadoEn: ahora };
}

export async function auditoriaCreacion(db: Prisma.TransactionClient, cambio: CambioFiscal) {
  const actualizacion = await auditoriaActualizacion(db, cambio);
  return {
    creadoPor: cambio.usuarioId,
    creadoEn: actualizacion.actualizadoEn,
    ...actualizacion,
  };
}
