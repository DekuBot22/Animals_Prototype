// Feature M3-003
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { DatosFestivo, Festivo } from '../../../../../domain/model/configuracion/festivo';
import type { CalendarioFestivosPort } from '../../../../../domain/ports/out/configuracion/calendario-festivos.port';
import type { CambioFiscal } from '../../../../../domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import type { FestivoRepositoryPort } from '../../../../../domain/ports/out/configuracion/festivo.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';
import { aFechaSql, deFechaSql, auditoriaCreacion } from './valores-prisma';

@Injectable()
export class PrismaFestivoRepository implements FestivoRepositoryPort, CalendarioFestivosPort {
  constructor(private readonly prisma: PrismaService) {}
  async listar(clinicaId: string, anio: number): Promise<Festivo[]> {
    const filas = await this.prisma.festivo.findMany({
      where: {
        clinicaId,
        fecha: { gte: aFechaSql(anio + '-01-01'), lt: aFechaSql(anio + 1 + '-01-01') },
      },
      orderBy: { fecha: 'asc' },
      select: { id: true, fecha: true, nombre: true, origen: true },
    });
    return filas.map(({ id, fecha, nombre, origen }) => ({
      id,
      fecha: deFechaSql(fecha),
      nombre,
      origen: origen as Festivo['origen'],
    }));
  }
  async cargar(cambio: CambioFiscal, fechas: DatosFestivo[], tx: ContextoTransaccion) {
    const db = clienteDe(tx);
    const { creadoPor, creadoEn } = await auditoriaCreacion(db, cambio);
    const filas = fechas.map(
      ({ fecha, nombre }) =>
        Prisma.sql`(${cambio.clinicaId}::uuid, ${fecha}::date, ${nombre}, 'CALCULADO', ${creadoPor}::uuid, ${creadoEn})`,
    );
    return db.$executeRaw(Prisma.sql`
      INSERT INTO festivo (clinica_id, fecha, nombre, origen, creado_por, creado_en)
      VALUES ${Prisma.join(filas)}
      ON CONFLICT (clinica_id, fecha) DO NOTHING
    `);
  }
  async agregar(
    cambio: CambioFiscal,
    datos: DatosFestivo,
    tx: ContextoTransaccion,
  ): Promise<Festivo | null> {
    const db = clienteDe(tx);
    const { creadoPor, creadoEn } = await auditoriaCreacion(db, cambio);
    const [fila] = await db.$queryRaw<Array<{ id: string }>>`
      INSERT INTO festivo (clinica_id, fecha, nombre, origen, creado_por, creado_en)
      VALUES (${cambio.clinicaId}::uuid, ${datos.fecha}::date, ${datos.nombre}, 'MANUAL', ${creadoPor}::uuid, ${creadoEn})
      ON CONFLICT (clinica_id, fecha) DO NOTHING
      RETURNING id`;
    return fila ? { ...datos, id: fila.id, origen: 'MANUAL' } : null;
  }
  async quitar(clinicaId: string, id: string) {
    const { count } = await this.prisma.festivo.deleteMany({ where: { clinicaId, id } });
    return count === 1;
  }
  async esFestivo(clinicaId: string, fechaLocal: string, tx?: ContextoTransaccion) {
    const db = tx ? clienteDe(tx) : this.prisma;
    const fila = await db.festivo.findFirst({
      where: { clinicaId, fecha: aFechaSql(fechaLocal) },
      select: { id: true },
    });
    return fila !== null;
  }
}
