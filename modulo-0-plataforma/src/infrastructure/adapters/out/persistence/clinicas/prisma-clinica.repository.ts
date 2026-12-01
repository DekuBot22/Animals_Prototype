// Feature M0-002
// Feature M0-003
// Acceso a datos de la clínica suscrita. La clínica es el tenant: se busca por su id o por su NIT.
// Todo lo que cuelga de ella (sedes y usuarios) se cuenta y se lee filtrando por `clinicaId`.
// Los dos UPDATE de estado y plan son SQL crudo porque FR-007 pide la hora de la base de datos
// (`now()`), que Prisma Client no puede escribir en una actualización, y porque el filtro por
// versión y el cambio ocurren en una sola sentencia.
import { Prisma, type PrismaClient } from '@prisma/client';
import { EmailDuplicadoError } from '../../../../../domain/errors/email-duplicado.error';
import { NitDuplicadoError } from '../../../../../domain/errors/nit-duplicado.error';
import { Clinica, type EstadoClinica } from '../../../../../domain/model/clinicas/clinica';
import type { FichaClinica } from '../../../../../domain/model/clinicas/ficha-clinica';
import type { PlanSuscripcion } from '../../../../../domain/model/clinicas/plan-suscripcion';
import { Nit } from '../../../../../domain/model/clinicas/nit';
import {
  calcularDesplazamiento,
  crearPagina,
  type Pagina,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type {
  ClinicaRepositoryPort,
  FiltroClinicas,
  RegistroClinica,
  ResumenClinicaLeido,
} from '../../../../../domain/ports/out/clinicas/clinica.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaClinica = Prisma.ClinicaGetPayload<object>;

export function clinicaDeFila(fila: FilaClinica): Clinica {
  return new Clinica({
    id: fila.id,
    razonSocial: fila.razonSocial,
    nombreComercial: fila.nombreComercial,
    nit: fila.nit,
    zonaHoraria: fila.zonaHoraria,
    plan: fila.plan as PlanSuscripcion,
    estado: fila.estado as EstadoClinica,
    motivoSuspension: fila.motivoSuspension,
    telefono: fila.telefono,
    direccion: fila.direccion,
    ciudad: fila.ciudad,
    version: fila.version,
  });
}

/** Una carrera entre dos registros llega como violación de unicidad: se traduce al error de dominio. */
export function traducirUnicidad(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    const objetivo = error.meta?.target;
    const campos = Array.isArray(objetivo) ? objetivo.map(String) : [String(objetivo ?? '')];
    if (campos.some((c) => c.includes('nit'))) return new NitDuplicadoError();
    if (campos.some((c) => c.includes('email'))) return new EmailDuplicadoError();
  }
  return error;
}

