// Feature M2-005
// Feature M2-007
// Feature M2-006
// Feature M2-008
// Feature M2-011
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { traducirErrorEspacioCita } from './error-espacio-cita';
import { bloqueosAgendaPrisma } from './prisma-bloqueos-agenda';
import type {
  CitaAgendaGuardada,
  DetalleCitaGuardada,
} from '../../../../../domain/model/citas/agenda';
import type { Cita } from '../../../../../domain/model/citas/cita';
import type { Rango } from '../../../../../domain/model/horarios/bloqueo';
import { ESTADOS_CITA_ACTIVA } from '../../../../../domain/model/horarios/cita-en-agenda';
import type {
  CitaRepositoryPort,
  FiltrosAgenda,
} from '../../../../../domain/ports/out/citas/cita.repository.port';
import type { CitasEnRangoPort } from '../../../../../domain/ports/out/horarios/citas-en-rango.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';

@Injectable()
export class PrismaCitaRepository implements CitaRepositoryPort, CitasEnRangoPort {
  constructor(private readonly prisma: PrismaService) {}

  async listarProgramadas(
    clinicaId: string,
    veterinarios: readonly string[],
    rango: Rango,
    tx?: ContextoTransaccion,
  ) {
    const cliente = tx ? clienteDe(tx) : this.prisma;
    const filas = await cliente.cita.findMany({
      where: {
        clinicaId,
        veterinarioId: { in: [...veterinarios] },
        tipo: 'PROGRAMADA',
        estado: { in: [...ESTADOS_CITA_ACTIVA] },
        inicio: { lt: rango.fin },
        fin: { gt: rango.inicio },
      },
      select: seleccionCita,
    });
    return filas.flatMap(({ id, veterinarioId, ...fila }) =>
      veterinarioId ? [{ ...fila, veterinarioId, citaId: id }] : [],
    );
  }

  async listar({
    clinicaId,
    veterinarioId,
    desde,
    hasta,
  }: Parameters<CitasEnRangoPort['listar']>[0]) {
    const finRango = hasta ? { lt: hasta } : undefined;
    const filas = await this.prisma.cita.findMany({
      where: {
        clinicaId,
        veterinarioId,
        estado: { in: [...ESTADOS_CITA_ACTIVA] },
        OR: [
          { tipo: 'PROGRAMADA', inicio: finRango, fin: { gt: desde } },
          { tipo: 'URGENCIA', inicio: { gte: desde, ...finRango } },
        ],
      },
      select: seleccionCita,
      orderBy: [{ inicio: 'asc' }, { id: 'asc' }],
    });
    return filas.map(({ id, ...fila }) => ({ ...fila, citaId: id }));
  }

  async listarAgenda(clinicaId: string, sedeId: string, rango: Rango, filtros: FiltrosAgenda) {
    const filas = await this.prisma.cita.findMany({
      where: {
        clinicaId,
        sedeId,
        inicio: { gte: rango.inicio, lt: rango.fin },
        veterinarioId: filtros.veterinarioId,
        estado: filtros.estado,
      },
      select: seleccionAgenda,
      orderBy: [{ inicio: 'asc' }, { id: 'asc' }],
    });
    return filas.map(citaParaAgenda);
  }

  async obtenerDetalleAgenda(
    clinicaId: string,
    citaId: string,
    tx?: ContextoTransaccion,
  ): Promise<DetalleCitaGuardada | null> {
    const cliente = tx ? clienteDe(tx) : this.prisma;
    const fila = await cliente.cita.findUnique({
      where: { clinicaId_id: { clinicaId, id: citaId } },
      select: {
        ...seleccionAgenda,
        especieNombre: true,
        alertas: true,
        tutorId: true,
        tutorEmail: true,
        tutorTelefono: true,
        motivo: true,
        notas: true,
        zonaHoraria: true,
      },
    });
    if (!fila) return null;
    const { alertas, ...detalle } = citaParaAgenda(fila);
    return { ...detalle, alertas: alertas as DetalleCitaGuardada['alertas'] };
  }

  async insertar(cita: Cita, tx: ContextoTransaccion): Promise<string> {
    const id = randomUUID();
    const {
      clinicaId,
      sedeId,
      ficha: { mascota, tutor },
      veterinario,
      servicio,
    } = cita;
    try {
      if (cita.tipo === 'PROGRAMADA') {
        await bloqueosAgendaPrisma.bloquearVeterinario(
          clinicaId,
          cita.veterinario.veterinarioId,
          tx,
        );
        await bloqueosAgendaPrisma.bloquearMascota({ clinicaId, mascotaId: mascota.mascotaId }, tx);
      }
      await clienteDe(tx).$executeRaw`
        INSERT INTO cita (
          clinica_id, id, sede_id, tipo, estado,
          mascota_id, mascota_nombre, especie_nombre, alertas,
          tutor_id, tutor_nombre, tutor_email, tutor_telefono, acepta_recordatorios,
          veterinario_id, veterinario_nombre, servicio_id, servicio_codigo, servicio_nombre,
          duracion_min, inicio, fin, zona_horaria, agendada_en, motivo, notas, llegada_en,
          creado_por, actualizado_por
        ) VALUES (
          ${clinicaId}::uuid, ${id}::uuid, ${sedeId}::uuid, ${cita.tipo}, ${cita.estado},
          ${mascota.mascotaId}::uuid, ${mascota.nombre}, ${mascota.especie.nombre}, ${JSON.stringify(mascota.alertas)}::jsonb,
          ${tutor.tutorId}::uuid, ${tutor.nombre}, ${tutor.email}, ${tutor.telefono}, ${tutor.aceptaRecordatorios},
          ${veterinario?.veterinarioId ?? null}::uuid, ${veterinario?.nombre ?? null},
          ${servicio?.servicioId ?? null}::uuid, ${servicio?.codigo ?? null}, ${servicio?.nombre ?? null},
          ${servicio?.duracionMin ?? null}::integer, ${cita.inicio}, ${cita.fin}, ${cita.zonaHoraria},
          ${cita.agendadaEn}, ${cita.motivo ?? null}, ${cita.notas ?? null}, ${cita.llegadaEn},
          ${cita.usuarioId}::uuid, ${cita.usuarioId}::uuid
        )
      `;
    } catch (error) {
      traducirErrorEspacioCita(error);
    }
    return id;
  }
}

const seleccionCita = {
  id: true,
  veterinarioId: true,
  sedeId: true,
  inicio: true,
  fin: true,
  mascotaNombre: true,
  tipo: true,
  estado: true,
} satisfies Prisma.CitaSelect;

const seleccionAgenda = {
  ...seleccionCita,
  mascotaId: true,
  tutorNombre: true,
  veterinarioNombre: true,
  servicioId: true,
  servicioNombre: true,
  llegadaEn: true,
  version: true,
} satisfies Prisma.CitaSelect;

function citaParaAgenda<T extends Prisma.CitaGetPayload<{ select: typeof seleccionAgenda }>>({
  id,
  tipo,
  estado,
  ...fila
}: T) {
  return {
    ...fila,
    citaId: id,
    tipo: tipo as CitaAgendaGuardada['tipo'],
    estado: estado as CitaAgendaGuardada['estado'],
  };
}
