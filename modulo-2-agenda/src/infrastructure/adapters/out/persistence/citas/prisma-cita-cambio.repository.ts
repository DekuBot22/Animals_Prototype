// Feature M2-007
// Feature M2-008
// Feature M2-009
// Feature M2-010
// Feature M2-011
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { VersionEnConflictoError } from '../../../../../domain/errors/error-dominio';
import type { CambioCita } from '../../../../../domain/model/citas/cambio-cita';
import type {
  ActualizacionCita,
  CambioCitaGuardado,
  CitaBloqueada,
  CitaCambioRepositoryPort,
} from '../../../../../domain/ports/out/citas/cita-cambio.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';
import { traducirErrorEspacioCita } from './error-espacio-cita';
import { bloqueosAgendaPrisma } from './prisma-bloqueos-agenda';

@Injectable()
export class PrismaCitaCambioRepository implements CitaCambioRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async bloquear(clinicaId: string, citaId: string, tx: ContextoTransaccion) {
    const [cita] = await clienteDe(tx).$queryRaw<CitaBloqueada[]>`
      SELECT sede_id AS "sedeId", estado, version, inicio, veterinario_id AS "veterinarioId",
             duracion_min AS "duracionMin", zona_horaria AS "zonaHoraria",
             mascota_id AS "mascotaId", atiende_veterinario_id AS "atiendeVeterinarioId",
             atencion_id AS "atencionId"
      FROM cita
      WHERE clinica_id = ${clinicaId}::uuid AND id = ${citaId}::uuid
      FOR UPDATE
    `;
    return cita ?? null;
  }

  async actualizar(
    clinicaId: string,
    citaId: string,
    version: number,
    cambio: ActualizacionCita,
    tx: ContextoTransaccion,
  ) {
    if (cambio.estado === 'PROGRAMADA') {
      await this.bloquearDestino(clinicaId, citaId, cambio.veterinario.veterinarioId, tx);
    }
    const campos = camposDe(cambio);
    try {
      const actualizadas = await clienteDe(tx).$executeRaw`
        UPDATE cita SET ${campos}, version = version + 1,
          actualizado_por = ${cambio.usuarioId}::uuid, actualizado_en = ${cambio.ahora}
        WHERE clinica_id = ${clinicaId}::uuid AND id = ${citaId}::uuid AND version = ${version}::integer
      `;
      if (actualizadas !== 1) throw new VersionEnConflictoError();
    } catch (error) {
      traducirErrorEspacioCita(error);
    }
  }

  // Mantiene el mismo orden de adquisición para todos los movimientos.
  private async bloquearDestino(
    clinicaId: string,
    citaId: string,
    veterinarioId: string,
    tx: ContextoTransaccion,
  ) {
    await bloqueosAgendaPrisma.bloquearVeterinario(clinicaId, veterinarioId, tx);
    const [cita] = await clienteDe(tx).$queryRaw<{ mascotaId: string }[]>`
      SELECT mascota_id AS "mascotaId" FROM cita
      WHERE clinica_id = ${clinicaId}::uuid AND id = ${citaId}::uuid
    `;
    if (cita)
      await bloqueosAgendaPrisma.bloquearMascota({ clinicaId, mascotaId: cita.mascotaId }, tx);
  }

  async registrar(cambio: CambioCita, tx: ContextoTransaccion) {
    await clienteDe(tx).citaCambio.create({ data: { ...cambio, id: randomUUID() } });
  }

  async listarCambios(clinicaId: string, citaId: string): Promise<CambioCitaGuardado[]> {
    const filas = await this.prisma.citaCambio.findMany({
      where: { clinicaId, citaId },
      orderBy: [{ registradoEn: 'asc' }, { id: 'asc' }],
    });
    const ids = new Set<string>();
    for (const fila of filas) {
      if (fila.veterinarioAnteriorId) ids.add(fila.veterinarioAnteriorId);
      if (fila.veterinarioNuevoId) ids.add(fila.veterinarioNuevoId);
    }
    const veterinarios = ids.size
      ? await this.prisma.veterinarioAgenda.findMany({
          where: { clinicaId, veterinarioId: { in: [...ids] } },
          select: { veterinarioId: true, nombre: true },
        })
      : [];
    const porId = new Map(
      veterinarios.map((veterinario) => [veterinario.veterinarioId, veterinario]),
    );
    return filas.map((fila) => ({
      cambioId: fila.id,
      tipo: fila.tipo as CambioCitaGuardado['tipo'],
      inicioAnterior: fila.inicioAnterior,
      inicioNuevo: fila.inicioNuevo,
      veterinarioAnterior: porId.get(fila.veterinarioAnteriorId ?? '') ?? null,
      veterinarioNuevo: porId.get(fila.veterinarioNuevoId ?? '') ?? null,
      motivo: fila.motivo as CambioCitaGuardado['motivo'],
      observacion: fila.observacion,
      registradoPor: fila.registradoPor
        ? { usuarioId: fila.registradoPor, nombre: fila.registradoPorNombre }
        : null,
      registradoEn: fila.registradoEn,
    }));
  }
}

function camposDe(cambio: ActualizacionCita): Prisma.Sql {
  switch (cambio.estado) {
    case 'PROGRAMADA':
      return Prisma.sql`inicio = ${cambio.inicio}, fin = ${cambio.fin}, agendada_en = ${cambio.ahora},
        veterinario_id = ${cambio.veterinario.veterinarioId}::uuid,
        veterinario_nombre = ${cambio.veterinario.nombre}`;
    case 'CANCELADA':
      return Prisma.sql`estado = ${cambio.estado}, cancelada_en = ${cambio.ahora},
        motivo_cancelacion = ${cambio.motivo}`;
    case 'EN_ATENCION':
      return Prisma.sql`estado = ${cambio.estado}, atencion_iniciada_en = ${cambio.ahora},
        atiende_veterinario_id = ${cambio.atiende.veterinarioId}::uuid,
        atiende_veterinario_nombre = ${cambio.atiende.nombre}`;
    case 'EN_SALA':
      if (cambio.desdeAtencion) {
        return Prisma.sql`estado = ${cambio.estado}, atencion_iniciada_en = NULL,
          atiende_veterinario_id = NULL, atiende_veterinario_nombre = NULL`;
      }
      return Prisma.sql`estado = ${cambio.estado}, llegada_en = ${cambio.ahora}`;
    case 'NO_ASISTIO':
      return Prisma.sql`estado = ${cambio.estado}`;
    case 'ATENDIDA':
      return Prisma.sql`estado = ${cambio.estado}, atencion_id = ${cambio.atencionId}::uuid,
        atendida_en = ${cambio.atendidaEn}`;
  }
}
