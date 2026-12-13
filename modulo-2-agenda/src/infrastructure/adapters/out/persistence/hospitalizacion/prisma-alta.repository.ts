// Feature M2-015
import { Injectable } from '@nestjs/common';
import type {
  AltaRepositoryPort,
  CierreDeEstancia,
  EstanciaParaLiquidar,
} from '../../../../../domain/ports/out/hospitalizacion/alta.repository.port';
import type { EstanciaEnSede } from '../../../../../domain/ports/out/hospitalizacion/traslado.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import type { TramoParaLiquidar } from '../../../../../domain/model/hospitalizacion/noche-cobrable';
import { clienteDe } from '../transaccion-prisma.adapter';

@Injectable()
export class PrismaAltaRepository implements AltaRepositoryPort {
  async leerLiquidacion(
    { clinicaId, sedeId, hospitalizacionId }: EstanciaEnSede,
    tx: ContextoTransaccion,
  ): Promise<EstanciaParaLiquidar> {
    const { tramos, tutorTipoDocumento, ...estancia } = await clienteDe(
      tx,
    ).hospitalizacion.findFirstOrThrow({
      where: { clinicaId, sedeId, id: hospitalizacionId },
      select: {
        ingresoEn: true,
        mascotaId: true,
        mascotaNombre: true,
        tutorId: true,
        tutorNombre: true,
        tutorTipoDocumento: true,
        tutorNumeroDocumento: true,
        tramos: {
          where: { clinicaId },
          select: {
            id: true,
            jaulaId: true,
            jaulaCodigo: true,
            area: true,
            tarifaNoche: true,
            categoriaImpuesto: true,
            desde: true,
            hasta: true,
          },
        },
      },
    });
    return {
      ...estancia,
      tutorTipoDocumento: tutorTipoDocumento as EstanciaParaLiquidar['tutorTipoDocumento'],
      tramos: tramos.map(({ id, area, tarifaNoche, categoriaImpuesto, ...tramo }) => ({
        ...tramo,
        tramoId: id,
        area: area as TramoParaLiquidar['area'],
        tarifaNoche: tarifaNoche.toFixed(2),
        categoriaImpuesto: categoriaImpuesto as TramoParaLiquidar['categoriaImpuesto'],
      })),
    };
  }

  async cerrar(
    { clinicaId, sedeId, hospitalizacionId }: EstanciaEnSede,
    { altaEn, motivoAlta, indicacionesAlta, usuarioId }: CierreDeEstancia,
    tx: ContextoTransaccion,
  ): Promise<void> {
    await clienteDe(tx).hospitalizacion.update({
      where: { clinicaId_id: { clinicaId, id: hospitalizacionId }, sedeId },
      data: {
        estado: 'CERRADA',
        altaEn,
        motivoAlta,
        indicacionesAlta,
        version: { increment: 1 },
        actualizadoPor: usuarioId,
        actualizadoEn: altaEn,
      },
    });
  }
}
