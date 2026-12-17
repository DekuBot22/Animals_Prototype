// Feature M3-010
// Feature M3-013
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  EstadoDian,
  EstadoFactura,
  EstadoPago,
  FacturaGuardada,
  FiltroFacturas,
  NuevaFactura,
  ResumenFactura,
  TipoAdquiriente,
} from '../../../../../domain/model/facturas/factura';
import {
  calcularDesplazamiento,
  type ParametrosPaginacion,
} from '../../../../../domain/model/shared/paginacion';
import type { FacturaRepositoryPort } from '../../../../../domain/ports/out/facturas/factura.repository.port';
import type { ContextoTransaccion } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';

interface FilaFactura {
  id: string;
  sede_id: string;
  numero: string;
  origen: 'CUENTA' | 'VENTA_MOSTRADOR';
  tipo_adquiriente: string;
  tutor_id: string | null;
  adquiriente_nombre: string;
  adquiriente_tipo_documento: string;
  adquiriente_numero_documento: string;
  adquiriente_email: string | null;
  adquiriente_direccion: string | null;
  adquiriente_ciudad: string | null;
  emisor_razon_social: string;
  emisor_nit: string;
  emisor_digito_verificacion: string;
  emisor_direccion: string;
  emisor_ciudad: string;
  emisor_telefono: string;
  emisor_email: string;
  emitida_en: Date;
  emitida_por: string;
  subtotal: string;
  total_recargos: string;
  total_impuestos: string;
  total: string;
  estado: string;
  estado_pago: string;
  saldo: string;
  cufe: string | null;
  estado_dian: string | null;
  version: number;
}

interface FilaResumen {
  id: string;
  numero: string;
  emitida_en: Date;
  adquiriente_nombre: string;
  adquiriente_numero_documento: string;
  total: string;
  saldo: string;
  estado: string;
  estado_pago: string;
  estado_dian: string | null;
}

