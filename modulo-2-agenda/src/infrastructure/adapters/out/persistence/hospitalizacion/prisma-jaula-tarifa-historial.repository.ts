// Feature M2-002
import { Injectable } from '@nestjs/common';
import type {
  CambioTarifa,
  EntradaHistorialTarifa,
} from '../../../../../domain/model/hospitalizacion/historial-tarifa';
import type { CategoriaImpuesto } from '../../../../../domain/model/hospitalizacion/jaula';
import type { JaulaTarifaHistorialRepositoryPort } from '../../../../../domain/ports/out/hospitalizacion/jaula-tarifa-historial.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';

@Injectable()
export class PrismaJaulaTarifaHistorialRepository implements JaulaTarifaHistorialRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async agregar(cambio: CambioTarifa, tx: ContextoTransaccion): Promise<void> {
    await clienteDe(tx).jaulaTarifaHistorial.create({ data: cambio });
  }

  async listarHistorial(clinicaId: string, jaulaId: string): Promise<EntradaHistorialTarifa[]> {
    const filas = await this.prisma.jaulaTarifaHistorial.findMany({
      where: { clinicaId, jaulaId },
      orderBy: [{ cambiadoEn: 'desc' }, { id: 'desc' }],
    });
    return filas.map((fila) => ({
      historialId: fila.id,
      clinicaId: fila.clinicaId,
      jaulaId: fila.jaulaId,
      tarifaAnterior: fila.tarifaAnterior.toFixed(2),
      tarifaNueva: fila.tarifaNueva.toFixed(2),
      categoriaAnterior: fila.categoriaAnterior as CategoriaImpuesto,
      categoriaNueva: fila.categoriaNueva as CategoriaImpuesto,
      cambiadoPor: fila.cambiadoPor,
      cambiadoEn: fila.cambiadoEn,
    }));
  }
}
