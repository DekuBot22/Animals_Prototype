// Feature M2-014
import { Injectable } from '@nestjs/common';
import type {
  EstadoParaTraslado,
  EstanciaEnSede,
  TrasladoRepositoryPort,
} from '../../../../../domain/ports/out/hospitalizacion/traslado.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';

@Injectable()
export class PrismaTrasladoRepository implements TrasladoRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async buscarEstancia({ clinicaId, sedeId, hospitalizacionId }: EstanciaEnSede) {
    const fila = await this.prisma.hospitalizacion.findFirst({
      where: { clinicaId, sedeId, id: hospitalizacionId },
      select: { mascotaId: true, estado: true, version: true },
    });
    if (!fila) return null;
    return { ...fila, estado: fila.estado as EstadoParaTraslado['estado'] };
  }

  async bloquear(
    { clinicaId, sedeId, hospitalizacionId }: EstanciaEnSede,
    tx: ContextoTransaccion,
  ) {
    const [fila] = await clienteDe(tx).$queryRaw<EstadoParaTraslado[]>`
      SELECT estado, infeccioso, version
      FROM hospitalizacion
      WHERE clinica_id = ${clinicaId}::uuid AND sede_id = ${sedeId}::uuid AND id = ${hospitalizacionId}::uuid
      FOR UPDATE
    `;
    return fila ?? null;
  }

  leerTramoAbierto({ clinicaId, hospitalizacionId }: EstanciaEnSede, tx: ContextoTransaccion) {
    return clienteDe(tx).tramoHospitalizacion.findFirst({
      where: { clinicaId, hospitalizacionId, hasta: null },
      select: { id: true, jaulaId: true, desde: true },
    });
  }

  async cerrarTramo(clinicaId: string, tramoId: string, hasta: Date, tx: ContextoTransaccion) {
    await clienteDe(tx).tramoHospitalizacion.update({
      where: { clinicaId_id: { clinicaId, id: tramoId } },
      data: { hasta },
    });
  }

  async actualizarEstancia(
    { clinicaId, hospitalizacionId }: EstanciaEnSede,
    { infeccioso, ahora, usuarioId }: { infeccioso: boolean; ahora: Date; usuarioId: string },
    tx: ContextoTransaccion,
  ) {
    const fila = await clienteDe(tx).hospitalizacion.update({
      where: { clinicaId_id: { clinicaId, id: hospitalizacionId } },
      data: {
        infeccioso,
        version: { increment: 1 },
        actualizadoEn: ahora,
        actualizadoPor: usuarioId,
      },
      select: { version: true },
    });
    return fila.version;
  }
}
