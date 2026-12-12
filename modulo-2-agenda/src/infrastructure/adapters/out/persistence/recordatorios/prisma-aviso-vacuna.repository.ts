// Feature M2-016
import {
  ESTADOS_AVISO_PENDIENTE,
  type AvisoVacuna,
} from '../../../../../domain/model/recordatorios/aviso-vacuna';
import type {
  AplicacionParaComparar,
  AvisoVacunaRepositoryPort,
} from '../../../../../domain/ports/out/recordatorios/aviso-vacuna.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

export class PrismaAvisoVacunaRepository implements AvisoVacunaRepositoryPort {
  async existeAplicacion(
    { clinicaId, aplicacionId }: Pick<AvisoVacuna, 'clinicaId' | 'aplicacionId'>,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const fila = await clienteDe(tx).avisoVacuna.findUnique({
      where: { clinicaId_aplicacionId: { clinicaId, aplicacionId } },
      select: { id: true },
    });
    return fila !== null;
  }

  async existeAplicacionPosterior(
    { clinicaId, mascotaId, dosisCodigo, aplicadaEn }: AplicacionParaComparar,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const fila = await clienteDe(tx).avisoVacuna.findFirst({
      where: { clinicaId, mascotaId, dosisCodigo, aplicadaEn: { gt: aplicadaEn } },
      select: { id: true },
    });
    return fila !== null;
  }

  async reemplazarPendientes(
    { clinicaId, mascotaId, dosisCodigo, aplicadaEn, aplicacionId }: AplicacionParaComparar,
    tx: ContextoTransaccion,
  ): Promise<void> {
    await clienteDe(tx).avisoVacuna.updateMany({
      where: {
        clinicaId,
        mascotaId,
        dosisCodigo,
        aplicadaEn: { lte: aplicadaEn },
        aplicacionId: { not: aplicacionId },
        estado: { in: [...ESTADOS_AVISO_PENDIENTE] },
      },
      data: { estado: 'REEMPLAZADO' },
    });
  }

  async insertar(aviso: AvisoVacuna, tx: ContextoTransaccion): Promise<void> {
    await clienteDe(tx).avisoVacuna.create({
      data: {
        ...aviso,
        proximaDosisFecha: new Date(`${aviso.proximaDosisFecha}T00:00:00Z`),
        fechaEnvio: new Date(`${aviso.fechaEnvio}T00:00:00Z`),
      },
    });
  }
}
