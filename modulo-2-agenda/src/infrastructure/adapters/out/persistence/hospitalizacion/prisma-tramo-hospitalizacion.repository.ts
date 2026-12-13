// Feature M2-012
// Feature M2-014
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Tramo } from '../../../../../domain/model/hospitalizacion/tramo';
import type { TramoHospitalizacionRepositoryPort } from '../../../../../domain/ports/out/hospitalizacion/tramo-hospitalizacion.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';
import { traducirDuplicadoHospitalizacion } from './error-duplicado-hospitalizacion';

@Injectable()
export class PrismaTramoHospitalizacionRepository implements TramoHospitalizacionRepositoryPort {
  async insertar(tramo: Tramo, tx: ContextoTransaccion): Promise<string> {
    const id = randomUUID();
    try {
      await clienteDe(tx).$executeRaw`
        INSERT INTO tramo_hospitalizacion (
          clinica_id, id, hospitalizacion_id, jaula_id, jaula_codigo, area,
          tarifa_noche, categoria_impuesto, desde, hasta, motivo_traslado
        ) VALUES (
          ${tramo.clinicaId}::uuid, ${id}::uuid, ${tramo.hospitalizacionId}::uuid,
          ${tramo.jaulaId}::uuid, ${tramo.jaulaCodigo}, ${tramo.area},
          ${tramo.tarifaNoche}::numeric, ${tramo.categoriaImpuesto},
          ${tramo.desde}::timestamptz, ${tramo.hasta}::timestamptz, ${tramo.motivoTraslado ?? null}
        )
      `;
      return id;
    } catch (error) {
      traducirDuplicadoHospitalizacion(error);
    }
  }
}
