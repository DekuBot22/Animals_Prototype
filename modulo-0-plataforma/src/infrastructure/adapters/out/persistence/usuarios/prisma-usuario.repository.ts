// Feature M0-004
// Feature M0-005
// Acceso a datos de los usuarios de una clínica. Todo filtra por `clinicaId` (NFR-001). Los tres
// UPDATE de `usuario` son SQL crudo por la misma razón que en M0-002 y M0-003: FR-007 pide la hora
// de la base de datos (`now()`), que Prisma Client no puede escribir en una actualización, y el
// filtro por versión y el cambio ocurren en una sola sentencia. Un usuario nunca se borra (BR-002):
// no hay ningún `delete` sobre `usuario` (solo se quitan vínculos de `usuario_sede` al reasignar
// sedes). Nunca se lee ni se devuelve `contrasena_hash` (NFR-001).
import { Prisma, type PrismaClient } from '@prisma/client';
import { Usuario } from '../../../../../domain/model/usuarios/usuario';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import type {
  FiltroUsuariosLeidos,
  FiltroUsuariosPorRol,
  UsuarioLeido,
  UsuarioRepositoryPort,
} from '../../../../../domain/ports/out/usuarios/usuario.repository.port';
import { traducirUnicidad } from '../clinicas/prisma-clinica.repository';
import { clienteDe } from '../transaccion-prisma.adapter';

/** Sin `contrasenaHash`: ni siquiera sale de la base. */
const SELECCION = {
  id: true,
  clinicaId: true,
  email: true,
  nombre: true,
  roles: true,
  tarjetaProfesional: true,
  activo: true,
  version: true,
  creadoEn: true,
  actualizadoEn: true,
  sedes: { select: { sedeId: true } },
} satisfies Prisma.UsuarioSelect;
type FilaUsuario = Prisma.UsuarioGetPayload<{ select: typeof SELECCION }>;

export function usuarioLeidoDeFila(fila: FilaUsuario): UsuarioLeido {
  return {
    usuario: new Usuario({
      id: fila.id,
      // Un usuario de clínica siempre tiene clínica (solo el SUPERADMIN no, y no se administra aquí).
      clinicaId: fila.clinicaId as string,
      email: fila.email,
      nombre: fila.nombre,
      roles: fila.roles,
      sedes: fila.sedes.map((s) => s.sedeId).sort(),
      tarjetaProfesional: fila.tarjetaProfesional,
      activo: fila.activo,
      version: fila.version,
    }),
    creadoEn: fila.creadoEn,
    actualizadoEn: fila.actualizadoEn,
  };
}

