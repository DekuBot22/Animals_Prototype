// Feature M2-001
// Feature M2-006
// Feature M2-005
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { VersionEnConflictoError } from '../../../../../domain/errors/error-dominio';
import { FranjaSuperpuestaError } from '../../../../../domain/errors/horarios.error';
import type {
  AgendaGuardada,
  VeterinarioPlataforma,
} from '../../../../../domain/model/horarios/agenda-veterinario';
import type {
  BloqueoGuardado,
  DatosBloqueo,
  MotivoBloqueo,
} from '../../../../../domain/model/horarios/bloqueo';
import type { DatosClinicaSede } from '../../../../../domain/model/horarios/datos-clinica-sede';
import type { DatosFranja } from '../../../../../domain/model/horarios/franja';
import type {
  FiltroBloqueos,
  HorariosRepositoryPort,
} from '../../../../../domain/ports/out/horarios/horarios.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';
import { PrismaService } from '../prisma.service';

type FranjaPersistida = DatosFranja & { veterinarioId: string };
const LECTURA_CONSISTENTE = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead };

@Injectable()
export class PrismaHorariosRepository implements HorariosRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  listarAgendas(
    clinicaId: string,
    sedeId?: string,
    opciones?: { incluirHistoricas: boolean },
  ): Promise<AgendaGuardada[]> {
    return this.prisma.$transaction(async (tx) => {
      const agendas = await tx.veterinarioAgenda.findMany({
        where: {
          clinicaId,
          ...(sedeId && !opciones?.incluirHistoricas
            ? { activoEnM0: true, sedes: { has: sedeId }, franjas: { some: { clinicaId, sedeId } } }
            : {}),
        },
        orderBy: [{ nombre: 'asc' }, { veterinarioId: 'asc' }],
      });
      const franjas = await leerFranjas(tx, clinicaId, { sedeId });
      const porVeterinario = new Map<string, DatosFranja[]>();
      for (const { veterinarioId, ...franja } of franjas) {
        const lista = porVeterinario.get(veterinarioId) ?? [];
        lista.push(franja);
        porVeterinario.set(veterinarioId, lista);
      }
      return agendas.map(({ clinicaId: _clinicaId, ...agenda }) => ({
        ...agenda,
        franjas: porVeterinario.get(agenda.veterinarioId) ?? [],
      }));
    }, LECTURA_CONSISTENTE);
  }

  obtenerAgenda(
    clinicaId: string,
    veterinarioId: string,
    contexto?: ContextoTransaccion,
  ): Promise<AgendaGuardada | null> {
    const leer = async (tx: Prisma.TransactionClient) => {
      const fila = await tx.veterinarioAgenda.findUnique({
        where: { clinicaId_veterinarioId: { clinicaId, veterinarioId } },
      });
      if (!fila) return null;
      const { clinicaId: _clinicaId, ...agenda } = fila;
      const franjas = (await leerFranjas(tx, clinicaId, { veterinarioId })).map(
        ({ veterinarioId: _veterinarioId, ...franja }) => franja,
      );
      return { ...agenda, franjas };
    };
    return contexto
      ? leer(clienteDe(contexto))
      : this.prisma.$transaction(leer, LECTURA_CONSISTENTE);
  }

  async sincronizarVeterinarios(
    clinicaId: string,
    activos: readonly VeterinarioPlataforma[],
    sincronizadoEn: Date,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await bloquearSincronizacion(tx, clinicaId);
      await tx.veterinarioAgenda.updateMany({
        where: {
          clinicaId,
          veterinarioId: { notIn: activos.map((activo) => activo.veterinarioId) },
          sincronizadoEn: { lte: sincronizadoEn },
        },
        data: { activoEnM0: false, sincronizadoEn },
      });
      for (const veterinario of activos) {
        await copiarVeterinario(tx, clinicaId, veterinario, sincronizadoEn);
      }
    });
  }

  async reemplazarFranjas(
    clinicaId: string,
    veterinario: VeterinarioPlataforma,
    franjas: readonly DatosFranja[],
    version: number,
    sincronizadoEn: Date,
  ): Promise<number> {
    const { veterinarioId } = veterinario;
    try {
      return await this.prisma.$transaction(async (tx) => {
        await copiarVeterinario(tx, clinicaId, veterinario, sincronizadoEn);
        const nuevaVersion = await borrarFranjasConVersion(tx, clinicaId, veterinarioId, version);
        if (franjas.length > 0) {
          const filas = franjas.map(
            (franja) => Prisma.sql`(
            ${clinicaId}::uuid, ${randomUUID()}::uuid, ${veterinarioId}::uuid,
            ${franja.sedeId}::uuid, ${franja.diaSemana}::integer, ${franja.horaInicio}::time, ${franja.horaFin}::time
          )`,
          );
          await tx.$executeRaw`
            INSERT INTO horario_franja
              (clinica_id, id, veterinario_id, sede_id, dia_semana, hora_inicio, hora_fin)
            VALUES ${Prisma.join(filas)}
          `;
        }
        return nuevaVersion;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2010' &&
        error.meta?.code === '23P01'
      ) {
        throw new FranjaSuperpuestaError();
      }
      throw error;
    }
  }

  quitarFranjas(clinicaId: string, veterinarioId: string, version: number): Promise<number> {
    return this.prisma.$transaction((tx) =>
      borrarFranjasConVersion(tx, clinicaId, veterinarioId, version),
    );
  }

  async listarBloqueos(
    clinicaId: string,
    filtro: FiltroBloqueos,
    tx?: ContextoTransaccion,
  ): Promise<BloqueoGuardado[]> {
    const cliente = tx ? clienteDe(tx) : this.prisma;
    const filas = await cliente.bloqueoAgenda.findMany({
      where: {
        clinicaId,
        veterinarioId: filtro.veterinarioId,
        inicio: filtro.hasta ? { lt: filtro.hasta } : undefined,
        fin: filtro.desde ? { gt: filtro.desde } : undefined,
      },
      orderBy: [{ inicio: 'asc' }, { id: 'asc' }],
    });
    return filas.map(({ clinicaId: _clinicaId, id, motivo, ...bloqueo }) => ({
      ...bloqueo,
      bloqueoId: id,
      motivo: motivo as MotivoBloqueo,
    }));
  }

  async agregarBloqueo(clinicaId: string, creadoPor: string, datos: DatosBloqueo): Promise<string> {
    const id = randomUUID();
    await this.prisma.bloqueoAgenda.create({ data: { ...datos, clinicaId, id, creadoPor } });
    return id;
  }

  async eliminarBloqueo(clinicaId: string, id: string): Promise<boolean> {
    const resultado = await this.prisma.bloqueoAgenda.deleteMany({ where: { clinicaId, id } });
    return resultado.count > 0;
  }

  async sincronizarClinicaSedes(
    clinicaId: string,
    datos: DatosClinicaSede,
    sincronizadoEn: Date,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await bloquearSincronizacion(tx, clinicaId);
      const actual = await tx.datosClinica.findUnique({
        where: { clinicaId },
        select: { sincronizadoEn: true },
      });
      if (actual && actual.sincronizadoEn > sincronizadoEn) return;
      const clinica = { ...datos.clinica, sincronizadoEn };
      await tx.datosClinica.upsert({
        where: { clinicaId },
        create: { clinicaId, ...clinica },
        update: clinica,
      });
      await tx.datosSede.updateMany({
        where: { clinicaId, sedeId: { notIn: datos.sedes.map((sede) => sede.sedeId) } },
        data: { activa: false, sincronizadoEn },
      });
      for (const sede of datos.sedes) {
        const { sedeId, ...campos } = sede;
        const copia = { ...campos, sincronizadoEn };
        await tx.datosSede.upsert({
          where: { clinicaId_sedeId: { clinicaId, sedeId } },
          create: { clinicaId, sedeId, ...copia },
          update: copia,
        });
      }
    });
  }

  leerClinicaSedes(clinicaId: string): Promise<DatosClinicaSede | null> {
    return this.prisma.$transaction(async (tx) => {
      const clinica = await tx.datosClinica.findUnique({
        where: { clinicaId },
        select: { nombreComercial: true, zonaHoraria: true },
      });
      if (!clinica) return null;
      const sedes = await tx.datosSede.findMany({
        where: { clinicaId },
        select: { sedeId: true, nombre: true, direccion: true, telefono: true, activa: true },
        orderBy: { sedeId: 'asc' },
      });
      return { clinica, sedes };
    }, LECTURA_CONSISTENTE);
  }
}

