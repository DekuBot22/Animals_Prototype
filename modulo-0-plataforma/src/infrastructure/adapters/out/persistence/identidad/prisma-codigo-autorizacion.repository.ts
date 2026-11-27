// Feature M0-001
// Acceso a datos de `codigo_autorizacion`. Canjear es previo a la autenticación (la app solo
// tiene el código): el hash SHA-256 es el secreto y la clínica sale de la fila (`clinicaId`).
import type { PrismaClient } from '@prisma/client';
import { CodigoAutorizacion } from '../../../../../domain/model/identidad/codigo-autorizacion';
import type { CodigoAutorizacionRepositoryPort } from '../../../../../domain/ports/out/identidad/codigo-autorizacion.repository.port';

export class PrismaCodigoAutorizacionRepository implements CodigoAutorizacionRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async crear(codigo: CodigoAutorizacion): Promise<void> {
    await this.prisma.codigoAutorizacion.create({
      data: {
        codigoHash: codigo.codigoHash,
        usuarioId: codigo.usuarioId,
        clinicaId: codigo.clinicaId,
        volverA: codigo.datos.volverA,
        expiraEn: codigo.datos.expiraEn,
      },
    });
  }

  async consumir(codigoHash: string, ahora: Date): Promise<CodigoAutorizacion | null> {
    // Una sola sentencia UPDATE: solo uno de dos canjes simultáneos ve `usado_en IS NULL`.
    const { count } = await this.prisma.codigoAutorizacion.updateMany({
      where: { codigoHash, usadoEn: null, expiraEn: { gt: ahora } },
      data: { usadoEn: ahora },
    });
    if (count === 0) return null;
    const fila = await this.prisma.codigoAutorizacion.findUnique({ where: { codigoHash } });
    if (!fila) return null;
    return new CodigoAutorizacion({
      codigoHash: fila.codigoHash,
      usuarioId: fila.usuarioId,
      clinicaId: fila.clinicaId,
      volverA: fila.volverA,
      expiraEn: fila.expiraEn,
      usadoEn: fila.usadoEn,
    });
  }
}
