// Feature M1-010
// Feature M1-015
// Acceso a datos de las vacunas aplicadas. Prisma Client tipado, sin SQL crudo. Todo filtra por
// `clinicaId`. Solo se agrega (al finalizar la atención, en su transacción); nada se edita ni se
// borra. Una línea de insumo solo da una vacuna aplicada: el índice único
// `uq_vacuna_aplicada_clinica_insumo_linea` lo garantiza aunque dos finalizaciones lleguen a la vez.
import { Prisma, type PrismaClient } from '@prisma/client';
import { VacunaAplicada } from '../../../../../domain/model/clinica/vacuna-aplicada';
import type { VacunaAplicadaRepositoryPort } from '../../../../../domain/ports/out/clinica/vacuna-aplicada.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

type FilaVacuna = Prisma.VacunaAplicadaGetPayload<object>;

const aFecha = (ymd: string | null): Date | null =>
  ymd === null ? null : new Date(`${ymd}T00:00:00.000Z`);

export function vacunaAplicadaDeFila(fila: FilaVacuna): VacunaAplicada {
  return new VacunaAplicada({
    id: fila.id,
    clinicaId: fila.clinicaId,
    sedeId: fila.sedeId,
    mascotaId: fila.mascotaId,
    atencionId: fila.atencionId,
    insumoLineaId: fila.insumoLineaId,
    productoId: fila.productoId,
    nombreVacuna: fila.nombreVacuna,
    loteId: fila.loteId,
    codigoLote: fila.codigoLote,
    dosisCodigo: fila.dosisCodigo,
    dosisNombre: fila.dosisNombre,
    aplicadaEn: fila.aplicadaEn,
    proximaDosisFecha:
      fila.proximaDosisFecha === null ? null : fila.proximaDosisFecha.toISOString().slice(0, 10),
    veterinarioId: fila.veterinarioId,
    veterinarioNombre: fila.veterinarioNombre,
  });
}

export class PrismaVacunaAplicadaRepository implements VacunaAplicadaRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async agregar(vacuna: VacunaAplicada, tx: ContextoTransaccion): Promise<void> {
    await this.ejecutar(() =>
      this.db(tx).vacunaAplicada.create({
        data: {
          id: vacuna.id,
          clinicaId: vacuna.clinicaId,
          sedeId: vacuna.sedeId,
          mascotaId: vacuna.mascotaId,
          atencionId: vacuna.atencionId,
          insumoLineaId: vacuna.insumoLineaId,
          productoId: vacuna.productoId,
          nombreVacuna: vacuna.nombreVacuna,
          loteId: vacuna.loteId,
          codigoLote: vacuna.codigoLote,
          dosisCodigo: vacuna.dosisCodigo,
          dosisNombre: vacuna.dosisNombre,
          aplicadaEn: vacuna.aplicadaEn,
          proximaDosisFecha: aFecha(vacuna.proximaDosisFecha),
          veterinarioId: vacuna.veterinarioId,
          veterinarioNombre: vacuna.veterinarioNombre,
        },
      }),
    );
  }

  async listarPorAtencion(
    clinicaId: string,
    atencionId: string,
    tx?: ContextoTransaccion,
  ): Promise<VacunaAplicada[]> {
    const filas = await this.ejecutar(() =>
      this.db(tx).vacunaAplicada.findMany({
        where: { clinicaId, atencionId },
        orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
      }),
    );
    return filas.map(vacunaAplicadaDeFila);
  }

  async listarPorMascota(clinicaId: string, mascotaId: string): Promise<VacunaAplicada[]> {
    const filas = await this.ejecutar(() =>
      this.db().vacunaAplicada.findMany({
        where: { clinicaId, mascotaId },
        orderBy: [{ aplicadaEn: 'asc' }, { id: 'asc' }],
      }),
    );
    return filas.map(vacunaAplicadaDeFila);
  }

  private async ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (error) {
      throw this.traducir(error);
    }
  }

  /** Un fallo de Prisma trae los datos de la consulta: se reemplaza por uno sin ellos. */
  private traducir(error: unknown): unknown {
    const motivo =
      error instanceof Prisma.PrismaClientKnownRequestError
        ? error.code
        : error instanceof Error
          ? error.name
          : 'desconocido';
    return new Error(`Falló el acceso a datos de las vacunas aplicadas (${motivo})`);
  }
}
