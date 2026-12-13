// Feature M2-011
// Feature M2-018
import { Prisma } from '@prisma/client';
import {
  ESTADOS_CITA_CANCELABLE_POR_INACTIVACION,
  type CancelacionInactivacion,
  type IdentidadMascota,
} from '../../../../../domain/model/citas/cancelacion-inactivacion';
import { ESTADOS_AVISO_PENDIENTE } from '../../../../../domain/model/recordatorios/aviso-vacuna';
import type { MascotaInactivadaRepositoryPort } from '../../../../../domain/ports/out/citas/mascota-inactivada.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

export class PrismaMascotaInactivadaRepository implements MascotaInactivadaRepositoryPort {
  bloquearCitas({ clinicaId, mascotaId }: IdentidadMascota, tx: ContextoTransaccion) {
    return clienteDe(tx).$queryRaw<{ id: string; version: number; actualizadoPor: string }[]>`
      SELECT id, version, actualizado_por AS "actualizadoPor"
      FROM cita
      WHERE clinica_id = ${clinicaId}::uuid AND mascota_id = ${mascotaId}::uuid
        AND estado IN (${Prisma.join(ESTADOS_CITA_CANCELABLE_POR_INACTIVACION)})
      ORDER BY id
      FOR UPDATE
    `;
  }

  async registrar(
    { clinicaId, mascotaId, motivo, fecha, registradaEn, eventoId }: CancelacionInactivacion,
    ahora: Date,
    tx: ContextoTransaccion,
  ) {
    await clienteDe(tx).$executeRaw`
      INSERT INTO mascota_inactivada
        (clinica_id, mascota_id, motivo, fecha, registrada_en, evento_id, procesado_en)
      VALUES
        (${clinicaId}::uuid, ${mascotaId}::uuid, ${motivo}, ${fecha}::date,
         ${registradaEn}, ${eventoId}::uuid, ${ahora})
      ON CONFLICT (clinica_id, mascota_id, motivo) DO NOTHING
    `;
  }

  async existe({ clinicaId, mascotaId }: IdentidadMascota, tx: ContextoTransaccion) {
    const fila = await clienteDe(tx).mascotaInactivada.findFirst({
      where: { clinicaId, mascotaId },
      select: { mascotaId: true },
    });
    return fila !== null;
  }

  async cancelarAvisos(
    { clinicaId, mascotaId }: IdentidadMascota,
    ahora: Date,
    tx: ContextoTransaccion,
  ) {
    const cliente = clienteDe(tx);
    const avisos = await cliente.$queryRaw<{ id: string }[]>`
      SELECT id
      FROM aviso_vacuna
      WHERE clinica_id = ${clinicaId}::uuid AND mascota_id = ${mascotaId}::uuid
        AND estado IN (${Prisma.join(ESTADOS_AVISO_PENDIENTE)})
      ORDER BY id
      FOR UPDATE
    `;
    if (avisos.length === 0) return;
    await cliente.avisoVacuna.updateMany({
      where: { clinicaId, id: { in: avisos.map(({ id }) => id) } },
      data: { estado: 'CANCELADO', actualizadoEn: ahora },
    });
  }

  async marcarHospitalizacion(
    { clinicaId, mascotaId, motivo }: CancelacionInactivacion,
    ahora: Date,
    tx: ContextoTransaccion,
  ) {
    await clienteDe(tx).hospitalizacion.updateMany({
      where: {
        clinicaId,
        mascotaId,
        estado: 'ACTIVA',
        OR: [{ requiereAlta: null }, { requiereAlta: false }],
      },
      data: {
        requiereAlta: true,
        motivoRequiereAlta: motivo,
        version: { increment: 1 },
        actualizadoEn: ahora,
      },
    });
  }
}
