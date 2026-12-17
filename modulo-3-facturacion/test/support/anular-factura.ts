// Feature M3-014
// Acceso a datos de la anulación en memoria, sobre el mismo almacén de las demás pruebas de
// facturación. Respeta las restricciones únicas de la tabla `nota_credito`.
import { randomUUID } from 'node:crypto';
import type { Movimiento } from '../../src/domain/model/caja/pago';
import type { NotaCreditoRepositoryPort } from '../../src/domain/ports/out/facturas/nota-credito.repository.port';
import type { AlmacenFacturas } from './facturar-cuenta';

type FilaPago = Movimiento & { pagoId: string; clinicaId: string; facturaId: string };

export function notasEnMemoria(almacen: AlmacenFacturas, pagos: FilaPago[]) {
  const factura = (clinicaId: string, id: string) =>
    almacen.facturas.find((f) => f.clinicaId === clinicaId && f.facturaId === id);
  const cargosVigentes = (clinicaId: string, facturaId: string) =>
    almacen.lineas
      .filter((l) => l.clinicaId === clinicaId && l.facturaId === facturaId && !l.anulada)
      .map((l) => almacen.cargos.find((c) => c.clinicaId === clinicaId && c.cargoId === l.cargoId)!)
      .sort((a, b) => a.cargoId.localeCompare(b.cargoId));
  /** Sentencias que escribieron cada vez, en orden, para comprobar lo que se tocó. */
  const registro: string[] = [];

  const acceso: NotaCreditoRepositoryPort = {
    async tutorDeFactura(clinicaId, facturaId) {
      return cargosVigentes(clinicaId, facturaId).find((c) => c.tutorId)?.tutorId ?? null;
    },
    async bloquearFactura(clinicaId, facturaId) {
      registro.push('bloquearFactura');
      const f = factura(clinicaId, facturaId);
      if (!f) return null;
      return {
        facturaId: f.facturaId,
        numero: f.numero,
        sedeId: f.sedeId,
        estado: f.estado,
        version: f.version,
        origen: f.origen,
        total: f.total,
      };
    },
    async tienePagosVigentes(clinicaId, facturaId) {
      return pagos.some(
        (p) =>
          p.clinicaId === clinicaId &&
          p.facturaId === facturaId &&
          p.tipo === 'PAGO' &&
          !pagos.some((d) => d.clinicaId === clinicaId && d.pagoOriginalId === p.pagoId),
      );
    },
    async bloquearCargos(clinicaId, facturaId) {
      registro.push('bloquearCargos');
      return cargosVigentes(clinicaId, facturaId).map((c) => ({
        cargoId: c.cargoId,
        tutorId: c.tutorId,
      }));
    },
    async insertar(nota) {
      registro.push('insertar');
      const duplicada = almacen.notas.some(
        (n) =>
          n.clinicaId === nota.clinicaId &&
          (n.numero === nota.numero || n.facturaId === nota.facturaId),
      );
      if (duplicada) throw new Error('La nota crédito ya existe (restricción única).');
      const notaCreditoId = randomUUID();
      almacen.notas.push({
        ...nota,
        notaCreditoId,
        emitidaEn: new Date(),
        facturaReemplazoId: null,
        cude: null,
        estadoDian: null,
      });
      return notaCreditoId;
    },
    async marcarAnulada(clinicaId, facturaId) {
      const f = factura(clinicaId, facturaId);
      if (!f || f.estado !== 'EMITIDA') return false;
      f.estado = 'ANULADA';
      f.saldo = '0.00';
      f.version += 1;
      return true;
    },
    async anularLineas(clinicaId, facturaId) {
      for (const l of almacen.lineas) {
        if (l.clinicaId === clinicaId && l.facturaId === facturaId) l.anulada = true;
      }
    },
    async liberarCargos(clinicaId, cargoIds) {
      const filas = almacen.cargos.filter(
        (c) =>
          c.clinicaId === clinicaId && cargoIds.includes(c.cargoId) && c.estado === 'FACTURADO',
      );
      for (const c of filas) {
        c.estado = 'PENDIENTE';
        c.facturaId = null;
      }
      return filas.length;
    },
    async descartarCargos(clinicaId, cargoIds, motivo, usuarioId) {
      const filas = almacen.cargos.filter(
        (c) =>
          c.clinicaId === clinicaId && cargoIds.includes(c.cargoId) && c.estado === 'FACTURADO',
      );
      for (const c of filas) {
        c.estado = 'DESCARTADO';
        c.facturaId = null;
        c.motivoDescarte = motivo;
        c.descartadoPor = usuarioId;
      }
      return filas.length;
    },
    async enlazarReemplazo(clinicaId, notaCreditoId, facturaReemplazoId) {
      const n = almacen.notas.find(
        (n) => n.clinicaId === clinicaId && n.notaCreditoId === notaCreditoId,
      )!;
      n.facturaReemplazoId = facturaReemplazoId;
    },
    async deFactura(clinicaId, facturaId) {
      const n = almacen.notas.find((n) => n.clinicaId === clinicaId && n.facturaId === facturaId);
      return n
        ? {
            notaCreditoId: n.notaCreditoId,
            numero: n.numero,
            facturaReemplazoId: n.facturaReemplazoId,
          }
        : null;
    },
    async reemplazaA(clinicaId, facturaId) {
      const n = almacen.notas.find(
        (n) => n.clinicaId === clinicaId && n.facturaReemplazoId === facturaId,
      );
      const f = n && factura(clinicaId, n.facturaId);
      return f ? { facturaId: f.facturaId, numero: f.numero } : null;
    },
  };
  return acceso;
}
