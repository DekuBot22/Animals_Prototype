// Feature M3-010
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { CategoriaImpuesto } from '../../../../../domain/model/configuracion/tarifa-impuesto';
import type { TipoRecargo } from '../../../../../domain/model/configuracion/regla-recargo';
import type {
  CargoDeCuenta,
  EstadoCargo,
  TutorDeCuenta,
} from '../../../../../domain/model/facturas/cuenta';
import {
  calcularDesplazamiento,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type { CargoFacturacionRepositoryPort } from '../../../../../domain/ports/out/facturas/cargo-facturacion.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';

interface FilaCargo {
  cargo_id: string;
  sede_id: string;
  origen: string;
  origen_id: string;
  tipo: string;
  hospitalizacion_id: string | null;
  tutor_id: string | null;
  tutor_nombre: string | null;
  tutor_tipo_documento: string | null;
  tutor_numero_documento: string | null;
  mascota_id: string | null;
  mascota_nombre: string | null;
  descripcion: string;
  cantidad: string;
  precio_unitario: string;
  categoria_impuesto: string;
  recargo_tipo: string | null;
  recargo_porcentaje: string | null;
  recargo_valor: string | null;
  estado: string;
  fecha_servicio: Date;
}

interface FilaTutor {
  tutor_id: string;
  tutor_nombre: string | null;
  tutor_tipo_documento: string | null;
  tutor_numero_documento: string | null;
}

// Los importes salen como texto para conservar los 2 decimales de PostgreSQL.
const COLUMNAS = Prisma.sql`
  id AS cargo_id, sede_id, origen, origen_id, tipo, hospitalizacion_id, tutor_id, tutor_nombre,
  tutor_tipo_documento, tutor_numero_documento, mascota_id, mascota_nombre, descripcion,
  cantidad::text AS cantidad, precio_unitario::text AS precio_unitario, categoria_impuesto,
  recargo_tipo, recargo_porcentaje::text AS recargo_porcentaje, recargo_valor::text AS recargo_valor,
  estado, fecha_servicio`;

function aCargo(fila: FilaCargo): CargoDeCuenta {
  return {
    cargoId: fila.cargo_id,
    sedeId: fila.sede_id,
    origen: fila.origen,
    origenId: fila.origen_id,
    tipo: fila.tipo,
    hospitalizacionId: fila.hospitalizacion_id,
    tutorId: fila.tutor_id,
    tutorNombre: fila.tutor_nombre,
    tutorTipoDocumento: fila.tutor_tipo_documento,
    tutorNumeroDocumento: fila.tutor_numero_documento,
    mascotaId: fila.mascota_id,
    mascotaNombre: fila.mascota_nombre,
    descripcion: fila.descripcion,
    cantidad: fila.cantidad,
    precioUnitario: fila.precio_unitario,
    categoriaImpuesto: fila.categoria_impuesto as CategoriaImpuesto,
    recargoTipo: fila.recargo_tipo as TipoRecargo | null,
    recargoPorcentaje: fila.recargo_porcentaje,
    recargoValor: fila.recargo_valor,
    estado: fila.estado as EstadoCargo,
    fechaServicio: fila.fecha_servicio,
  };
}

function aTutor(fila: FilaTutor): TutorDeCuenta {
  return {
    tutorId: fila.tutor_id,
    nombre: fila.tutor_nombre,
    tipoDocumento: fila.tutor_tipo_documento,
    numeroDocumento: fila.tutor_numero_documento,
  };
}

const listaDeUuid = (ids: readonly string[]) =>
  Prisma.sql`ARRAY[${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}]`;

@Injectable()
export class PrismaCargoFacturacionRepository implements CargoFacturacionRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async bloquearPorIds(
    clinicaId: string,
    cargoIds: readonly string[],
    tx: ContextoTransaccion,
  ): Promise<CargoDeCuenta[]> {
    if (cargoIds.length === 0) return [];
    // Una sola sentencia ordenada por id: PostgreSQL toma los bloqueos en ese orden.
    const filas = await clienteDe(tx).$queryRaw<FilaCargo[]>(Prisma.sql`
      SELECT ${COLUMNAS} FROM cargo
      WHERE clinica_id = ${clinicaId}::uuid AND id = ANY(${listaDeUuid(cargoIds)})
      ORDER BY id
      FOR UPDATE
    `);
    return filas.map(aCargo);
  }

  async marcarFacturados(
    clinicaId: string,
    cargoIds: readonly string[],
    facturaId: string,
    tx: ContextoTransaccion,
  ): Promise<number> {
    if (cargoIds.length === 0) return 0;
    return clienteDe(tx).$executeRaw(Prisma.sql`
      UPDATE cargo SET estado = 'FACTURADO', factura_id = ${facturaId}::uuid
      WHERE clinica_id = ${clinicaId}::uuid AND id = ANY(${listaDeUuid(cargoIds)})
        AND estado = 'PENDIENTE'
    `);
  }

  async bloquearUno(
    clinicaId: string,
    cargoId: string,
    tx: ContextoTransaccion,
  ): Promise<CargoDeCuenta | null> {
    const [fila] = await clienteDe(tx).$queryRaw<FilaCargo[]>(Prisma.sql`
      SELECT ${COLUMNAS} FROM cargo
      WHERE clinica_id = ${clinicaId}::uuid AND id = ${cargoId}::uuid
      FOR UPDATE
    `);
    return fila ? aCargo(fila) : null;
  }

  async descartar(
    clinicaId: string,
    cargoId: string,
    motivo: string,
    usuarioId: string,
    tx: ContextoTransaccion,
  ): Promise<boolean> {
    const cambiados = await clienteDe(tx).$executeRaw(Prisma.sql`
      UPDATE cargo
      SET estado = 'DESCARTADO', motivo_descarte = ${motivo}, descartado_por = ${usuarioId}::uuid
      WHERE clinica_id = ${clinicaId}::uuid AND id = ${cargoId}::uuid AND estado = 'PENDIENTE'
    `);
    return cambiados === 1;
  }

  async tutoresConPendientes(
    clinicaId: string,
    sedeId: string,
    q: string | undefined,
    paginacion: ParametrosPaginacion,
  ): Promise<{ items: TutorDeCuenta[]; total: number }> {
    // Los datos del tutor salen de la copia del cargo pendiente más reciente.
    const tutores = Prisma.sql`
      WITH recientes AS (
        SELECT DISTINCT ON (tutor_id) tutor_id, tutor_nombre, tutor_tipo_documento,
               tutor_numero_documento
        FROM cargo
        WHERE clinica_id = ${clinicaId}::uuid AND sede_id = ${sedeId}::uuid
          AND estado = 'PENDIENTE' AND tutor_id IS NOT NULL
        ORDER BY tutor_id, creado_en DESC, id DESC
      ), tutores AS (
        SELECT * FROM recientes
        WHERE (${
          q === undefined
            ? Prisma.sql`TRUE`
            : Prisma.sql`strpos(lower(coalesce(tutor_nombre, '')), lower(${q})) > 0
                OR strpos(lower(coalesce(tutor_numero_documento, '')), lower(${q})) > 0`
        })
      )`;
    const filas = await this.prisma.$queryRaw<FilaTutor[]>(Prisma.sql`
      ${tutores}
      SELECT tutor_id, tutor_nombre, tutor_tipo_documento, tutor_numero_documento FROM tutores
      ORDER BY tutor_nombre, tutor_id
      LIMIT ${paginacion.tamanoPagina} OFFSET ${calcularDesplazamiento(paginacion)}
    `);
    const [{ total }] = await this.prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
      ${tutores}
      SELECT count(*)::int AS total FROM tutores
    `);
    return { items: filas.map(aTutor), total };
  }

  async pendientesDeTutores(
    clinicaId: string,
    sedeId: string,
    tutorIds: readonly string[],
  ): Promise<CargoDeCuenta[]> {
    if (tutorIds.length === 0) return [];
    const filas = await this.prisma.$queryRaw<FilaCargo[]>(Prisma.sql`
      SELECT ${COLUMNAS} FROM cargo
      WHERE clinica_id = ${clinicaId}::uuid AND sede_id = ${sedeId}::uuid
        AND estado = 'PENDIENTE' AND tutor_id = ANY(${listaDeUuid(tutorIds)})
      ORDER BY fecha_servicio, id
    `);
    return filas.map(aCargo);
  }

  async datosDelTutor(clinicaId: string, tutorId: string): Promise<TutorDeCuenta | null> {
    const [fila] = await this.prisma.$queryRaw<FilaTutor[]>(Prisma.sql`
      SELECT tutor_id, tutor_nombre, tutor_tipo_documento, tutor_numero_documento FROM cargo
      WHERE clinica_id = ${clinicaId}::uuid AND tutor_id = ${tutorId}::uuid
      ORDER BY creado_en DESC, id DESC
      LIMIT 1
    `);
    return fila ? aTutor(fila) : null;
  }
}
