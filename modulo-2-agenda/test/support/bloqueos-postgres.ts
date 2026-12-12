// Feature M2-011
import { performance } from 'node:perf_hooks';
import { setTimeout as esperar } from 'node:timers/promises';
import type { ContextoTransaccion } from '../../src/domain/ports/out/transaccion.port';
import type { PrismaService } from '../../src/infrastructure/adapters/out/persistence/prisma.service';
import { clienteDe } from '../../src/infrastructure/adapters/out/persistence/transaccion-prisma.adapter';

export function barrera<T = void>() {
  let liberar!: (valor: T) => void;
  const continuar = new Promise<T>((resolver) => {
    liberar = resolver;
  });
  return { continuar, liberar };
}

export async function pidDe(tx: ContextoTransaccion): Promise<number> {
  const [sesion] = await clienteDe(tx).$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
  return sesion.pid;
}

export async function esperarBloqueo(prisma: PrismaService, bloqueado: number, bloqueador: number) {
  const limite = performance.now() + 2_000;
  while (performance.now() < limite) {
    const [fila] = await prisma.$queryRaw<{ tipo: string }[]>`
      SELECT locktype AS tipo FROM pg_locks
      WHERE pid = ${bloqueado}::integer AND NOT granted
        AND ${bloqueador}::integer = ANY(pg_blocking_pids(pid))
    `;
    if (fila) return fila.tipo;
    await esperar(20);
  }
  return null;
}
