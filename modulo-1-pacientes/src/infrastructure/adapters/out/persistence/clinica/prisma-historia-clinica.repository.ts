// Feature M1-013
// Acceso a datos de solo lectura de la historia clínica. Prisma Client tipado, sin SQL crudo. Todo
// filtra por `clinicaId` y por la mascota (no por el tutor: la historia sigue al animal, BR-001).
// Solo lee lo definitivo: atenciones `FINALIZADA`, recetas `EMITIDA` y consentimientos cuya atención
// está `FINALIZADA` (FR-004, SC-002). Cada lectura trae solo los primeros `limite` registros, con el
// mismo orden que usa `HistoriaClinica.componer` (fecha descendente, luego `id` descendente), y su
// total aparte; los índices parciales de la migración `consultar_historia_clinica` los sirven sin
// ordenar. El consentimiento no trae la imagen de la firma. No escribe nada.
import { Prisma, type PrismaClient } from '@prisma/client';
import type { Atencion } from '../../../../../domain/model/clinica/atencion';
import type {
  ResumenDeConsentimiento,
  TipoDeConsentimiento,
  TipoDeFirmante,
} from '../../../../../domain/model/clinica/consentimiento-informado';
import {
  puntoDePeso,
  type PuntoDePeso,
} from '../../../../../domain/model/clinica/historia-clinica';
import type { VacunaAplicada } from '../../../../../domain/model/clinica/vacuna-aplicada';
import type {
  ConsultaDeFuente,
  FuenteDeHistoria,
  HistoriaClinicaRepositoryPort,
  RecetaEmitidaConItems,
} from '../../../../../domain/ports/out/clinica/historia-clinica.repository.port';
import { atencionDeFila, examenDeJson } from './prisma-atencion.repository';
import { recetaDeFila } from './prisma-receta.repository';
import { vacunaAplicadaDeFila } from './prisma-vacuna-aplicada.repository';

const SIN_FIRMA = {
  id: true,
  clinicaId: true,
  atencionId: true,
  servicioLineaId: true,
  tipo: true,
  texto: true,
  firmanteNombre: true,
  firmanteTipoDocumento: true,
  firmanteNumeroDocumento: true,
  firmanteTipo: true,
  relacionConTutor: true,
  firmadoEn: true,
  registradoPor: true,
} satisfies Prisma.ConsentimientoSelect;

type FilaSinFirma = Prisma.ConsentimientoGetPayload<{ select: typeof SIN_FIRMA }>;

function resumenDeFila(fila: FilaSinFirma): ResumenDeConsentimiento {
  return {
    id: fila.id,
    clinicaId: fila.clinicaId,
    atencionId: fila.atencionId,
    servicioLineaId: fila.servicioLineaId,
    tipo: fila.tipo as TipoDeConsentimiento,
    texto: fila.texto,
    firmante: {
      tipo: fila.firmanteTipo as TipoDeFirmante,
      nombre: fila.firmanteNombre,
      tipoDocumento: fila.firmanteTipoDocumento,
      numeroDocumento: fila.firmanteNumeroDocumento,
      relacionConTutor: fila.relacionConTutor,
    },
    firmadoEn: fila.firmadoEn,
    registradoPor: fila.registradoPor,
  };
}

/** `{ gte, lt }` solo con los límites que hay (instantes `desde` incluido y `hasta` excluido). */
function rango(consulta: ConsultaDeFuente): { gte?: Date; lt?: Date } {
  return {
    ...(consulta.desde ? { gte: consulta.desde } : {}),
    ...(consulta.hasta ? { lt: consulta.hasta } : {}),
  };
}

