// Feature M3-012
import { Injectable } from '@nestjs/common';
import { PagoYaDevueltoError } from '../../../../../domain/errors/pago-ya-devuelto.error';
import type { PagoOriginal } from '../../../../../domain/model/caja/devolucion';
import type {
  Movimiento,
  MovimientoGuardado,
  FacturaParaPago,
  SaldoFactura,
} from '../../../../../domain/model/caja/pago';
import type { PagoRepositoryPort } from '../../../../../domain/ports/out/caja/pago.repository.port';
import type { ContextoTransaccion as Tx } from '../../../../../domain/ports/out/transaccion.port';
import { PrismaService } from '../prisma.service';
import { clienteDe } from '../transaccion-prisma.adapter';

@Injectable()
export class PrismaPagoRepository implements PagoRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}
  async bloquearCaja(clinicaId: string, cajeroId: string, sedeId: string, tx: Tx) {
    const [caja] = await clienteDe(tx).$queryRaw<{ id: string }[]>`
 SELECT id FROM sesion_caja WHERE clinica_id=${clinicaId}::uuid AND cajero_id=${cajeroId}::uuid
 AND sede_id=${sedeId}::uuid AND estado='ABIERTA' FOR SHARE`;
    return caja?.id ?? null;
  }
  async bloquearFactura(clinicaId: string, facturaId: string, tx: Tx) {
    const [factura] = await clienteDe(tx).$queryRaw<FacturaParaPago[]>`
 SELECT estado, saldo::text AS saldo, total::text AS total FROM factura
 WHERE clinica_id=${clinicaId}::uuid AND id=${facturaId}::uuid FOR UPDATE`;
    return factura ?? null;
  }
  async original(clinicaId: string, pagoId: string, tx: Tx) {
    const [original] = await clienteDe(tx).$queryRaw<PagoOriginal[]>`
 SELECT id AS "pagoId", factura_id AS "facturaId", sesion_caja_id AS "sesionCajaId", medio, valor::text AS valor
 FROM pago WHERE clinica_id=${clinicaId}::uuid AND id=${pagoId}::uuid AND tipo='PAGO'`;
    return original ?? null;
  }
  async yaDevuelto(clinicaId: string, pagoId: string, tx: Tx) {
    const filas = await clienteDe(tx).$queryRaw<{ id: string }[]>`
 SELECT id FROM pago WHERE clinica_id=${clinicaId}::uuid AND pago_original_id=${pagoId}::uuid`;
    return filas.length > 0;
  }
  async insertar(clinicaId: string, facturaId: string, m: Movimiento, tx: Tx) {
    // Resolver el conflicto único (23505) solo para la devolución del original.
    const [fila] = await clienteDe(tx).$queryRaw<{ id: string }[]>`
 INSERT INTO pago (clinica_id,sede_id,factura_id,sesion_caja_id,tipo,medio,valor,referencia,
 recibido,cambio,pago_original_id,motivo,registrado_por)
 VALUES (${clinicaId}::uuid,${m.sedeId}::uuid,${facturaId}::uuid,${m.sesionCajaId}::uuid,
 ${m.tipo},${m.medio},${m.valor}::numeric,${m.referencia},${m.recibido}::numeric,${m.cambio}::numeric,
 ${m.pagoOriginalId}::uuid,${m.motivo},${m.registradoPor}::uuid)
 ON CONFLICT (clinica_id,pago_original_id) DO NOTHING RETURNING id`;
    if (!fila) throw new PagoYaDevueltoError();
    return fila.id;
  }
  async actualizarSaldo(clinicaId: string, facturaId: string, s: SaldoFactura, tx: Tx) {
    await clienteDe(tx).$executeRaw`
 UPDATE factura SET saldo=${s.saldo}::numeric, estado_pago=${s.estadoPago}, version=version+1
 WHERE clinica_id=${clinicaId}::uuid AND id=${facturaId}::uuid`;
  }
  async existeFactura(clinicaId: string, facturaId: string) {
    const filas = await this.prisma.$queryRaw<{ id: string }[]>`SELECT id FROM factura
 WHERE clinica_id=${clinicaId}::uuid AND id=${facturaId}::uuid`;
    return filas.length > 0;
  }
  listar(clinicaId: string, facturaId: string) {
    return this.prisma.$queryRaw<MovimientoGuardado[]>`
 SELECT p.id AS "pagoId", p.tipo, p.medio, p.valor::text AS valor, p.referencia,
 p.recibido::text AS recibido, p.cambio::text AS cambio, p.pago_original_id AS "pagoOriginalId", p.motivo,
 (p.tipo='PAGO' AND EXISTS (SELECT 1 FROM pago d WHERE d.clinica_id=p.clinica_id AND d.pago_original_id=p.id)) AS devuelto,
 p.sede_id AS "sedeId", p.sesion_caja_id AS "sesionCajaId", p.registrado_por AS "registradoPor", p.registrado_en AS "registradoEn"
 FROM pago p WHERE p.clinica_id=${clinicaId}::uuid AND p.factura_id=${facturaId}::uuid
 ORDER BY p.registrado_en, p.id`;
  }
}