@Injectable()
export class PrismaFacturaRepository implements FacturaRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async insertar(
    f: NuevaFactura,
    tx: ContextoTransaccion,
  ): Promise<{ facturaId: string; emitidaEn: Date }> {
    const a = f.adquiriente;
    const e = f.emisor;
    // `emitida_en` la pone PostgreSQL (now() de la transacción).
    const [fila] = await clienteDe(tx).$queryRaw<
      Array<{ id: string; emitida_en: Date }>
    >(Prisma.sql`
      INSERT INTO factura (
        clinica_id, sede_id, numero, resolucion_id, consecutivo, origen, tipo_adquiriente, tutor_id,
        adquiriente_nombre, adquiriente_tipo_documento, adquiriente_numero_documento,
        adquiriente_email, adquiriente_direccion, adquiriente_ciudad,
        emisor_razon_social, emisor_nit, emisor_digito_verificacion, emisor_direccion,
        emisor_ciudad, emisor_telefono, emisor_email, emitida_por,
        subtotal, total_recargos, total_impuestos, total, estado, estado_pago, saldo
      ) VALUES (
        ${f.clinicaId}::uuid, ${f.sedeId}::uuid, ${f.numero}, ${f.resolucionId}::uuid,
        ${String(f.consecutivo)}::bigint, ${f.origen}, ${a.tipo}, ${a.tutorId}::uuid,
        ${a.nombre}, ${a.tipoDocumento}, ${a.numeroDocumento},
        ${a.email}, ${a.direccion}, ${a.ciudad},
        ${e.razonSocial}, ${e.nit}, ${e.digitoVerificacion}, ${e.direccion},
        ${e.ciudad}, ${e.telefono}, ${e.email}, ${f.emitidaPor}::uuid,
        ${f.subtotal}::numeric, ${f.totalRecargos}::numeric, ${f.totalImpuestos}::numeric,
        ${f.total}::numeric, 'EMITIDA', 'PENDIENTE', ${f.total}::numeric
      )
      RETURNING id, emitida_en
    `);
    return { facturaId: fila.id, emitidaEn: fila.emitida_en };
  }

  async estadoDian(
    clinicaId: string,
    facturaId: string,
    tx: ContextoTransaccion,
  ): Promise<EstadoDian | null> {
    const [fila] = await clienteDe(tx).$queryRaw<Array<{ estado_dian: string | null }>>(Prisma.sql`
      SELECT estado_dian FROM factura
      WHERE clinica_id = ${clinicaId}::uuid AND id = ${facturaId}::uuid
    `);
    return (fila?.estado_dian ?? null) as EstadoDian | null;
  }

  async buscarPorId(clinicaId: string, facturaId: string): Promise<FacturaGuardada | null> {
    const [fila] = await this.prisma.$queryRaw<FilaFactura[]>(Prisma.sql`
      SELECT id, sede_id, numero, origen, tipo_adquiriente, tutor_id, adquiriente_nombre,
        adquiriente_tipo_documento, adquiriente_numero_documento, adquiriente_email,
        adquiriente_direccion, adquiriente_ciudad, emisor_razon_social, emisor_nit,
        emisor_digito_verificacion, emisor_direccion, emisor_ciudad, emisor_telefono, emisor_email,
        emitida_en, emitida_por, subtotal::text AS subtotal, total_recargos::text AS total_recargos,
        total_impuestos::text AS total_impuestos, total::text AS total, estado, estado_pago,
        saldo::text AS saldo, cufe, estado_dian, version
      FROM factura
      WHERE clinica_id = ${clinicaId}::uuid AND id = ${facturaId}::uuid
    `);
    if (!fila) return null;
    return {
      facturaId: fila.id,
      sedeId: fila.sede_id,
      numero: fila.numero,
      origen: fila.origen,
      emisor: {
        razonSocial: fila.emisor_razon_social,
        nit: fila.emisor_nit,
        digitoVerificacion: fila.emisor_digito_verificacion,
        direccion: fila.emisor_direccion,
        ciudad: fila.emisor_ciudad,
        telefono: fila.emisor_telefono,
        email: fila.emisor_email,
      },
      adquiriente: {
        tipo: fila.tipo_adquiriente as TipoAdquiriente,
        tutorId: fila.tutor_id,
        nombre: fila.adquiriente_nombre,
        tipoDocumento: fila.adquiriente_tipo_documento,
        numeroDocumento: fila.adquiriente_numero_documento,
        email: fila.adquiriente_email,
        direccion: fila.adquiriente_direccion,
        ciudad: fila.adquiriente_ciudad,
      },
      emitidaEn: fila.emitida_en,
      emitidaPor: fila.emitida_por,
      subtotal: fila.subtotal,
      totalRecargos: fila.total_recargos,
      totalImpuestos: fila.total_impuestos,
      total: fila.total,
      estado: fila.estado as EstadoFactura,
      estadoPago: fila.estado_pago as EstadoPago,
      saldo: fila.saldo,
      cufe: fila.cufe,
      estadoDian: fila.estado_dian as EstadoDian | null,
      version: fila.version,
    };
  }

  async buscar(
    clinicaId: string,
    filtro: FiltroFacturas,
    paginacion: ParametrosPaginacion,
  ): Promise<{ items: ResumenFactura[]; total: number }> {
    const condiciones = [Prisma.sql`clinica_id = ${clinicaId}::uuid`];
    if (filtro.q !== undefined) {
      condiciones.push(Prisma.sql`(
        lower(numero) = lower(${filtro.q})
        OR strpos(lower(adquiriente_nombre), lower(${filtro.q})) > 0
        OR strpos(lower(adquiriente_numero_documento), lower(${filtro.q})) > 0
      )`);
    }
    if (filtro.desde) condiciones.push(Prisma.sql`emitida_en >= ${filtro.desde}::timestamptz`);
    if (filtro.hastaExclusivo)
      condiciones.push(Prisma.sql`emitida_en < ${filtro.hastaExclusivo}::timestamptz`);
    if (filtro.estado) condiciones.push(Prisma.sql`estado = ${filtro.estado}`);
    if (filtro.estadoPago) condiciones.push(Prisma.sql`estado_pago = ${filtro.estadoPago}`);
    const donde = Prisma.join(condiciones, ' AND ');

    const filas = await this.prisma.$queryRaw<FilaResumen[]>(Prisma.sql`
      SELECT id, numero, emitida_en, adquiriente_nombre, adquiriente_numero_documento,
        total::text AS total, saldo::text AS saldo, estado, estado_pago, estado_dian
      FROM factura
      WHERE ${donde}
      ORDER BY emitida_en DESC, consecutivo DESC, id DESC
      LIMIT ${paginacion.tamanoPagina} OFFSET ${calcularDesplazamiento(paginacion)}
    `);
    const [{ total }] = await this.prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
      SELECT count(*)::int AS total FROM factura WHERE ${donde}
    `);
    return {
      items: filas.map((fila) => ({
        facturaId: fila.id,
        numero: fila.numero,
        emitidaEn: fila.emitida_en,
        adquirienteNombre: fila.adquiriente_nombre,
        adquirienteNumeroDocumento: fila.adquiriente_numero_documento,
        total: fila.total,
        saldo: fila.saldo,
        estado: fila.estado as EstadoFactura,
        estadoPago: fila.estado_pago as EstadoPago,
        estadoDian: fila.estado_dian as EstadoDian | null,
      })),
      total,
    };
  }
}
