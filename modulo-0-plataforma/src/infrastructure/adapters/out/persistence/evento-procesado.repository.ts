// Feature BASE
// Inbox: `evento_procesado` (SQL crudo: `INSERT ... ON CONFLICT` para reclamar el `eventoId`).
import { Injectable } from '@nestjs/common';
import type {
  EventoProcesadoPort,
  RegistroEventoProcesado,
} from '../../../../domain/ports/out/evento-procesado.port';
import type { ContextoTransaccion } from '../../../../domain/ports/out/transaccion.port';
import { PrismaService } from './prisma.service';
import { clienteDe } from './transaccion-prisma.adapter';

@Injectable()
export class EventoProcesadoRepository implements EventoProcesadoPort {
  constructor(private readonly prisma: Pick<PrismaService, '$executeRaw'>) {}

  /**
   * Inserta `PROCESADO` en la transacción del efecto. Si otra entrega concurrente ya lo hizo, el
   * `INSERT` espera su commit y no inserta (duplicado). Un `REVISION_MANUAL` previo se retoma.
   */
  async reclamar(
    evento: { eventoId: string; tipoEvento: string },
    cola: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const filas = await clienteDe(tx).$executeRaw`
      INSERT INTO evento_procesado (evento_id, tipo_evento, cola, estado)
      VALUES (${evento.eventoId}::uuid, ${evento.tipoEvento}, ${cola}, 'PROCESADO')
      ON CONFLICT (evento_id) DO UPDATE
        SET estado = 'PROCESADO', tipo_evento = EXCLUDED.tipo_evento, cola = EXCLUDED.cola,
            codigo_error = NULL, motivo = NULL, procesado_en = now()
        WHERE evento_procesado.estado = 'REVISION_MANUAL'`;
    return filas > 0;
  }

  async registrarEstado(registro: RegistroEventoProcesado): Promise<void> {
    await this.prisma.$executeRaw`
      INSERT INTO evento_procesado (evento_id, tipo_evento, cola, estado, codigo_error, motivo)
      VALUES (${registro.eventoId}::uuid, ${registro.tipoEvento}, ${registro.cola},
              ${registro.estado}, ${registro.codigoError ?? null}, ${registro.motivo ?? null})
      ON CONFLICT (evento_id) DO UPDATE
        SET estado = EXCLUDED.estado, codigo_error = EXCLUDED.codigo_error,
            motivo = EXCLUDED.motivo, procesado_en = now()
        WHERE evento_procesado.estado <> 'PROCESADO'`;
  }
}
