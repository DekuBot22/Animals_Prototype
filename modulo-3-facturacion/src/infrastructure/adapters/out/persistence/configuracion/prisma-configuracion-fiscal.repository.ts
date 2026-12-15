// Feature M3-001
import { Injectable } from '@nestjs/common';
import type {
  Ambiente,
  ConfiguracionFiscal,
  DatosEmisor,
} from '../../../../../domain/model/configuracion/configuracion-fiscal';
import type {
  CambioFiscal,
  ConfiguracionFiscalRepositoryPort,
} from '../../../../../domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';
import { auditoriaActualizacion, auditoriaCreacion } from './valores-prisma';

@Injectable()
export class PrismaConfiguracionFiscalRepository implements ConfiguracionFiscalRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async buscar(clinicaId: string, tx?: ContextoTransaccion): Promise<ConfiguracionFiscal | null> {
    const db = tx ? clienteDe(tx) : this.prisma;
    const fila = await db.configuracionFiscal.findUnique({
      where: { clinicaId },
      select: {
        razonSocial: true,
        nit: true,
        digitoVerificacion: true,
        responsableIva: true,
        direccion: true,
        ciudad: true,
        telefono: true,
        email: true,
        facturacionElectronicaActiva: true,
        ambiente: true,
        version: true,
      },
    });
    return fila === null ? null : { ...fila, ambiente: fila.ambiente as Ambiente };
  }

  async crear(cambio: CambioFiscal, datos: DatosEmisor, tx: ContextoTransaccion): Promise<boolean> {
    const db = clienteDe(tx);
    const { count } = await db.configuracionFiscal.createMany({
      data: { ...datos, ...(await auditoriaCreacion(db, cambio)), clinicaId: cambio.clinicaId },
      skipDuplicates: true,
    });
    return count === 1;
  }

  async actualizar(
    cambio: CambioFiscal,
    datos: DatosEmisor,
    version: number,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    if (version < 1 || version >= 2_147_483_647) return false;
    const db = clienteDe(tx);
    const { count } = await db.configuracionFiscal.updateMany({
      where: { clinicaId: cambio.clinicaId, version },
      data: { ...datos, ...(await auditoriaActualizacion(db, cambio)), version: { increment: 1 } },
    });
    return count === 1;
  }
}