async function borrarFranjasConVersion(
  tx: Prisma.TransactionClient,
  clinicaId: string,
  veterinarioId: string,
  version: number,
): Promise<number> {
  const cambio = await tx.veterinarioAgenda.updateMany({
    where: { clinicaId, veterinarioId, version },
    data: { version: { increment: 1 } },
  });
  if (cambio.count !== 1) throw new VersionEnConflictoError();
  await tx.horarioFranja.deleteMany({ where: { clinicaId, veterinarioId } });
  return version + 1;
}

async function copiarVeterinario(
  tx: Prisma.TransactionClient,
  clinicaId: string,
  veterinario: VeterinarioPlataforma,
  sincronizadoEn: Date,
) {
  const { veterinarioId, ...datos } = veterinario;
  const copia = { ...datos, activoEnM0: true, sincronizadoEn };
  await tx.veterinarioAgenda.createMany({
    data: [{ clinicaId, veterinarioId, ...copia }],
    skipDuplicates: true,
  });
  await tx.veterinarioAgenda.updateMany({
    where: { clinicaId, veterinarioId, sincronizadoEn: { lte: sincronizadoEn } },
    data: copia,
  });
}

async function bloquearSincronizacion(tx: Prisma.TransactionClient, clinicaId: string) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${clinicaId}::uuid::text, 0))`;
}

/** PostgreSQL admite 24:00 como TIME. La lectura textual conserva esta hora sin convertirla en un Date. */
function leerFranjas(
  tx: Prisma.TransactionClient,
  clinicaId: string,
  filtro: { veterinarioId?: string; sedeId?: string },
) {
  const veterinario = filtro.veterinarioId
    ? Prisma.sql`AND veterinario_id = ${filtro.veterinarioId}::uuid`
    : Prisma.empty;
  const sede = filtro.sedeId ? Prisma.sql`AND sede_id = ${filtro.sedeId}::uuid` : Prisma.empty;
  return tx.$queryRaw<FranjaPersistida[]>`
    SELECT veterinario_id AS "veterinarioId", sede_id AS "sedeId", dia_semana AS "diaSemana",
           left(hora_inicio::text, 5) AS "horaInicio", left(hora_fin::text, 5) AS "horaFin"
    FROM horario_franja
    WHERE clinica_id = ${clinicaId}::uuid ${veterinario} ${sede}
    ORDER BY dia_semana, hora_inicio, sede_id
  `;
}
