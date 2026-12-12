// Feature M2-013
import { Injectable } from '@nestjs/common';
import { Prisma, type Hospitalizacion, type TramoHospitalizacion } from '@prisma/client';
import type {
  JaulaDelTablero,
  OcupacionDeJaula,
  EstadoHospitalizacion,
} from '../../../../../domain/model/hospitalizacion/tablero';
import { calcularDesplazamiento, crearPagina } from '../../../../../domain/model/shared/paginacion';
import type {
  ConsultaHospitalizacionRepositoryPort,
  DetalleHospitalizacion,
  FilaHistorial,
  FiltrosHistorial,
  TramoConsultado,
} from '../../../../../domain/ports/out/hospitalizacion/consulta-hospitalizacion.repository.port';
import { PrismaService } from '../prisma.service';

type JaulaSql = Omit<JaulaDelTablero, 'ocupante'> & {
  ocupante: (Omit<OcupacionDeJaula, 'ingresoEn'> & { ingresoEn: string }) | null;
};

const ORDEN_TRAMOS = [
  { desde: 'desc' },
  { id: 'desc' },
] satisfies Prisma.TramoHospitalizacionOrderByWithRelationInput[];

@Injectable()
export class PrismaConsultaHospitalizacionRepository
  implements ConsultaHospitalizacionRepositoryPort
{
  constructor(private readonly prisma: PrismaService) {}

  async tablero(clinicaId: string, sedeId: string): Promise<JaulaDelTablero[]> {
    const filas = await this.prisma.$queryRaw<JaulaSql[]>`
      SELECT j.id AS "jaulaId", j.codigo, j.area, j.estado,
        CASE WHEN h.id IS NULL THEN NULL ELSE jsonb_build_object(
          'hospitalizacionId', h.id,
          'mascotaId', h.mascota_id,
          'mascotaNombre', h.mascota_nombre,
          'especieNombre', h.especie_nombre,
          'alertas', h.alertas,
          'tutorNombre', h.tutor_nombre,
          'ingresoEn', h.ingreso_en,
          'infeccioso', h.infeccioso,
          'veterinarioId', h.veterinario_id,
          'veterinarioNombre', h.veterinario_nombre,
          'requiereAlta', h.requiere_alta,
          'motivoRequiereAlta', h.motivo_requiere_alta
        ) END AS ocupante
      FROM jaula j
      LEFT JOIN (
        tramo_hospitalizacion t
        JOIN hospitalizacion h
          ON h.clinica_id = t.clinica_id AND h.id = t.hospitalizacion_id AND h.estado = 'ACTIVA'
      ) ON t.clinica_id = j.clinica_id AND t.jaula_id = j.id
        AND h.sede_id = j.sede_id AND t.hasta IS NULL
      WHERE j.clinica_id = ${clinicaId}::uuid AND j.sede_id = ${sedeId}::uuid
        AND j.estado IN ('ACTIVA', 'FUERA_DE_SERVICIO')
    `;
    return filas.map(({ ocupante, ...jaula }) => ({
      ...jaula,
      ocupante: ocupante && { ...ocupante, ingresoEn: new Date(ocupante.ingresoEn) },
    }));
  }

  async detalle(
    clinicaId: string,
    hospitalizacionId: string,
  ): Promise<DetalleHospitalizacion | null> {
    const fila = await this.prisma.$transaction(
      (db) =>
        db.hospitalizacion.findUnique({
          where: { clinicaId_id: { clinicaId, id: hospitalizacionId } },
          include: { tramos: { orderBy: [{ desde: 'asc' }, { id: 'asc' }] } },
        }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    if (!fila) return null;
    const { id, tramos, estado, alertas, tutorTipoDocumento, ...estancia } = fila;
    return {
      ...estancia,
      hospitalizacionId: id,
      estado: estado as EstadoHospitalizacion,
      alertas: alertas as unknown as DetalleHospitalizacion['alertas'],
      tutorTipoDocumento: tutorTipoDocumento as DetalleHospitalizacion['tutorTipoDocumento'],
      tramos: tramos.map(proyectarTramo),
    };
  }

  historial(clinicaId: string, filtros: FiltrosHistorial) {
    const { sedes, estado, inicio, finExclusivo } = filtros;
    const where: Prisma.HospitalizacionWhereInput = {
      clinicaId,
      sedeId: { in: [...sedes] },
      estado,
      ingresoEn: finExclusivo && { lt: finExclusivo },
      OR: inicio && [{ estado: 'ACTIVA' }, { altaEn: { gte: inicio } }],
    };

    return this.prisma.$transaction(
      async (db) => {
        const total = await db.hospitalizacion.count({ where });
        const skip = calcularDesplazamiento(filtros);
        if (skip >= total) return crearPagina<FilaHistorial>([], total, filtros);
        const filas = await db.hospitalizacion.findMany({
          where,
          orderBy: [{ ingresoEn: 'desc' }, { id: 'desc' }],
          skip,
          take: filtros.tamanoPagina,
          select: {
            id: true,
            sedeId: true,
            estado: true,
            motivoAlta: true,
            ingresoEn: true,
            altaEn: true,
            mascotaId: true,
            mascotaNombre: true,
            especieNombre: true,
            tramos: {
              orderBy: ORDEN_TRAMOS,
              take: 1,
              select: { jaulaId: true, jaulaCodigo: true, area: true },
            },
          },
        });
        return crearPagina(filas.map(proyectarFila), total, filtros);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}

function proyectarTramo(fila: TramoHospitalizacion): TramoConsultado {
  return {
    tramoId: fila.id,
    jaulaId: fila.jaulaId,
    jaulaCodigo: fila.jaulaCodigo,
    area: fila.area as TramoConsultado['area'],
    tarifaNoche: fila.tarifaNoche.toFixed(2),
    categoriaImpuesto: fila.categoriaImpuesto as TramoConsultado['categoriaImpuesto'],
    desde: fila.desde,
    hasta: fila.hasta,
    motivoTraslado: fila.motivoTraslado,
  };
}

function proyectarFila({
  id,
  estado,
  tramos: [tramo],
  ...estancia
}: Pick<
  Hospitalizacion,
  | 'id'
  | 'sedeId'
  | 'estado'
  | 'motivoAlta'
  | 'ingresoEn'
  | 'altaEn'
  | 'mascotaId'
  | 'mascotaNombre'
  | 'especieNombre'
> & { tramos: Pick<TramoHospitalizacion, 'jaulaId' | 'jaulaCodigo' | 'area'>[] }): FilaHistorial {
  return {
    ...estancia,
    hospitalizacionId: id,
    estado: estado as EstadoHospitalizacion,
    jaula: tramo
      ? {
          jaulaId: tramo.jaulaId,
          codigo: tramo.jaulaCodigo,
          area: tramo.area as TramoConsultado['area'],
        }
      : null,
  };
}