export class PrismaHistoriaClinicaRepository implements HistoriaClinicaRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async atenciones(consulta: ConsultaDeFuente): Promise<FuenteDeHistoria<Atencion>> {
    const { clinicaId, mascotaId } = consulta;
    const where: Prisma.AtencionWhereInput = {
      clinicaId,
      mascotaId,
      estado: 'FINALIZADA',
      finalizadaEn: rango(consulta),
    };
    const [total, filas] = await this.ejecutar(() =>
      Promise.all([
        this.prisma.atencion.count({ where }),
        this.prisma.atencion.findMany({
          where,
          orderBy: [{ finalizadaEn: 'desc' }, { id: 'desc' }],
          take: consulta.limite,
        }),
      ]),
    );
    return { total, filas: filas.map(atencionDeFila) };
  }

  async vacunas(consulta: ConsultaDeFuente): Promise<FuenteDeHistoria<VacunaAplicada>> {
    const { clinicaId, mascotaId } = consulta;
    const where: Prisma.VacunaAplicadaWhereInput = {
      clinicaId,
      mascotaId,
      aplicadaEn: rango(consulta),
    };
    const [total, filas] = await this.ejecutar(() =>
      Promise.all([
        this.prisma.vacunaAplicada.count({ where }),
        this.prisma.vacunaAplicada.findMany({
          where,
          orderBy: [{ aplicadaEn: 'desc' }, { id: 'desc' }],
          take: consulta.limite,
        }),
      ]),
    );
    return { total, filas: filas.map(vacunaAplicadaDeFila) };
  }

  async recetas(consulta: ConsultaDeFuente): Promise<FuenteDeHistoria<RecetaEmitidaConItems>> {
    const { clinicaId, mascotaId } = consulta;
    const where: Prisma.RecetaWhereInput = {
      clinicaId,
      mascotaId,
      estado: 'EMITIDA',
      emitidaEn: rango(consulta),
    };
    const [total, filas] = await this.ejecutar(() =>
      Promise.all([
        this.prisma.receta.count({ where }),
        this.prisma.receta.findMany({
          where,
          orderBy: [{ emitidaEn: 'desc' }, { id: 'desc' }],
          take: consulta.limite,
          include: { _count: { select: { items: true } } },
        }),
      ]),
    );
    return {
      total,
      filas: filas.map((fila) => ({
        receta: recetaDeFila(fila),
        cantidadDeItems: fila._count.items,
      })),
    };
  }

  async consentimientos(
    consulta: ConsultaDeFuente,
  ): Promise<FuenteDeHistoria<ResumenDeConsentimiento>> {
    const { clinicaId, mascotaId } = consulta;
    // El consentimiento no guarda la mascota: se llega por su atención, que debe estar finalizada.
    const where: Prisma.ConsentimientoWhereInput = {
      clinicaId,
      firmadoEn: rango(consulta),
      atencion: { clinicaId, mascotaId, estado: 'FINALIZADA' },
    };
    const [total, filas] = await this.ejecutar(() =>
      Promise.all([
        this.prisma.consentimiento.count({ where }),
        this.prisma.consentimiento.findMany({
          where,
          select: SIN_FIRMA,
          orderBy: [{ firmadoEn: 'desc' }, { id: 'desc' }],
          take: consulta.limite,
        }),
      ]),
    );
    return { total, filas: filas.map(resumenDeFila) };
  }

  async curvaDePeso(clinicaId: string, mascotaId: string): Promise<PuntoDePeso[]> {
    const filas = await this.ejecutar(() =>
      this.prisma.atencion.findMany({
        where: {
          clinicaId,
          mascotaId,
          estado: 'FINALIZADA',
          examenFisico: { not: Prisma.DbNull },
        },
        select: { id: true, finalizadaEn: true, examenFisico: true },
        orderBy: [{ finalizadaEn: 'asc' }, { id: 'asc' }],
      }),
    );
    return filas.flatMap((fila) => {
      const punto = puntoDePeso(fila.id, fila.finalizadaEn, examenDeJson(fila.examenFisico));
      return punto === null ? [] : [punto];
    });
  }

  /** Un fallo de Prisma trae los datos de la consulta: se reemplaza por uno sin ellos. */
  private async ejecutar<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (error) {
      const motivo =
        error instanceof Prisma.PrismaClientKnownRequestError
          ? error.code
          : error instanceof Error
            ? error.name
            : 'desconocido';
      throw new Error(`Falló el acceso a datos de la historia clínica (${motivo})`);
    }
  }
}
