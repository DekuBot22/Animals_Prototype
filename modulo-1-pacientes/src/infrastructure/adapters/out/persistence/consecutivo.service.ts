// Feature BASE
// Consecutivos legibles sin huecos (historia clínica, recetas, facturas, órdenes de compra): una
// fila por clínica y tipo en `contador_consecutivo`, bloqueada con `FOR UPDATE` dentro de la
// misma transacción del negocio. No usa secuencias nativas (dejan huecos al hacer rollback).
import { Injectable } from '@nestjs/common';
import type { ConsecutivoPort } from '../../../../domain/ports/out/consecutivo.port';
import type { ContextoTransaccion } from '../../../../domain/ports/out/transaccion.port';
import { clienteDe } from './transaccion-prisma.adapter';

@Injectable()
export class ConsecutivoService implements ConsecutivoPort {
  async siguiente(clinicaId: string, tipo: string, tx: ContextoTransaccion): Promise<number> {
    const cliente = clienteDe(tx);
    await cliente.$executeRaw`
      INSERT INTO contador_consecutivo (clinica_id, tipo, ultimo_valor)
      VALUES (${clinicaId}::uuid, ${tipo}, 0)
      ON CONFLICT (clinica_id, tipo) DO NOTHING`;
    await cliente.$queryRaw`
      SELECT ultimo_valor FROM contador_consecutivo
      WHERE clinica_id = ${clinicaId}::uuid AND tipo = ${tipo}
      FOR UPDATE`;
    const filas = await cliente.$queryRaw<{ ultimo_valor: number }[]>`
      UPDATE contador_consecutivo
      SET ultimo_valor = ultimo_valor + 1, actualizado_en = now()
      WHERE clinica_id = ${clinicaId}::uuid AND tipo = ${tipo}
      RETURNING ultimo_valor`;
    return Number(filas[0].ultimo_valor);
  }
}
