// Feature M3-012
import { DatosInvalidosError } from '../../errors/error-dominio';
import type { MedioPago } from './sesion-caja';

export interface PagoOriginal {
  pagoId: string;
  facturaId: string;
  sesionCajaId: string;
  medio: MedioPago;
  valor: string;
}
export interface Devolucion {
  tipo: 'DEVOLUCION';
  medio: MedioPago;
  valor: string;
  referencia: null;
  recibido: null;
  cambio: null;
  pagoOriginalId: string;
  motivo: string;
}
export function leerMotivo(valor: unknown) {
  const motivo = typeof valor === 'string' ? valor.trim() : '';
  const largo = [...motivo].length;
  if (largo < 10 || largo > 500 || motivo.includes('\0'))
    throw new DatosInvalidosError([
      { campo: 'motivo', problema: 'Ingrese el motivo, de 10 a 500 caracteres.' },
    ]);
  return motivo;
}
export function devolver(original: PagoOriginal, motivo: string): Devolucion {
  return {
    tipo: 'DEVOLUCION',
    medio: original.medio,
    valor: original.valor,
    pagoOriginalId: original.pagoId,
    motivo,
    referencia: null,
    recibido: null,
    cambio: null,
  };
}
