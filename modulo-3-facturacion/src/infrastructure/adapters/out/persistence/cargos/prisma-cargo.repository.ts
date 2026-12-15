// Feature M3-004
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Cargo } from '../../../../../domain/model/cargos/cargo';
import type { CargoRepositoryPort } from '../../../../../domain/ports/out/cargos/cargo.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { clienteDe } from '../transaccion-prisma.adapter';

@Injectable()
export class PrismaCargoRepository implements CargoRepositoryPort {
  async insertar(cargos: readonly Cargo[], tx: ContextoTransaccion): Promise<void> {
    const filas = cargos.map(
      (c) => Prisma.sql`(
      ${c.clinicaId}::uuid, ${c.sedeId}::uuid, ${c.origen}, ${c.origenId}::uuid, ${c.origenLinea},
      ${c.tipo}, ${c.hospitalizacionId}::uuid, ${c.tutorId}::uuid, ${c.tutorNombre},
      ${c.tutorTipoDocumento}, ${c.tutorNumeroDocumento}, ${c.mascotaId}::uuid, ${c.mascotaNombre},
      ${c.codigo}, ${c.descripcion}, ${c.cantidad}::numeric, ${c.precioUnitario}::numeric,
      ${c.categoriaServicio}, ${c.recargoTipo}, ${c.recargoPorcentaje}::numeric,
      ${c.recargoValor}::numeric, ${c.categoriaImpuesto}, ${c.fechaServicio}, ${c.estado}
    )`,
    );
    await clienteDe(tx).$executeRaw(Prisma.sql`
      INSERT INTO cargo (
        clinica_id, sede_id, origen, origen_id, origen_linea,
        tipo, hospitalizacion_id, tutor_id, tutor_nombre,
        tutor_tipo_documento, tutor_numero_documento, mascota_id, mascota_nombre,
        codigo, descripcion, cantidad, precio_unitario,
        categoria_servicio, recargo_tipo, recargo_porcentaje,
        recargo_valor, categoria_impuesto, fecha_servicio, estado
      ) VALUES ${Prisma.join(filas)}
      ON CONFLICT (clinica_id, origen, origen_id, origen_linea) DO NOTHING
    `);
  }
}
