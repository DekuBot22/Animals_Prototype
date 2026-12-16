// Feature M3-012
import { DatosInvalidosError } from '../../errors/error-dominio';
import { EfectivoInsuficienteError } from '../../errors/efectivo-insuficiente.error';
import { FacturaAnuladaError } from '../../errors/factura-anulada.error';
import { PagoExcedeSaldoError } from '../../errors/pago-excede-saldo.error';
import { ReferenciaRequeridaError } from '../../errors/referencia-requerida.error';
import { ValorInvalidoError } from '../../errors/valor-invalido.error';
import type { EstadoFactura, EstadoPago } from '../facturas/factura';
import { aDecimal, formatearImporte } from '../shared/decimal-texto';
import type { Devolucion } from './devolucion';
import {
  importeCaja,
  type MedioPago,
  type PagoDeSesion,
  type TotalesPorMedio,
} from './sesion-caja';

export const MEDIOS = ['EFECTIVO', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA'] as const;
export interface SolicitudPago {
  medio: unknown;
  valor: unknown;
  referencia?: unknown;
  recibido?: unknown;
}
export interface Pago {
  tipo: 'PAGO';
  medio: MedioPago;
  valor: string;
  referencia: string | null;
  recibido: string | null;
  cambio: string | null;
  pagoOriginalId: null;
  motivo: null;
}
export interface RegistroCaja {
  sedeId: string;
  sesionCajaId: string;
  registradoPor: string;
}
export type Movimiento = (Pago | Devolucion) & RegistroCaja;
export type MovimientoGuardado = Movimiento & {
  pagoId: string;
  registradoEn: Date;
  devuelto: boolean;
};
export interface FacturaParaPago {
  estado: EstadoFactura;
  saldo: string;
  total: string;
}
export interface SaldoFactura {
  saldo: string;
  estadoPago: EstadoPago;
}

export function leerPago(entrada: SolicitudPago): Pago {
  const medio = MEDIOS.find((m) => m === entrada.medio);
  if (!medio)
    throw new DatosInvalidosError([{ campo: 'medio', problema: 'Seleccione un medio de pago.' }]);
  const valor = importeCaja(entrada.valor, 'valor');
  if (aDecimal(valor).isZero()) throw new ValorInvalidoError();
  const base = { tipo: 'PAGO', medio, valor, pagoOriginalId: null, motivo: null } as const;
  if (medio === 'EFECTIVO') {
    const recibido = importeCaja(entrada.recibido, 'recibido');
    const cambio = aDecimal(recibido).minus(valor);
    if (cambio.isNegative()) throw new EfectivoInsuficienteError();
    return { ...base, referencia: null, recibido, cambio: formatearImporte(cambio) };
  }
  const referencia = entrada.referencia;
  if (referencia == null || (typeof referencia === 'string' && !referencia.trim()))
    throw new ReferenciaRequeridaError();
  if (
    typeof referencia !== 'string' ||
    [...referencia.trim()].length > 100 ||
    referencia.includes('\0')
  )
    throw new DatosInvalidosError([
      { campo: 'referencia', problema: 'Escriba una referencia de hasta 100 caracteres.' },
    ]);
  return { ...base, referencia: referencia.trim(), recibido: null, cambio: null };
}

export function aplicarMovimiento(
  factura: FacturaParaPago,
  movimiento: Pago | Devolucion,
): SaldoFactura {
  const pendiente = aDecimal(factura.saldo);
  if (movimiento.tipo === 'PAGO') {
    if (factura.estado === 'ANULADA') throw new FacturaAnuladaError();
    if (pendiente.lt(movimiento.valor)) throw new PagoExcedeSaldoError();
  }
  const saldo =
    movimiento.tipo === 'PAGO'
      ? pendiente.minus(movimiento.valor)
      : pendiente.plus(movimiento.valor);
  return {
    saldo: formatearImporte(saldo),
    estadoPago: saldo.isZero() ? 'PAGADA' : saldo.eq(factura.total) ? 'PENDIENTE' : 'PARCIAL',
  };
}

export function resumirSesion(pagos: PagoDeSesion[]) {
  const cero = () => ({ pagos: '0.00', devoluciones: '0.00', neto: '0.00' });
  const totalesPorMedio: TotalesPorMedio = {
    EFECTIVO: cero(),
    TARJETA_DEBITO: cero(),
    TARJETA_CREDITO: cero(),
    TRANSFERENCIA: cero(),
  };
  for (const pago of pagos) {
    const total = totalesPorMedio[pago.medio];
    const campo = pago.tipo === 'PAGO' ? 'pagos' : 'devoluciones';
    total[campo] = formatearImporte(aDecimal(total[campo]).plus(pago.valor));
  }
  for (const t of Object.values(totalesPorMedio))
    t.neto = formatearImporte(aDecimal(t.pagos).minus(t.devoluciones));
  return { pagos, totalesPorMedio };
}
