// Feature M3-001
import { Injectable } from '@nestjs/common';
import type { ResolucionNumeracion as FilaNumeracion } from '@prisma/client';
import { SinResolucionVigenteError } from '../../../../../domain/errors/sin-resolucion-vigente.error';
import type {
  AltaNumeracion,
  Numeracion,
  TipoDocumento,
} from '../../../../../domain/model/configuracion/numeracion';
import type { CambioFiscal } from '../../../../../domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import type { ResolucionNumeracionRepositoryPort } from '../../../../../domain/ports/out/configuracion/resolucion-numeracion.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';
import { aFechaSql, auditoriaActualizacion, auditoriaCreacion, deFechaSql } from './valores-prisma';

function aNumeracion(fila: FilaNumeracion): Numeracion {
  return {
    resolucionId: fila.id,
    tipoDocumento: fila.tipoDocumento as TipoDocumento,
    prefijo: fila.prefijo,
    numeroResolucion: fila.numeroResolucion,
    fechaResolucion: fila.fechaResolucion && deFechaSql(fila.fechaResolucion),
    rangoDesde: Number(fila.rangoDesde),
    rangoHasta: Number(fila.rangoHasta),
    vigenteDesde: fila.vigenteDesde && deFechaSql(fila.vigenteDesde),
    vigenteHasta: fila.vigenteHasta && deFechaSql(fila.vigenteHasta),
    activa: fila.activa,
    ultimoNumero: Number(fila.ultimoNumero),
    tieneClaveTecnica: Boolean(fila.claveTecnica?.trim()),
  };
}

@Injectable()
export class PrismaResolucionNumeracionRepository implements ResolucionNumeracionRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async listar(clinicaId: string): Promise<Numeracion[]> {
    const filas = await this.prisma.resolucionNumeracion.findMany({
      where: { clinicaId },
      orderBy: [{ tipoDocumento: 'asc' }, { creadoEn: 'desc' }, { id: 'asc' }],
    });
    return filas.map(aNumeracion);
  }

  async activa(
    clinicaId: string,
    tipoDocumento: TipoDocumento,
    tx: ContextoTransaccion,
  ): Promise<Numeracion | null> {
    const fila = await clienteDe(tx).resolucionNumeracion.findFirst({
      where: { clinicaId, tipoDocumento, activa: true },
    });
    return fila === null ? null : aNumeracion(fila);
  }

  async bloquearAltas(clinicaId: string, tx: ContextoTransaccion): Promise<void> {
    await clienteDe(tx).$queryRaw`
      SELECT 1 FROM pg_advisory_xact_lock(300102, hashtext(${clinicaId}::uuid::text))
    `;
  }

  async existeRangoSolapado(
    clinicaId: string,
    {
      prefijo,
      rangoDesde,
      rangoHasta,
    }: Pick<AltaNumeracion, 'prefijo' | 'rangoDesde' | 'rangoHasta'>,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const solapada = await clienteDe(tx).resolucionNumeracion.findFirst({
      where: {
        clinicaId,
        prefijo,
        rangoDesde: { lte: BigInt(rangoHasta) },
        rangoHasta: { gte: BigInt(rangoDesde) },
      },
      select: { id: true },
    });
    return solapada !== null;
  }

  async desactivar(
    cambio: CambioFiscal,
    tipoDocumento: TipoDocumento,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const db = clienteDe(tx);
    await db.resolucionNumeracion.updateMany({
      where: { clinicaId: cambio.clinicaId, tipoDocumento, activa: true },
      data: { activa: false, ...(await auditoriaActualizacion(db, cambio)) },
    });
  }

  async crear(
    cambio: CambioFiscal,
    datos: AltaNumeracion,
    tx: ContextoTransaccion,
  ): Promise<string> {
    const db = clienteDe(tx);
    const { id } = await db.resolucionNumeracion.create({
      data: {
        clinicaId: cambio.clinicaId,
        tipoDocumento: datos.tipoDocumento,
        prefijo: datos.prefijo,
        numeroResolucion: datos.numeroResolucion,
        fechaResolucion: datos.fechaResolucion && aFechaSql(datos.fechaResolucion),
        rangoDesde: BigInt(datos.rangoDesde),
        rangoHasta: BigInt(datos.rangoHasta),
        vigenteDesde: datos.vigenteDesde && aFechaSql(datos.vigenteDesde),
        vigenteHasta: datos.vigenteHasta && aFechaSql(datos.vigenteHasta),
        claveTecnica: datos.claveTecnica ?? null,
        ultimoNumero: BigInt(datos.rangoDesde) - 1n,
        ...(await auditoriaCreacion(db, cambio)),
      },
      select: { id: true },
    });
    return id;
  }

  async bloquearActiva(
    clinicaId: string,
    tipoDocumento: TipoDocumento,
    tx: ContextoTransaccion,
  ): Promise<Numeracion | null> {
    const db = clienteDe(tx);
    // Si un alta reemplaza la fila mientras se espera el bloqueo, vuelve a buscar la activa.
    for (let intento = 0; intento < 3; intento += 1) {
      const [bloqueada] = await db.$queryRaw<Array<{ id: string; activa: boolean }>>`
        SELECT id, activa FROM resolucion_numeracion
        WHERE clinica_id = ${clinicaId}::uuid AND tipo_documento = ${tipoDocumento}
          AND id = (
            SELECT id FROM resolucion_numeracion
            WHERE clinica_id = ${clinicaId}::uuid AND tipo_documento = ${tipoDocumento} AND activa
          )
        FOR UPDATE
      `;
      if (!bloqueada) return null;
      if (!bloqueada.activa) continue;
      const fila = await db.resolucionNumeracion.findUnique({
        where: { id: bloqueada.id, clinicaId },
      });
      return fila === null ? null : aNumeracion(fila);
    }
    throw new SinResolucionVigenteError();
  }

  async guardarUltimoNumero(
    cambio: CambioFiscal,
    resolucionId: string,
    numero: number,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const db = clienteDe(tx);
    await db.resolucionNumeracion.update({
      where: { id: resolucionId, clinicaId: cambio.clinicaId },
      data: { ultimoNumero: BigInt(numero), ...(await auditoriaActualizacion(db, cambio)) },
    });
  }
}
