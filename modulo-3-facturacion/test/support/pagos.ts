// Feature M3-012
import { randomUUID } from 'node:crypto';
import { PagoYaDevueltoError } from '../../src/domain/errors/pago-ya-devuelto.error';
import { resumirSesion, type Movimiento } from '../../src/domain/model/caja/pago';
import type { PagoRepositoryPort } from '../../src/domain/ports/out/caja/pago.repository.port';
import type { PagosDeSesionPort } from '../../src/domain/ports/out/caja/pagos-de-sesion.port';
import type { SesionCajaRepositoryPort } from '../../src/domain/ports/out/caja/sesion-caja.repository.port';
import type { TransaccionMemoria } from './dobles';
import type { AlmacenFacturas } from './facturar-cuenta';

export function pagosEnMemoria(
  almacen: AlmacenFacturas,
  caja: SesionCajaRepositoryPort,
  transaccion: TransaccionMemoria,
  ahora: () => Date,
) {
  const filas: (Movimiento & {
    pagoId: string;
    clinicaId: string;
    facturaId: string;
    registradoEn: Date;
  })[] = [];
  transaccion.registrar({
    guardar() {
      const largo = filas.length;
      return () => {
        filas.length = largo;
      };
    },
  });
  const factura = (clinicaId: string, id: string) =>
    almacen.facturas.find((f) => f.clinicaId === clinicaId && f.facturaId === id);
  const devuelto = (clinicaId: string, id: string) =>
    filas.some((p) => p.clinicaId === clinicaId && p.pagoOriginalId === id);
  const acceso: PagoRepositoryPort = {
    async bloquearCaja(c, u, s) {
      const actual = await caja.actual(c, u);
      return actual?.sedeId === s ? actual.sesionCajaId : null;
    },
    async bloquearFactura(c, id) {
      return factura(c, id) ?? null;
    },
    async original(c, id) {
      return filas.find((p) => p.clinicaId === c && p.pagoId === id && p.tipo === 'PAGO') ?? null;
    },
    async yaDevuelto(c, id) {
      return devuelto(c, id);
    },
    async insertar(clinicaId, facturaId, m) {
      if (m.pagoOriginalId && devuelto(clinicaId, m.pagoOriginalId))
        throw new PagoYaDevueltoError();
      const pagoId = randomUUID();
      filas.push({ ...m, clinicaId, facturaId, pagoId, registradoEn: ahora() });
      return pagoId;
    },
    async actualizarSaldo(c, id, saldo) {
      const f = factura(c, id)!;
      Object.assign(f, saldo, { version: f.version + 1 });
    },
    async existeFactura(c, id) {
      return !!factura(c, id);
    },
    async listar(c, id) {
      return filas
        .filter((p) => p.clinicaId === c && p.facturaId === id)
        .sort(
          (a, b) =>
            a.registradoEn.getTime() - b.registradoEn.getTime() || a.pagoId.localeCompare(b.pagoId),
        )
        .map(({ clinicaId: _c, facturaId: _f, ...p }) => ({
          ...p,
          devuelto: devuelto(c, p.pagoId),
        }));
    },
  };
  const sesiones: PagosDeSesionPort = {
    async resumen(c, s) {
      return resumirSesion(
        filas
          .filter((p) => p.clinicaId === c && p.sesionCajaId === s)
          .map(({ pagoId, tipo, medio, valor }) => ({ pagoId, tipo, medio, valor })),
      );
    },
  };
  return { acceso, sesiones, filas };
}
