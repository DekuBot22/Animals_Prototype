// Feature M3-011
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  AperturaCaja,
  Arqueo,
  SesionCaja,
} from '../../../../../domain/model/caja/sesion-caja';
import {
  calcularDesplazamiento,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type {
  FiltroSesiones,
  SesionCajaRepositoryPort,
} from '../../../../../domain/ports/out/caja/sesion-caja.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';

const columnas = Prisma.sql`id AS "sesionCajaId", clinica_id AS "clinicaId", sede_id AS "sedeId",
  cajero_id AS "cajeroId", cajero_nombre AS "cajeroNombre", estado, version,
  abierta_en AS "abiertaEn", cerrada_en AS "cerradaEn", base_inicial::text AS "baseInicial",
  efectivo_contado::text AS "efectivoContado", efectivo_esperado::text AS "efectivoEsperado",
  diferencia::text AS diferencia, totales_por_medio AS "totalesPorMedio", observaciones`;

@Injectable()
export class PrismaSesionCajaRepository implements SesionCajaRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}
  async abrir(d: AperturaCaja) {
    const [apertura] = await this.prisma.$queryRaw<
      Pick<SesionCaja, 'sesionCajaId' | 'abiertaEn'>[]
    >`
 INSERT INTO sesion_caja (clinica_id,sede_id,cajero_id,cajero_nombre,base_inicial)
 VALUES (${d.clinicaId}::uuid,${d.sedeId}::uuid,${d.cajeroId}::uuid,${d.cajeroNombre},${d.baseInicial}::numeric)
 ON CONFLICT (clinica_id,cajero_id) WHERE estado = 'ABIERTA' DO NOTHING
 RETURNING id AS "sesionCajaId", abierta_en AS "abiertaEn"`;
    return apertura ?? null;
  }
  async actual(clinicaId: string, cajeroId: string) {
    const [sesion] = await this.prisma.$queryRaw<SesionCaja[]>`
 SELECT ${columnas} FROM sesion_caja
 WHERE clinica_id=${clinicaId}::uuid AND cajero_id=${cajeroId}::uuid AND estado='ABIERTA'`;
    return sesion ?? null;
  }
  async bloquear(clinicaId: string, id: string, tx: ContextoTransaccion) {
    const [sesion] = await clienteDe(tx).$queryRaw<SesionCaja[]>`
 SELECT ${columnas} FROM sesion_caja
 WHERE clinica_id=${clinicaId}::uuid AND id=${id}::uuid FOR UPDATE`;
    return sesion ?? null;
  }
  async cerrar(
    clinicaId: string,
    id: string,
    a: Arqueo,
    observaciones: string | null,
    tx: ContextoTransaccion,
  ) {
    await clienteDe(tx).$executeRaw`
 UPDATE sesion_caja SET estado='CERRADA', cerrada_en=now(), version=version+1,
 efectivo_contado=${a.efectivoContado}::numeric, efectivo_esperado=${a.efectivoEsperado}::numeric,
 diferencia=${a.diferencia}::numeric, totales_por_medio=${JSON.stringify(a.totalesPorMedio)}::jsonb,
 observaciones=${observaciones}
 WHERE clinica_id=${clinicaId}::uuid AND id=${id}::uuid`;
  }
  async listar(clinicaId: string, f: FiltroSesiones, p: ParametrosPaginacion) {
    const condiciones = [Prisma.sql`clinica_id=${clinicaId}::uuid`];
    if (f.desde) condiciones.push(Prisma.sql`abierta_en >= ${f.desde}`);
    if (f.hastaExclusivo) condiciones.push(Prisma.sql`abierta_en < ${f.hastaExclusivo}`);
    if (f.sedeId) condiciones.push(Prisma.sql`sede_id=${f.sedeId}::uuid`);
    if (f.cajeroId) condiciones.push(Prisma.sql`cajero_id=${f.cajeroId}::uuid`);
    const donde = Prisma.join(condiciones, ' AND ');
    const [items, [{ total }]] = await Promise.all([
      this.prisma.$queryRaw<SesionCaja[]>`SELECT ${columnas} FROM sesion_caja WHERE ${donde}
 ORDER BY abierta_en DESC, id DESC LIMIT ${p.tamanoPagina} OFFSET ${calcularDesplazamiento(p)}`,
      this.prisma.$queryRaw<
        { total: number }[]
      >`SELECT count(*)::int AS total FROM sesion_caja WHERE ${donde}`,
    ]);
    return { items, total };
  }
}
