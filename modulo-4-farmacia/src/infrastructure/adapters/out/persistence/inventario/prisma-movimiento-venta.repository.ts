// Feature M4-010
// Acceso a datos de `mover` solo para el servicio de M4-010 (el de M4-003 queda como estaba): misma lógica
// (`UPDATE ... increment` + movimiento del kárdex con el saldo devuelto) pero una violación permanente de la
// base (valor fuera de rango, clave foránea, CHECK) se lanza como `MovimientoNoRegistrableError` para que el
// consumidor mande el aviso a REVISION_MANUAL. Decisión de diseño (por confirmar con el equipo): la
// traducción general para todo el módulo queda pendiente. Hace
// `UPDATE lote SET cantidad_disponible = cantidad_disponible + n WHERE id, clinica_id, sede_id,
// producto_id` (el incremento lo calcula la base, sin leer antes, así no se pierden cantidades) y
// graba el movimiento con el saldo que devolvió esa misma sentencia. Debe correr dentro de una
// transacción. El kardex solo recibe inserciones. Siempre con `clinicaId`; cantidades como texto.
import { Prisma, type PrismaClient } from '@prisma/client';
import { LoteNoValidoError } from '../../../../../domain/errors/lote-no-valido.error';
import {
  validarMovimiento,
  type OrigenMovimiento,
} from '../../../../../domain/model/inventario/movimiento-inventario';
import type {
  MovimientoInventarioRepositoryPort,
  ResultadoDeMovimiento,
} from '../../../../../domain/ports/out/inventario/movimiento-inventario.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { traducirErrorDeMovimiento } from './traduccion-errores-movimiento';
import { clienteDe } from '../transaccion-prisma.adapter';
import { randomUUID } from 'node:crypto';

export class PrismaMovimientoVentaRepository implements MovimientoInventarioRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private db(tx?: ContextoTransaccion): Prisma.TransactionClient {
    return tx ? clienteDe(tx) : (this.prisma as unknown as Prisma.TransactionClient);
  }

  async mover(
    clinicaId: string,
    sedeId: string,
    productoId: string,
    loteId: string,
    cantidadConSigno: string,
    origen: OrigenMovimiento,
    tx?: ContextoTransaccion,
  ): Promise<ResultadoDeMovimiento> {
    validarMovimiento(origen.tipo, cantidadConSigno, origen.costoUnitario);
    let saldo: Prisma.Decimal;
    try {
      const lote = await this.db(tx).lote.update({
        where: { id: loteId, clinicaId, sedeId, productoId },
        data: { cantidadDisponible: { increment: cantidadConSigno } },
        select: { cantidadDisponible: true },
      });
      saldo = lote.cantidadDisponible;
    } catch (error) {
      // P2025: no hay lote con ese id en esa clínica, sede y producto.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new LoteNoValidoError();
      }
      throw traducirErrorDeMovimiento(error, 'existencia de lotes');
    }
    try {
      const movimientoId = randomUUID();
      await this.db(tx).movimientoInventario.create({
        data: {
          id: movimientoId,
          clinicaId,
          sedeId,
          productoId,
          loteId,
          tipo: origen.tipo,
          cantidad: cantidadConSigno,
          saldoLote: saldo,
          origenTipo: origen.origenTipo,
          origenId: origen.origenId,
          origenLineaId: origen.origenLineaId,
          referencia: origen.referencia,
          costoUnitario: origen.costoUnitario,
          ocurridoEn: origen.ocurridoEn,
          registradoPor: origen.registradoPor,
        },
      });
      return { movimientoId, saldoLote: saldo.toFixed(2) };
    } catch (error) {
      throw traducirErrorDeMovimiento(error, 'movimientos de inventario');
    }
  }
}
