// Feature M3-001
import { Injectable } from '@nestjs/common';
import type { TarifaImpuesto as FilaTarifa } from '@prisma/client';
import {
  CATEGORIAS_CONFIGURABLES,
  PORCENTAJES_INICIALES,
  type CategoriaConfigurable,
  type TarifaImpuesto,
} from '../../../../../domain/model/configuracion/tarifa-impuesto';
import type { CambioFiscal } from '../../../../../domain/ports/out/configuracion/configuracion-fiscal.repository.port';
import type { TarifaImpuestoRepositoryPort } from '../../../../../domain/ports/out/configuracion/tarifa-impuesto.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';
import { aFechaSql, auditoriaCreacion, deFechaSql } from './valores-prisma';

function aTarifa(fila: FilaTarifa): TarifaImpuesto {
  return {
    categoria: fila.categoria as CategoriaConfigurable,
    porcentaje: fila.porcentaje.toFixed(2),
    vigenteDesde: deFechaSql(fila.vigenteDesde),
  };
}

@Injectable()
export class PrismaTarifaImpuestoRepository implements TarifaImpuestoRepositoryPort {
  async sembrar(cambio: CambioFiscal, hoy: string, tx: ContextoTransaccion): Promise<void> {
    const { clinicaId } = cambio;
    const db = clienteDe(tx);
    const categoriasExistentes = () =>
      db.tarifaImpuesto.groupBy({
        where: { clinicaId },
        by: ['categoria'],
      });
    const existentes = await categoriasExistentes();
    if (existentes.length === CATEGORIAS_CONFIGURABLES.length) return;

    // Coordina el primer uso incluso si dos peticiones observan fechas locales distintas.
    await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(300101, hashtext(${clinicaId}::uuid::text))`;
    const sembradas = new Set((await categoriasExistentes()).map(({ categoria }) => categoria));
    const faltantes = CATEGORIAS_CONFIGURABLES.filter((categoria) => !sembradas.has(categoria));
    if (faltantes.length === 0) return;

    const auditoria = await auditoriaCreacion(db, cambio);
    await db.tarifaImpuesto.createMany({
      data: faltantes.map((categoria) => ({
        clinicaId,
        categoria,
        vigenteDesde: aFechaSql(hoy),
        porcentaje: PORCENTAJES_INICIALES[categoria],
        ...auditoria,
      })),
      skipDuplicates: true,
    });
  }

  async vigentesYProgramadas(
    clinicaId: string,
    hoy: string,
    tx: ContextoTransaccion,
  ): Promise<TarifaImpuesto[]> {
    const db = clienteDe(tx);
    const vigentes = await Promise.all(
      CATEGORIAS_CONFIGURABLES.map((categoria) => this.vigente(clinicaId, categoria, hoy, tx)),
    );
    const futuras = await db.tarifaImpuesto.findMany({
      where: { clinicaId, vigenteDesde: { gt: aFechaSql(hoy) } },
      orderBy: [{ categoria: 'asc' }, { vigenteDesde: 'asc' }],
    });
    return CATEGORIAS_CONFIGURABLES.flatMap((categoria, indice) => {
      const vigente = vigentes[indice];
      return [
        ...(vigente === null ? [] : [vigente]),
        ...futuras.filter((fila) => fila.categoria === categoria).map(aTarifa),
      ];
    });
  }

  async vigente(
    clinicaId: string,
    categoria: CategoriaConfigurable,
    fecha: string,
    tx: ContextoTransaccion,
  ): Promise<TarifaImpuesto | null> {
    const fila = await clienteDe(tx).tarifaImpuesto.findFirst({
      where: { clinicaId, categoria, vigenteDesde: { lte: aFechaSql(fecha) } },
      orderBy: { vigenteDesde: 'desc' },
    });
    return fila === null ? null : aTarifa(fila);
  }

  async guardar(
    cambio: CambioFiscal,
    tarifa: TarifaImpuesto,
    tx: ContextoTransaccion,
  ): Promise<void> {
    const { clinicaId, usuarioId } = cambio;
    const { categoria, porcentaje, vigenteDesde } = tarifa;
    await clienteDe(tx).$executeRaw`
      INSERT INTO tarifa_impuesto (
        clinica_id, categoria, porcentaje, vigente_desde, creado_por, creado_en,
        actualizado_por, actualizado_en
      )
      VALUES (${clinicaId}::uuid, ${categoria}, ${porcentaje}::numeric, ${vigenteDesde}::date,
              ${usuarioId}::uuid, now(), ${usuarioId}::uuid, now())
      ON CONFLICT (clinica_id, categoria, vigente_desde) DO UPDATE
      SET porcentaje = EXCLUDED.porcentaje, actualizado_por = EXCLUDED.actualizado_por,
          actualizado_en = EXCLUDED.actualizado_en
    `;
  }
}
