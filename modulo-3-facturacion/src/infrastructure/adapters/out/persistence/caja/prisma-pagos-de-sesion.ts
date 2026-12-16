// Feature M3-012
import { Injectable } from '@nestjs/common';
import { resumirSesion } from '../../../../../domain/model/caja/pago';
import type { PagoDeSesion } from '../../../../../domain/model/caja/sesion-caja';
import type { PagosDeSesionPort } from '../../../../../domain/ports/out/caja/pagos-de-sesion.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';

@Injectable()
export class PrismaPagosDeSesion implements PagosDeSesionPort {
  constructor(private readonly prisma: PrismaService) {}
  async resumen(clinicaId: string, sesionCajaId: string, tx?: ContextoTransaccion) {
    const db = tx ? clienteDe(tx) : this.prisma;
    const pagos = await db.$queryRaw<PagoDeSesion[]>`
 SELECT id AS "pagoId", tipo, medio, valor::text AS valor FROM pago
 WHERE clinica_id=${clinicaId}::uuid AND sesion_caja_id=${sesionCajaId}::uuid
 ORDER BY registrado_en, id`;
    return resumirSesion(pagos);
  }
}
