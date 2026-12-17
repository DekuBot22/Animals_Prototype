// Feature M3-014
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { EstadoFactura } from '../../../../../domain/model/facturas/factura';
import type {
  CargoDeFactura,
  FacturaParaAnular,
  FacturaReemplazada,
  NotaCreditoDeFactura,
  NuevaNotaCredito,
} from '../../../../../domain/model/facturas/nota-credito';
import type { NotaCreditoRepositoryPort } from '../../../../../domain/ports/out/facturas/nota-credito.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';

const listaDeUuid = (ids: readonly string[]) =>
  Prisma.sql`ARRAY[${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}]`;

@Injectable()
export class PrismaNotaCreditoRepository implements NotaCreditoRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async tutorDeFactura(clinicaId: string, facturaId: string): Promise<string | null> {
    const [fila] = await this.prisma.$queryRaw<Array<{ tutor_id: string }>>(Prisma.sql`
      SELECT c.tutor_id FROM factura_linea l
      JOIN cargo c ON c.id = l.cargo_id AND c.clinica_id = l.clinica_id
      WHERE l.clinica_id = ${clinicaId}::uuid AND l.factura_id = ${facturaId}::uuid
        AND NOT l.anulada AND c.tutor_id IS NOT NULL
      ORDER BY c.id
      LIMIT 1
    `);
    return fila?.tutor_id ?? null;
  }

  async bloquearFactura(
    clinicaId: string,
    facturaId: string,
    tx: ContextoTransaccion,
  ): Promise<FacturaParaAnular | null> {
    const [fila] = await clienteDe(tx).$queryRaw<
      Array<{
        id: string;
        numero: string;
        sede_id: string;
        estado: string;
        version: number;
        origen: string;
        total: string;
      }>
    >(Prisma.sql`
      SELECT id, numero, sede_id, estado, version, origen, total::text AS total
      FROM factura
      WHERE clinica_id = ${clinicaId}::uuid AND id = ${facturaId}::uuid
      FOR UPDATE
    `);
    if (!fila) return null;
    return {
      facturaId: fila.id,
      numero: fila.numero,
      sedeId: fila.sede_id,
      estado: fila.estado as EstadoFactura,
      version: fila.version,
      origen: fila.origen as FacturaParaAnular['origen'],
      total: fila.total,
    };
  }

  async tienePagosVigentes(
    clinicaId: string,
    facturaId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const [fila] = await clienteDe(tx).$queryRaw<Array<{ existe: boolean }>>(Prisma.sql`
      SELECT EXISTS (
        SELECT 1 FROM pago p
        WHERE p.clinica_id = ${clinicaId}::uuid AND p.factura_id = ${facturaId}::uuid
          AND p.tipo = 'PAGO'
          AND NOT EXISTS (
            SELECT 1 FROM pago d WHERE d.clinica_id = p.clinica_id AND d.pago_original_id = p.id
          )
      ) AS existe
    `);
    return fila.existe;
  }

  async bloquearCargos(
    clinicaId: string,
    facturaId: string,
    tx: ContextoTransaccion,
  ): Promise<CargoDeFactura[]> {
    // Una sola sentencia ordenada por id: PostgreSQL toma los bloqueos en el mismo orden que la
    // emisión de M3-010.
    const filas = await clienteDe(tx).$queryRaw<Array<{ id: string; tutor_id: string | null }>>(
      Prisma.sql`
        SELECT c.id, c.tutor_id FROM cargo c
        WHERE c.clinica_id = ${clinicaId}::uuid
          AND c.id IN (
            SELECT l.cargo_id FROM factura_linea l
            WHERE l.clinica_id = ${clinicaId}::uuid AND l.factura_id = ${facturaId}::uuid
              AND NOT l.anulada
          )
        ORDER BY c.id
        FOR UPDATE OF c
      `,
    );
    return filas.map((fila) => ({ cargoId: fila.id, tutorId: fila.tutor_id }));
  }

  async insertar(nota: NuevaNotaCredito, tx: ContextoTransaccion): Promise<string> {
    // `emitida_en` la pone PostgreSQL (now() de la transacción).
    const [fila] = await clienteDe(tx).$queryRaw<Array<{ id: string }>>(Prisma.sql`
      INSERT INTO nota_credito (
        clinica_id, sede_id, numero, resolucion_id, consecutivo, factura_id, motivo, observacion,
        total, cargos_liberados, emitida_por
      ) VALUES (
        ${nota.clinicaId}::uuid, ${nota.sedeId}::uuid, ${nota.numero}, ${nota.resolucionId}::uuid,
        ${String(nota.consecutivo)}::bigint, ${nota.facturaId}::uuid, ${nota.motivo},
        ${nota.observacion}, ${nota.total}::numeric, ${nota.cargosLiberados},
        ${nota.emitidaPor}::uuid
      )
      RETURNING id
    `);
    return fila.id;
  }

  async marcarAnulada(
    clinicaId: string,
    facturaId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const cambiadas = await clienteDe(tx).$executeRaw(Prisma.sql`
      UPDATE factura SET estado = 'ANULADA', saldo = 0, version = version + 1
      WHERE clinica_id = ${clinicaId}::uuid AND id = ${facturaId}::uuid AND estado = 'EMITIDA'
    `);
    return cambiadas === 1;
  }

  async anularLineas(clinicaId: string, facturaId: string, tx: ContextoTransaccion) {
    await clienteDe(tx).$executeRaw(Prisma.sql`
      UPDATE factura_linea SET anulada = true
      WHERE clinica_id = ${clinicaId}::uuid AND factura_id = ${facturaId}::uuid
    `);
  }

  async liberarCargos(
    clinicaId: string,
    cargoIds: readonly string[],
    tx: ContextoTransaccion,
  ): Promise<number> {
    if (cargoIds.length === 0) return 0;
    return clienteDe(tx).$executeRaw(Prisma.sql`
      UPDATE cargo SET estado = 'PENDIENTE', factura_id = NULL
      WHERE clinica_id = ${clinicaId}::uuid AND id = ANY(${listaDeUuid(cargoIds)})
        AND estado = 'FACTURADO'
    `);
  }

  async descartarCargos(
    clinicaId: string,
    cargoIds: readonly string[],
    motivo: string,
    usuarioId: string,
    tx: ContextoTransaccion,
  ): Promise<number> {
    if (cargoIds.length === 0) return 0;
    return clienteDe(tx).$executeRaw(Prisma.sql`
      UPDATE cargo
      SET estado = 'DESCARTADO', factura_id = NULL, motivo_descarte = ${motivo},
          descartado_por = ${usuarioId}::uuid
      WHERE clinica_id = ${clinicaId}::uuid AND id = ANY(${listaDeUuid(cargoIds)})
        AND estado = 'FACTURADO'
    `);
  }

  async enlazarReemplazo(
    clinicaId: string,
    notaCreditoId: string,
    facturaReemplazoId: string,
    tx: ContextoTransaccion,
  ) {
    await clienteDe(tx).$executeRaw(Prisma.sql`
      UPDATE nota_credito SET factura_reemplazo_id = ${facturaReemplazoId}::uuid
      WHERE clinica_id = ${clinicaId}::uuid AND id = ${notaCreditoId}::uuid
    `);
  }

  async deFactura(clinicaId: string, facturaId: string): Promise<NotaCreditoDeFactura | null> {
    const [fila] = await this.prisma.$queryRaw<
      Array<{ id: string; numero: string; factura_reemplazo_id: string | null }>
    >(Prisma.sql`
      SELECT id, numero, factura_reemplazo_id FROM nota_credito
      WHERE clinica_id = ${clinicaId}::uuid AND factura_id = ${facturaId}::uuid
    `);
    return fila
      ? {
          notaCreditoId: fila.id,
          numero: fila.numero,
          facturaReemplazoId: fila.factura_reemplazo_id,
        }
      : null;
  }

  async reemplazaA(clinicaId: string, facturaId: string): Promise<FacturaReemplazada | null> {
    const [fila] = await this.prisma.$queryRaw<Array<{ id: string; numero: string }>>(Prisma.sql`
      SELECT f.id, f.numero FROM nota_credito n
      JOIN factura f ON f.id = n.factura_id AND f.clinica_id = n.clinica_id
      WHERE n.clinica_id = ${clinicaId}::uuid AND n.factura_reemplazo_id = ${facturaId}::uuid
    `);
    return fila ? { facturaId: fila.id, numero: fila.numero } : null;
  }
}
