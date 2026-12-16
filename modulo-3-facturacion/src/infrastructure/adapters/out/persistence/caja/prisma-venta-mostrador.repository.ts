// Feature M3-008
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { CargoVenta, VentaMostrador } from '../../../../../domain/model/caja/venta-mostrador';
import type { VentaMostradorRepositoryPort } from '../../../../../domain/ports/out/caja/venta-mostrador.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

@Injectable()
export class PrismaVentaMostradorRepository implements VentaMostradorRepositoryPort {
  async bloquearAbierta(
    clinicaId: string,
    cajeroId: string,
    sedeId: string,
    sesionCajaId: string,
    tx: ContextoTransaccion,
  ) {
    const filas = await clienteDe(tx).$queryRaw<{ id: string }[]>`
    SELECT id FROM sesion_caja WHERE clinica_id=${clinicaId}::uuid AND cajero_id=${cajeroId}::uuid
      AND sede_id=${sedeId}::uuid AND id=${sesionCajaId}::uuid AND estado='ABIERTA' FOR SHARE`;
    return filas.length === 1;
  }
  async insertarCargos(clinicaId: string, cargos: CargoVenta[], tx: ContextoTransaccion) {
    const valores = cargos.map(
      (c) => Prisma.sql`(${c.cargoId}::uuid,${clinicaId}::uuid,${c.sedeId}::uuid,
    ${c.origen},${c.origenId}::uuid,${c.origenLinea},${c.tipo},${c.codigo},${c.descripcion},
    ${c.cantidad}::numeric,${c.precioUnitario}::numeric,${c.categoriaImpuesto},now(),${c.estado})`,
    );
    await clienteDe(tx).$executeRaw`
    INSERT INTO cargo (id,clinica_id,sede_id,origen,origen_id,origen_linea,tipo,codigo,descripcion,
                       cantidad,precio_unitario,categoria_impuesto,fecha_servicio,estado)
    VALUES ${Prisma.join(valores)}`;
  }
  async insertar(v: VentaMostrador, tx: ContextoTransaccion) {
    const [fila] = await clienteDe(tx).$queryRaw<{ registradaEn: Date }[]>`
    INSERT INTO venta_mostrador (id,clinica_id,sede_id,sesion_caja_id,factura_id,registrada_por)
    VALUES (${v.ventaId}::uuid,${v.clinicaId}::uuid,${v.sedeId}::uuid,${v.sesionCajaId}::uuid,
            ${v.facturaId}::uuid,${v.registradaPor}::uuid)
    RETURNING registrada_en AS "registradaEn"`;
    return fila.registradaEn;
  }
}