export class PrismaClinicaRepository implements ClinicaRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async existeNit(nit: string, tx: ContextoTransaccion): Promise<boolean> {
    const fila = await clienteDe(tx).clinica.findUnique({ where: { nit }, select: { id: true } });
    return fila !== null;
  }

  async existeEmail(email: string, tx: ContextoTransaccion): Promise<boolean> {
    // El correo es único en toda la plataforma (también entre superadministradores): no hay
    // `clinicaId` que filtrar. La consulta está declarada en `BUSQUEDAS_PREVIAS_A_LA_AUTENTICACION`.
    const fila = await clienteDe(tx).usuario.findUnique({ where: { email }, select: { id: true } });
    return fila !== null;
  }

  async registrar(
    registro: RegistroClinica,
    actorId: string,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const db = clienteDe(tx);
    const { clinica, sede, administrador } = registro;
    try {
      await db.clinica.create({
        data: {
          id: clinica.id,
          razonSocial: clinica.razonSocial,
          nombreComercial: clinica.nombreComercial,
          nit: clinica.nit,
          zonaHoraria: clinica.zonaHoraria,
          plan: clinica.plan,
          estado: clinica.estado,
          creadoPor: actorId,
          actualizadoPor: actorId,
        },
      });
      await db.sede.create({
        data: {
          id: sede.id,
          clinicaId: clinica.id,
          nombre: sede.nombre,
          direccion: sede.direccion,
          ciudad: sede.ciudad,
          telefono: sede.telefono,
          creadoPor: actorId,
          actualizadoPor: actorId,
        },
      });
      await db.usuario.create({
        data: {
          id: administrador.id,
          clinicaId: clinica.id,
          email: administrador.email,
          nombre: administrador.nombre,
          contrasenaHash: administrador.contrasenaHash,
          roles: ['ADMIN_CLINICA'],
          debeCambiarContrasena: true,
          creadoPor: actorId,
          actualizadoPor: actorId,
          sedes: { create: [{ sedeId: sede.id }] },
        },
      });
    } catch (error) {
      throw traducirUnicidad(error);
    }
  }

  async buscarFicha(clinicaId: string, tx?: ContextoTransaccion): Promise<FichaClinica | null> {
    const db = this.db(tx);
    const fila = await db.clinica.findUnique({ where: { id: clinicaId } });
    if (!fila) return null;
    const sedesActivas = await db.sede.count({ where: { clinicaId, activa: true } });
    const usuariosActivos = await db.usuario.count({ where: { clinicaId, activo: true } });
    return {
      clinica: clinicaDeFila(fila),
      sedesActivas,
      usuariosActivos,
      creadoEn: fila.creadoEn,
      actualizadoEn: fila.actualizadoEn,
    };
  }

  async bloquearFicha(clinicaId: string, tx: ContextoTransaccion): Promise<FichaClinica | null> {
    // El bloqueo de fila no existe en Prisma Client: SQL crudo, como el de M0-001 con el usuario.
    const bloqueadas = await clienteDe(tx).$queryRaw<Array<{ id: string }>>`
      SELECT id::text AS "id" FROM clinica WHERE id = ${clinicaId}::uuid FOR UPDATE`;
    if (bloqueadas.length === 0) return null;
    return this.buscarFicha(clinicaId, tx);
  }

  async guardarDatos(clinica: Clinica, actorId: string, tx: ContextoTransaccion): Promise<boolean> {
    const filas = await clienteDe(tx).$executeRaw`
      UPDATE clinica
         SET nombre_comercial = ${clinica.nombreComercial},
             telefono = ${clinica.telefono},
             direccion = ${clinica.direccion},
             ciudad = ${clinica.ciudad},
             zona_horaria = ${clinica.zonaHoraria},
             version = version + 1,
             actualizado_en = now(),
             actualizado_por = ${actorId}::uuid
       WHERE id = ${clinica.id}::uuid AND version = ${clinica.version}`;
    return filas === 1;
  }

  async listar(
    filtro: FiltroClinicas,
    paginacion: ParametrosPaginacion,
  ): Promise<Pagina<ResumenClinicaLeido>> {
    const condiciones: Prisma.ClinicaWhereInput[] = [];
    if (filtro.estado) condiciones.push({ estado: filtro.estado });
    if (filtro.q) {
      const nit = Nit.normalizar(filtro.q);
      condiciones.push({
        OR: [
          { nombreComercial: { contains: filtro.q, mode: 'insensitive' } },
          { razonSocial: { contains: filtro.q, mode: 'insensitive' } },
          ...(/^\d+$/.test(nit) ? [{ nit: { contains: nit } }] : []),
        ],
      });
    }
    const where: Prisma.ClinicaWhereInput = condiciones.length > 0 ? { AND: condiciones } : {};

    const total = await this.prisma.clinica.count({ where });
    const filas = await this.prisma.clinica.findMany({
      where,
      orderBy: [{ nombreComercial: 'asc' }, { id: 'asc' }],
      skip: calcularDesplazamiento(paginacion),
      take: paginacion.tamanoPagina,
    });

    const ids = filas.map((f) => f.id);
    const sedes = await this.prisma.sede.groupBy({
      by: ['clinicaId'],
      where: { clinicaId: { in: ids }, activa: true },
      _count: { _all: true },
    });
    const usuarios = await this.prisma.usuario.groupBy({
      by: ['clinicaId'],
      where: { clinicaId: { in: ids }, activo: true },
      _count: { _all: true },
    });
    const sedesDe = new Map(sedes.map((s) => [s.clinicaId, s._count._all]));
    const usuariosDe = new Map(usuarios.map((u) => [u.clinicaId, u._count._all]));

    return crearPagina(
      filas.map((fila) => ({
        clinica: clinicaDeFila(fila),
        sedesActivas: sedesDe.get(fila.id) ?? 0,
        usuariosActivos: usuariosDe.get(fila.id) ?? 0,
      })),
      total,
      paginacion,
    );
  }

  async guardarEstado(
    clinica: Clinica,
    actorId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const filas = await clienteDe(tx).$executeRaw`
      UPDATE clinica
         SET estado = ${clinica.estado},
             motivo_suspension = ${clinica.motivoSuspension},
             version = version + 1,
             actualizado_en = now(),
             actualizado_por = ${actorId}::uuid
       WHERE id = ${clinica.id}::uuid AND version = ${clinica.version}`;
    return filas === 1;
  }

  async guardarPlan(clinica: Clinica, actorId: string, tx: ContextoTransaccion): Promise<boolean> {
    const filas = await clienteDe(tx).$executeRaw`
      UPDATE clinica
         SET plan = ${clinica.plan},
             version = version + 1,
             actualizado_en = now(),
             actualizado_por = ${actorId}::uuid
       WHERE id = ${clinica.id}::uuid AND version = ${clinica.version}`;
    return filas === 1;
  }
}
