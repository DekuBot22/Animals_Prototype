// Feature M3-010
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { TipoRecargo } from '../../../../../domain/model/configuracion/regla-recargo';
import type { CategoriaImpuesto } from '../../../../../domain/model/configuracion/tarifa-impuesto';
import type { LineaFactura } from '../../../../../domain/model/facturas/factura';
import type { FacturaLineaRepositoryPort } from '../../../../../domain/ports/out/facturas/factura-linea.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';

interface FilaLinea {
  cargo_id: string;
  descripcion: string;
  cantidad: string;
  precio_unitario: string;
  recargo_tipo: string | null;
  recargo_porcentaje: string | null;
  recargo_valor: string | null;
  base_gravable: string;
  categoria_impuesto: string;
  porcentaje_impuesto: string;
  valor_impuesto: string;
  total_linea: string;
}

@Injectable()
export class PrismaFacturaLineaRepository implements FacturaLineaRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async insertar(
    clinicaId: string,
    facturaId: string,
    lineas: readonly LineaFactura[],
    tx: ContextoTransaccion,
  ): Promise<void> {
    if (lineas.length === 0) return;
    const filas = lineas.map(
      (l) => Prisma.sql`(
        ${clinicaId}::uuid, ${facturaId}::uuid, ${l.cargoId}::uuid, ${l.descripcion},
        ${l.cantidad}::numeric, ${l.precioUnitario}::numeric, ${l.recargoTipo},
        ${l.recargoPorcentaje}::numeric, ${l.recargoValor}::numeric, ${l.baseGravable}::numeric,
        ${l.categoriaImpuesto}, ${l.porcentajeImpuesto}::numeric, ${l.valorImpuesto}::numeric,
        ${l.totalLinea}::numeric
      )`,
    );
    await clienteDe(tx).$executeRaw(Prisma.sql`
      INSERT INTO factura_linea (
        clinica_id, factura_id, cargo_id, descripcion, cantidad, precio_unitario, recargo_tipo,
        recargo_porcentaje, recargo_valor, base_gravable, categoria_impuesto, porcentaje_impuesto,
        valor_impuesto, total_linea
      ) VALUES ${Prisma.join(filas)}
    `);
  }

  async listar(clinicaId: string, facturaId: string): Promise<LineaFactura[]> {
    const filas = await this.prisma.$queryRaw<FilaLinea[]>(Prisma.sql`
      SELECT l.cargo_id, l.descripcion, l.cantidad::text AS cantidad,
        l.precio_unitario::text AS precio_unitario, l.recargo_tipo,
        l.recargo_porcentaje::text AS recargo_porcentaje, l.recargo_valor::text AS recargo_valor,
        l.base_gravable::text AS base_gravable, l.categoria_impuesto,
        l.porcentaje_impuesto::text AS porcentaje_impuesto, l.valor_impuesto::text AS valor_impuesto,
        l.total_linea::text AS total_linea
      FROM factura_linea l
      JOIN cargo c ON c.clinica_id = l.clinica_id AND c.id = l.cargo_id
      WHERE l.clinica_id = ${clinicaId}::uuid AND l.factura_id = ${facturaId}::uuid
      ORDER BY c.fecha_servicio, l.cargo_id
    `);
    return filas.map((fila) => ({
      cargoId: fila.cargo_id,
      descripcion: fila.descripcion,
      cantidad: fila.cantidad,
      precioUnitario: fila.precio_unitario,
      recargoTipo: fila.recargo_tipo as TipoRecargo | null,
      recargoPorcentaje: fila.recargo_porcentaje,
      recargoValor: fila.recargo_valor,
      baseGravable: fila.base_gravable,
      categoriaImpuesto: fila.categoria_impuesto as CategoriaImpuesto,
      porcentajeImpuesto: fila.porcentaje_impuesto,
      valorImpuesto: fila.valor_impuesto,
      totalLinea: fila.total_linea,
    }));
  }
}
