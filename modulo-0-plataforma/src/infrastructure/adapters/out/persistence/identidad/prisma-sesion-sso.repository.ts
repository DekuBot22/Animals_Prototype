// Feature M0-001
// Acceso a datos de `sesion_sso`. La lectura por id de la cookie es previa a la autenticación: el
// id (uuid v4) es el secreto y la clínica sale de la fila. Revocar sí filtra por `clinicaId`.
import type { Prisma, PrismaClient } from '@prisma/client';
import { SesionNavegador } from '../../../../../domain/model/identidad/sesion-navegador';
import { PATRON_UUID } from '../../../../../domain/model/shared/sobre-evento';
import type { SesionSsoRepositoryPort } from '../../../../../domain/ports/out/identidad/sesion-sso.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

export class PrismaSesionSsoRepository implements SesionSsoRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async crear(sesion: SesionNavegador, tx?: ContextoTransaccion): Promise<void> {
    await this.db(tx).sesionSso.create({
      data: {
        id: sesion.id,
        usuarioId: sesion.usuarioId,
        clinicaId: sesion.clinicaId,
        creadaEn: sesion.datos.creadaEn,
        expiraEn: sesion.expiraEn,
      },
    });
  }

  async buscarPorId(id: string): Promise<SesionNavegador | null> {
    // El valor viene de una cookie: si no es un uuid no puede existir (y PostgreSQL lo rechazaría).
    if (!PATRON_UUID.test(id)) return null;
    const fila = await this.prisma.sesionSso.findUnique({ where: { id } });
    return fila
      ? new SesionNavegador({
          id: fila.id,
          usuarioId: fila.usuarioId,
          clinicaId: fila.clinicaId,
          creadaEn: fila.creadaEn,
          expiraEn: fila.expiraEn,
          revocadaEn: fila.revocadaEn,
        })
      : null;
  }

  async revocar(
    id: string,
    usuarioId: string,
    clinicaId: string | null,
    ahora: Date,
  ): Promise<boolean> {
    if (!PATRON_UUID.test(id)) return false;
    const { count } = await this.prisma.sesionSso.updateMany({
      where: { id, usuarioId, clinicaId, revocadaEn: null },
      data: { revocadaEn: ahora },
    });
    return count > 0;
  }
}
