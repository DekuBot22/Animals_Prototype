// Feature M2-011
import type { BloqueosAgendaPort } from '../../../../../domain/ports/out/citas/bloqueos-agenda.port';
import { clienteDe } from '../transaccion-prisma.adapter';

export const bloqueosAgendaPrisma: BloqueosAgendaPort = {
  async bloquearMascota({ clinicaId, mascotaId }, tx) {
    await clienteDe(tx).$queryRaw`
      SELECT 1 FROM pg_advisory_xact_lock(20702, hashtext(${clinicaId}::uuid::text || ':' || ${mascotaId}::uuid::text))
    `;
  },

  async bloquearVeterinario(clinicaId, veterinarioId, tx) {
    await clienteDe(tx).$queryRaw`
      SELECT 1 FROM pg_advisory_xact_lock(20701, hashtext(${clinicaId}::uuid::text || ':' || ${veterinarioId}::uuid::text))
    `;
  },
};
