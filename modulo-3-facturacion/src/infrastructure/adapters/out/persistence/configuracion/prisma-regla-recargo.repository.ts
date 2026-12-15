// Feature M3-002
import { Injectable } from '@nestjs/common';
import type {
  CategoriaServicio,
  ReglaGuardada,
  ReglaRecargo,
} from '../../../../../domain/model/configuracion/regla-recargo';
import type { CambioFiscal } from '../../../../../domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import type { ReglaRecargoRepositoryPort } from '../../../../../domain/ports/out/configuracion/regla-recargo.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';
import { auditoriaActualizacion, auditoriaCreacion } from './valores-prisma';

// TIME no representa un instante. Prisma transporta la hora sin cambiar de zona.
function columnas(regla: ReglaRecargo) {
  if (regla.tipo === 'FESTIVO') return regla;
  return {
    ...regla,
    horaInicio: new Date('1970-01-01T' + regla.horaInicio + ':00Z'),
    horaFin: new Date('1970-01-01T' + regla.horaFin + ':00Z'),
  };
}

@Injectable()
export class PrismaReglaRecargoRepository implements ReglaRecargoRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}
  async listar(clinicaId: string, tx?: ContextoTransaccion): Promise<ReglaGuardada[]> {
    const db = tx ? clienteDe(tx) : this.prisma;
    const filas = await db.reglaRecargo.findMany({
      where: { clinicaId },
      orderBy: { tipo: 'desc' },
    });
    return filas.map(
      ({
        tipo,
        porcentaje,
        activa,
        categoriasServicio,
        version,
        horaInicio,
        horaFin,
        incluyeDomingos,
      }) => {
        const comunes = {
          porcentaje: porcentaje.toFixed(2),
          activa,
          categoriasServicio: categoriasServicio as CategoriaServicio[],
          version,
        };
        return tipo === 'NOCTURNO'
          ? {
              ...comunes,
              tipo,
              horaInicio: horaInicio!.toISOString().slice(11, 16),
              horaFin: horaFin!.toISOString().slice(11, 16),
            }
          : { ...comunes, tipo: 'FESTIVO', incluyeDomingos: incluyeDomingos! };
      },
    );
  }
  async crear(cambio: CambioFiscal, regla: ReglaRecargo, tx: ContextoTransaccion) {
    const db = clienteDe(tx);
    const { count } = await db.reglaRecargo.createMany({
      data: {
        ...columnas(regla),
        clinicaId: cambio.clinicaId,
        ...(await auditoriaCreacion(db, cambio)),
      },
      skipDuplicates: true,
    });
    return count === 1;
  }
  async actualizar(
    cambio: CambioFiscal,
    regla: ReglaRecargo,
    version: number,
    tx: ContextoTransaccion,
  ) {
    if (version < 1 || version >= 2_147_483_647) return false;
    const db = clienteDe(tx);
    const { count } = await db.reglaRecargo.updateMany({
      where: { clinicaId: cambio.clinicaId, tipo: regla.tipo, version },
      data: {
        ...columnas(regla),
        ...(await auditoriaActualizacion(db, cambio)),
        version: { increment: 1 },
      },
    });
    return count === 1;
  }
}
