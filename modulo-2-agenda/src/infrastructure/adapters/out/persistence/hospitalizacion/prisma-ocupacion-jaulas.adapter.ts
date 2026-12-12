// Feature M2-012
import { Injectable } from '@nestjs/common';
import type { OcupacionJaulasPort } from '../../../../../domain/ports/out/hospitalizacion/ocupacion-jaulas.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';

@Injectable()
export class PrismaOcupacionJaulas implements OcupacionJaulasPort {
  constructor(private readonly prisma: PrismaService) {}

  async listarOcupadas(
    clinicaId: string,
    sedeId: string,
    jaulaIds: readonly string[],
    tx?: ContextoTransaccion,
  ): Promise<ReadonlySet<string>> {
    if (!jaulaIds.length) return new Set();
    const db = tx ? clienteDe(tx) : this.prisma;
    const filas = await db.tramoHospitalizacion.findMany({
      where: { clinicaId, jaulaId: { in: [...jaulaIds] }, hasta: null, jaula: { sedeId } },
      select: { jaulaId: true },
    });
    return new Set(filas.map(({ jaulaId }) => jaulaId));
  }
}
