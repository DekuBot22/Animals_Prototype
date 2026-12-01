// Feature M1-004
// Feature M1-005
// Acceso a datos de las mascotas. Todo filtra por `clinicaId` (aislamiento por clínica). Nada se
// borra: no hay ningún `delete`. Prisma Client tipado, sin SQL crudo. El cambio y el control de
// versión van en una sola sentencia (`updateMany` con `version` en el `where`). El peso viaja como
// texto decimal (nunca por `number`); la fecha de nacimiento, como `YYYY-MM-DD`.
import { Prisma, type PrismaClient } from '@prisma/client';
import { MicrochipDuplicadoError } from '../../../../../domain/errors/microchip-duplicado.error';
import { Fallecimiento } from '../../../../../domain/model/registro/fallecimiento';
import {
  Mascota,
  type EstadoMascota,
  type Sexo,
  type Tamano,
} from '../../../../../domain/model/registro/mascota';
import type { MascotaRepositoryPort } from '../../../../../domain/ports/out/registro/mascota.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaMascota = Prisma.MascotaGetPayload<object>;

const aFecha = (ymd: string | null): Date | null =>
  ymd === null ? null : new Date(`${ymd}T00:00:00.000Z`);
const aYmd = (fecha: Date | null): string | null =>
  fecha === null ? null : fecha.toISOString().slice(0, 10);

export function mascotaDeFila(fila: FilaMascota): Mascota {
  return new Mascota({
    id: fila.id,
    clinicaId: fila.clinicaId,
    tutorId: fila.tutorId,
    numeroHistoria: fila.numeroHistoria,
    nombre: fila.nombre,
    especieId: fila.especieId,
    razaId: fila.razaId,
    sexo: fila.sexo as Sexo,
    fechaNacimiento: aYmd(fila.fechaNacimiento),
    fechaNacimientoEstimada: fila.fechaNacimientoEstimada,
    color: fila.color,
    microchip: fila.microchip,
    esterilizado: fila.esterilizado,
    tamano: fila.tamano as Tamano,
    pesoKg: fila.pesoKg === null ? null : fila.pesoKg.toFixed(2),
    alergias: fila.alergias,
    condicionesCronicas: fila.condicionesCronicas,
    alertaComportamiento: fila.alertaComportamiento,
    estado: fila.estado as EstadoMascota,
    fallecimiento:
      fila.fechaFallecimiento === null
        ? null
        : new Fallecimiento({
            fecha: aYmd(fila.fechaFallecimiento) as string,
            causa: fila.causaFallecimiento,
            registradoPor: fila.fallecimientoRegistradoPor,
            registradoEn: fila.fallecimientoRegistradoEn,
          }),
    version: fila.version,
    actualizadoEn: fila.actualizadoEn,
  });
}

/** Los datos que el caso de uso puede cambiar de una mascota (el número de historia no). */
function datosEditables(m: Mascota) {
  return {
    tutorId: m.tutorId,
    nombre: m.nombre,
    especieId: m.especieId,
    razaId: m.razaId,
    sexo: m.sexo,
    fechaNacimiento: aFecha(m.fechaNacimiento),
    fechaNacimientoEstimada: m.fechaNacimientoEstimada,
    color: m.color,
    microchip: m.microchip,
    esterilizado: m.esterilizado,
    tamano: m.tamano,
    pesoKg: m.pesoKg,
    alergias: m.alergias,
    condicionesCronicas: m.condicionesCronicas,
    alertaComportamiento: m.alertaComportamiento,
  };
}

/** M1-005: estado y datos del fallecimiento; solo `Mascota.registrarFallecimiento` los cambia. */
function datosDeFallecimiento(m: Mascota) {
  return {
    estado: m.estado,
    fechaFallecimiento: aFecha(m.fallecimiento?.fecha ?? null),
    causaFallecimiento: m.fallecimiento?.causa ?? null,
    fallecimientoRegistradoPor: m.fallecimiento?.registradoPor ?? null,
    fallecimientoRegistradoEn: m.fallecimiento?.registradoEn ?? null,
  };
}

export class PrismaMascotaRepository implements MascotaRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async buscar(
    clinicaId: string,
    mascotaId: string,
    tx?: ContextoTransaccion,
  ): Promise<Mascota | null> {
    const fila = await this.ejecutar(() =>
      this.db(tx).mascota.findFirst({ where: { id: mascotaId, clinicaId } }),
    );
    return fila ? mascotaDeFila(fila) : null;
  }

  async listarPorTutor(
    clinicaId: string,
    tutorId: string,
    tx?: ContextoTransaccion,
  ): Promise<Mascota[]> {
    const filas = await this.ejecutar(() =>
      this.db(tx).mascota.findMany({
        where: { clinicaId, tutorId },
        orderBy: [{ nombre: 'asc' }, { numeroHistoria: 'asc' }],
      }),
    );
    return filas.map(mascotaDeFila);
  }

  async contarActivasPorTutor(
    clinicaId: string,
    tutorIds: string[],
    tx?: ContextoTransaccion,
  ): Promise<Map<string, number>> {
    const cuentas = new Map<string, number>(tutorIds.map((id) => [id, 0]));
    if (tutorIds.length === 0) return cuentas;
    const grupos = await this.ejecutar(() =>
      this.db(tx).mascota.groupBy({
        by: ['tutorId'],
        where: { clinicaId, tutorId: { in: tutorIds }, estado: 'ACTIVA' },
        _count: { _all: true },
      }),
    );
    for (const g of grupos) cuentas.set(g.tutorId, g._count._all);
    return cuentas;
  }

  async crear(mascota: Mascota, creadoPor: string, tx?: ContextoTransaccion): Promise<void> {
    await this.ejecutar(() =>
      this.db(tx).mascota.create({
        data: {
          id: mascota.id,
          clinicaId: mascota.clinicaId,
          numeroHistoria: mascota.numeroHistoria,
          ...datosEditables(mascota),
          estado: mascota.estado,
          creadoPor,
          actualizadoPor: creadoPor,
          ...(mascota.actualizadoEn
            ? { creadoEn: mascota.actualizadoEn, actualizadoEn: mascota.actualizadoEn }
            : {}),
        },
      }),
    );
  }

  async guardar(
    mascota: Mascota,
    actualizadoPor: string,
    tx?: ContextoTransaccion,
  ): Promise<boolean> {
    const resultado = await this.ejecutar(() =>
      this.db(tx).mascota.updateMany({
        where: { id: mascota.id, clinicaId: mascota.clinicaId, version: mascota.version },
        data: {
          ...datosEditables(mascota),
          ...datosDeFallecimiento(mascota),
          actualizadoPor,
          ...(mascota.actualizadoEn ? { actualizadoEn: mascota.actualizadoEn } : {}),
          version: { increment: 1 },
        },
      }),
    );
    return resultado.count === 1;
  }

  private async ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (error) {
      throw this.traducir(error);
    }
  }

  /**
   * Un microchip repetido (también en una carrera) llega como violación del índice único. Cualquier
   * otro fallo se reemplaza por uno sin el mensaje original: el de Prisma trae los datos de la
   * consulta y el filtro global lo escribiría en el log.
   */
  private traducir(error: unknown): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      if (JSON.stringify(error.meta?.target ?? '').includes('microchip')) {
        return new MicrochipDuplicadoError();
      }
    }
    const motivo =
      error instanceof Prisma.PrismaClientKnownRequestError
        ? error.code
        : error instanceof Error
          ? error.name
          : 'desconocido';
    return new Error(`Falló el acceso a datos de mascotas (${motivo})`);
  }
}