export class PrismaUsuarioRepository implements UsuarioRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async listar(
    clinicaId: string,
    filtro: FiltroUsuariosLeidos,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<UsuarioLeido>> {
    const where: Prisma.UsuarioWhereInput = {
      clinicaId,
      ...(filtro.activo !== undefined ? { activo: filtro.activo } : {}),
      ...(filtro.rol ? { roles: { has: filtro.rol } } : {}),
      ...(filtro.q
        ? {
            OR: [
              { nombre: { contains: filtro.q, mode: 'insensitive' } },
              { email: { contains: filtro.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const total = await this.prisma.usuario.count({ where });
    const filas = await this.prisma.usuario.findMany({
      where,
      select: SELECCION,
      orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
      skip: calcularDesplazamiento(paginacion),
      take: paginacion.tamanoPagina,
    });
    return crearPagina(filas.map(usuarioLeidoDeFila), total, paginacion);
  }

  async listarPorRol(clinicaId: string, filtro: FiltroUsuariosPorRol): Promise<UsuarioLeido[]> {
    const filas = await this.prisma.usuario.findMany({
      where: {
        clinicaId,
        activo: filtro.activo,
        roles: { has: filtro.rol },
        ...(filtro.sedeId ? { sedes: { some: { sedeId: filtro.sedeId } } } : {}),
      },
      select: SELECCION,
      orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
    });
    return filas.map(usuarioLeidoDeFila);
  }

  async buscar(
    clinicaId: string,
    usuarioId: string,
    tx?: ContextoTransaccion,
  ): Promise<UsuarioLeido | null> {
    const fila = await this.db(tx).usuario.findFirst({
      where: { id: usuarioId, clinicaId },
      select: SELECCION,
    });
    return fila ? usuarioLeidoDeFila(fila) : null;
  }

  async crear(
    usuario: Usuario,
    contrasenaHash: string,
    actorId: string,
    tx: ContextoTransaccion,
  ): Promise<void> {
    try {
      await clienteDe(tx).usuario.create({
        data: {
          id: usuario.id,
          clinicaId: usuario.clinicaId,
          email: usuario.email,
          nombre: usuario.nombre,
          contrasenaHash,
          roles: usuario.roles,
          tarjetaProfesional: usuario.tarjetaProfesional,
          activo: usuario.activo,
          debeCambiarContrasena: true,
          creadoPor: actorId,
          actualizadoPor: actorId,
          sedes: { create: usuario.sedes.map((sedeId) => ({ sedeId })) },
        },
      });
    } catch (error) {
      throw traducirUnicidad(error);
    }
  }

  async guardarDatos(usuario: Usuario, actorId: string, tx: ContextoTransaccion): Promise<boolean> {
    const db = clienteDe(tx);
    const filas = await db.$executeRaw`
      UPDATE usuario
         SET nombre = ${usuario.nombre},
             roles = ${usuario.roles}::text[],
             tarjeta_profesional = ${usuario.tarjetaProfesional},
             version = version + 1,
             actualizado_en = now(),
             actualizado_por = ${actorId}::uuid
       WHERE id = ${usuario.id}::uuid
         AND clinica_id = ${usuario.clinicaId}::uuid
         AND version = ${usuario.version}`;
    if (filas !== 1) return false;
    // Las sedes se reemplazan solo si la versión coincidió (la fila de la clínica sigue bloqueada).
    await db.usuarioSede.deleteMany({
      where: { usuarioId: usuario.id, sedeId: { notIn: usuario.sedes } },
    });
    await db.usuarioSede.createMany({
      data: usuario.sedes.map((sedeId) => ({ usuarioId: usuario.id, sedeId })),
      skipDuplicates: true,
    });
    return true;
  }

  async guardarEstado(
    usuario: Usuario,
    actorId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const filas = await clienteDe(tx).$executeRaw`
      UPDATE usuario
         SET activo = ${usuario.activo},
             version = version + 1,
             actualizado_en = now(),
             actualizado_por = ${actorId}::uuid
       WHERE id = ${usuario.id}::uuid
         AND clinica_id = ${usuario.clinicaId}::uuid
         AND version = ${usuario.version}`;
    return filas === 1;
  }

  async restablecerContrasena(
    clinicaId: string,
    usuarioId: string,
    contrasenaHash: string,
    actorId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const filas = await clienteDe(tx).$executeRaw`
      UPDATE usuario
         SET contrasena_hash = ${contrasenaHash},
             debe_cambiar_contrasena = true,
             intentos_fallidos = 0,
             bloqueado_hasta = NULL,
             version = version + 1,
             actualizado_en = now(),
             actualizado_por = ${actorId}::uuid
       WHERE id = ${usuarioId}::uuid
         AND clinica_id = ${clinicaId}::uuid`;
    return filas === 1;
  }

  async contarAdministradoresActivos(
    clinicaId: string,
    exceptoUsuarioId: string | null,
    tx: ContextoTransaccion,
  ): Promise<number> {
    return clienteDe(tx).usuario.count({
      where: {
        clinicaId,
        activo: true,
        roles: { has: 'ADMIN_CLINICA' },
        ...(exceptoUsuarioId ? { id: { not: exceptoUsuarioId } } : {}),
      },
    });
  }
}
