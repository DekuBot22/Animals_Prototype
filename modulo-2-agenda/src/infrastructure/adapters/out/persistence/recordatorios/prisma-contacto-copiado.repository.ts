// Feature M2-018
import { Prisma } from '@prisma/client';
import { ESTADOS_AVISO_PENDIENTE } from '../../../../../domain/model/recordatorios/aviso-vacuna';
import type { EstadoAvisoPendiente } from '../../../../../domain/model/recordatorios/contacto-copiado';
import type { ActualizacionContactoTutor } from '../../../../../domain/ports/in/recordatorios/actualizar-contacto-del-tutor.use-case';
import type {
  AvisoPendienteParaContacto,
  ContactoCopiadoRepositoryPort,
} from '../../../../../domain/ports/out/recordatorios/contacto-copiado.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

// Solo se descarta un evento MÁS VIEJO que el último aplicado (contrato y FR-005). Con la misma hora,
// que M1 publica con precisión de segundos, el evento distinto (otro `eventoId`) se aplica: el inbox ya
// descarta la entrega repetida del mismo evento. Con `<` se perdía, por ejemplo, un retiro de
// autorización hecho en el mismo segundo que el cambio anterior.
function filtroDeCopias(datos: ActualizacionContactoTutor): Prisma.Sql {
  const alcance =
    datos.motivo === 'CAMBIO_DE_TUTOR'
      ? Prisma.sql`mascota_id = ${datos.mascotaId}::uuid`
      : Prisma.sql`tutor_id = ${datos.contacto.tutorId}::uuid`;
  return Prisma.sql`
    clinica_id = ${datos.clinicaId}::uuid AND ${alcance}
    AND (contacto_actualizado_en IS NULL OR contacto_actualizado_en <= ${datos.actualizadoEn})
  `;
}

function columnasDeContacto({ motivo, contacto, actualizadoEn }: ActualizacionContactoTutor) {
  return {
    tutorId: motivo === 'CAMBIO_DE_TUTOR' ? contacto.tutorId : undefined,
    tutorNombre: contacto.tutorNombre,
    tutorEmail: contacto.tutorEmail,
    tutorTelefono: contacto.tutorTelefono,
    aceptaRecordatorios: contacto.aceptaRecordatorios,
    contactoActualizadoEn: actualizadoEn,
  };
}

export class PrismaContactoCopiadoRepository implements ContactoCopiadoRepositoryPort {
  async bloquearCitas(datos: ActualizacionContactoTutor, ahora: Date, tx: ContextoTransaccion) {
    const filas = await clienteDe(tx).$queryRaw<{ id: string }[]>`
      SELECT id
      FROM cita
      WHERE ${filtroDeCopias(datos)}
        AND estado = 'PROGRAMADA' AND inicio > ${ahora}
      ORDER BY id
      FOR UPDATE
    `;
    return filas.map(({ id }) => id);
  }

  async bloquearAvisos(
    datos: ActualizacionContactoTutor,
    tx: ContextoTransaccion,
  ): Promise<AvisoPendienteParaContacto[]> {
    const filas = await clienteDe(tx).$queryRaw<
      (Omit<AvisoPendienteParaContacto, 'fechaEnvio'> & { fechaEnvio: Date })[]
    >`
      SELECT id, estado, fecha_envio AS "fechaEnvio", zona_horaria AS "zonaHoraria"
      FROM aviso_vacuna
      WHERE ${filtroDeCopias(datos)}
        AND estado IN (${Prisma.join(ESTADOS_AVISO_PENDIENTE)})
      ORDER BY id
      FOR UPDATE
    `;
    return filas.map((fila) => ({
      ...fila,
      fechaEnvio: fila.fechaEnvio.toISOString().slice(0, 10),
    }));
  }

  async actualizarCitas(datos: ActualizacionContactoTutor, ids: string[], tx: ContextoTransaccion) {
    await clienteDe(tx).cita.updateMany({
      where: { clinicaId: datos.clinicaId, id: { in: ids } },
      data: columnasDeContacto(datos),
    });
  }

  async actualizarAvisos(
    datos: ActualizacionContactoTutor,
    ids: string[],
    estado: EstadoAvisoPendiente,
    ahora: Date,
    tx: ContextoTransaccion,
  ) {
    await clienteDe(tx).avisoVacuna.updateMany({
      where: { clinicaId: datos.clinicaId, id: { in: ids } },
      data: { ...columnasDeContacto(datos), estado, actualizadoEn: ahora },
    });
  }
}
