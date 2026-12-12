// Feature M2-012
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Hospitalizacion } from '../../../../../domain/model/hospitalizacion/hospitalizacion';
import type { HospitalizacionRepositoryPort } from '../../../../../domain/ports/out/hospitalizacion/hospitalizacion.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';
import { traducirDuplicadoHospitalizacion } from './error-duplicado-hospitalizacion';

@Injectable()
export class PrismaHospitalizacionRepository implements HospitalizacionRepositoryPort {
  async existeActiva(
    clinicaId: string,
    mascotaId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const fila = await clienteDe(tx).hospitalizacion.findFirst({
      where: { clinicaId, mascotaId, estado: 'ACTIVA' },
      select: { id: true },
    });
    return fila !== null;
  }

  async insertar(h: Hospitalizacion, tx: ContextoTransaccion): Promise<string> {
    const id = randomUUID();
    try {
      // La consulta SQL conserva el nombre del índice parcial en el error 23505.
      await clienteDe(tx).$executeRaw`
        INSERT INTO hospitalizacion (
          clinica_id, id, sede_id, mascota_id, mascota_nombre, especie_nombre, alertas,
          tutor_id, tutor_nombre, tutor_tipo_documento, tutor_numero_documento,
          veterinario_id, veterinario_nombre, atencion_origen_id, motivo, diagnostico_ingreso,
          infeccioso, estado, ingreso_en, version, creado_por, actualizado_por
        ) VALUES (
          ${h.clinicaId}::uuid, ${id}::uuid, ${h.sedeId}::uuid, ${h.mascotaId}::uuid,
          ${h.mascotaNombre}, ${h.especieNombre}, ${JSON.stringify(h.alertas)}::jsonb,
          ${h.tutorId}::uuid, ${h.tutorNombre}, ${h.tutorTipoDocumento}, ${h.tutorNumeroDocumento},
          ${h.veterinarioId}::uuid, ${h.veterinarioNombre}, ${h.atencionOrigenId}::uuid,
          ${h.motivo}, ${h.diagnosticoIngreso}, ${h.infeccioso}, ${h.estado},
          ${h.ingresoEn}::timestamptz, ${h.version}::integer,
          ${h.veterinarioId}::uuid, ${h.veterinarioId}::uuid
        )
      `;
      return id;
    } catch (error) {
      traducirDuplicadoHospitalizacion(error);
    }
  }
}
