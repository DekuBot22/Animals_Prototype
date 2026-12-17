// Feature M3-005
import { Injectable } from '@nestjs/common';
import type { EstanciaLiquidada } from '../../../../../domain/model/cargos/estancia-liquidada';
import type { EstanciaRepositoryPort } from '../../../../../domain/ports/out/cargos/estancia.repository.port';
import type { EstanciasLiquidadasPort } from '../../../../../domain/ports/out/facturas/estancias-liquidadas.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

@Injectable()
export class PrismaEstanciaRepository implements EstanciaRepositoryPort, EstanciasLiquidadasPort {
  async insertar(e: EstanciaLiquidada, tx: ContextoTransaccion) {
    const filas = await clienteDe(tx).$queryRaw<unknown[]>`
      INSERT INTO estancia (clinica_id, hospitalizacion_id, sede_id, tutor_id,
        mascota_id, mascota_nombre, ingreso_en, alta_en, motivo_alta, noches)
      VALUES (${e.clinicaId}::uuid, ${e.hospitalizacionId}::uuid, ${e.sedeId}::uuid, ${e.tutor.tutorId}::uuid,
        ${e.mascota.mascotaId}::uuid, ${e.mascota.nombre}, ${e.ingresoEn}, ${e.altaEn}, ${e.motivoAlta}, ${e.noches}::int)
      ON CONFLICT (clinica_id, hospitalizacion_id) DO NOTHING RETURNING hospitalizacion_id
    `;
    return filas.length === 1;
  }

  async liquidada(clinicaId: string, hospitalizacionId: string, tx: ContextoTransaccion) {
    const filas = await clienteDe(tx).$queryRaw<unknown[]>`
      SELECT 1 FROM estancia
      WHERE clinica_id = ${clinicaId}::uuid AND hospitalizacion_id = ${hospitalizacionId}::uuid
    `;
    return filas.length > 0;
  }
}
