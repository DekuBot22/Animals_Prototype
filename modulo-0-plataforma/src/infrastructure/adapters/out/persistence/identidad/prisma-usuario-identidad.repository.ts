// Feature M0-001
// Acceso a datos de `usuario` para identidad. Salvo la búsqueda por correo del inicio de sesión
// (el correo es único en toda la plataforma y aún no se conoce la clínica), todo filtra por
// `clinicaId` (`null` = SUPERADMIN).
import type { Prisma, PrismaClient } from '@prisma/client';
import { Usuario } from '../../../../../domain/model/identidad/usuario';
import type { EstadoClinica } from '../../../../../domain/model/identidad/usuario';
import type { UsuarioIdentidadRepositoryPort } from '../../../../../domain/ports/out/identidad/usuario-identidad.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

const INCLUIR = {
  clinica: true,
  sedes: { include: { sede: true } },
} satisfies Prisma.UsuarioInclude;
type FilaUsuario = Prisma.UsuarioGetPayload<{ include: typeof INCLUIR }>;

export function usuarioDeFila(fila: FilaUsuario): Usuario {
  return new Usuario({
    id: fila.id,
    clinica: fila.clinica
      ? {
          id: fila.clinica.id,
          estado: fila.clinica.estado as EstadoClinica,
          zonaHoraria: fila.clinica.zonaHoraria,
        }
      : null,
    email: fila.email,
    nombre: fila.nombre,
    contrasenaHash: fila.contrasenaHash,
    roles: fila.roles,
    tarjetaProfesional: fila.tarjetaProfesional,
    activo: fila.activo,
    debeCambiarContrasena: fila.debeCambiarContrasena,
    intentosFallidos: fila.intentosFallidos,
    bloqueadoHasta: fila.bloqueadoHasta,
    sedes: fila.sedes
      .filter((s) => s.sede.activa)
      .map((s) => s.sedeId)
      .sort(),
  });
}

export class PrismaUsuarioIdentidadRepository implements UsuarioIdentidadRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async bloquearPorEmail(email: string, tx: ContextoTransaccion): Promise<Usuario | null> {
    const db = clienteDe(tx);
    const bloqueadas = await db.$queryRaw<Array<{ id: string }>>`
      SELECT id::text AS "id" FROM usuario WHERE email = ${email} FOR UPDATE`;
    if (bloqueadas.length === 0) return null;
    const fila = await db.usuario.findUnique({ where: { id: bloqueadas[0].id }, include: INCLUIR });
    return fila ? usuarioDeFila(fila) : null;
  }

  async buscarPorId(
    usuarioId: string,
    clinicaId: string | null,
    tx?: ContextoTransaccion,
  ): Promise<Usuario | null> {
    const fila = await this.db(tx).usuario.findFirst({
      where: { id: usuarioId, clinicaId },
      include: INCLUIR,
    });
    return fila ? usuarioDeFila(fila) : null;
  }

  async guardarIntentos(usuario: Usuario, tx: ContextoTransaccion): Promise<void> {
    await clienteDe(tx).usuario.updateMany({
      where: { id: usuario.id, clinicaId: usuario.clinicaId },
      data: {
        intentosFallidos: usuario.intentosFallidos,
        bloqueadoHasta: usuario.bloqueadoHasta,
      },
    });
  }

  async guardarContrasena(usuario: Usuario, tx: ContextoTransaccion): Promise<void> {
    await clienteDe(tx).usuario.updateMany({
      where: { id: usuario.id, clinicaId: usuario.clinicaId },
      data: {
        contrasenaHash: usuario.contrasenaHash,
        debeCambiarContrasena: false,
        version: { increment: 1 },
        actualizadoPor: usuario.id,
      },
    });
  }
}
