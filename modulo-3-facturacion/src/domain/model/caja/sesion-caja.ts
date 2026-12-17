// Feature M3-011
// Feature M3-012
import {
  DatosInvalidosError,
  ProhibidoError,
  VersionEnConflictoError,
} from '../../errors/error-dominio';
import { SesionCajaCerradaError } from '../../errors/sesion-caja-cerrada.error';
import { ValorInvalidoError } from '../../errors/valor-invalido.error';
import { aDecimal, esDecimalTexto, formatearImporte } from '../shared/decimal-texto';

export type MedioPago = 'EFECTIVO' | 'TARJETA_DEBITO' | 'TARJETA_CREDITO' | 'TRANSFERENCIA';
export type TotalesPorMedio = Record<
  MedioPago,
  { pagos: string; devoluciones: string; neto: string }
>;
export interface PagoDeSesion {
  pagoId: string;
  tipo: 'PAGO' | 'DEVOLUCION';
  medio: MedioPago;
  valor: string;
}
export interface Arqueo {
  efectivoEsperado: string;
  efectivoContado: string;
  diferencia: string;
  totalesPorMedio: TotalesPorMedio;
}

export interface AperturaCaja {
  clinicaId: string;
  sedeId: string;
  cajeroId: string;
  cajeroNombre: string;
  baseInicial: string;
}
export interface SesionCaja extends AperturaCaja {
  sesionCajaId: string;
  abiertaEn: Date;
  estado: 'ABIERTA' | 'CERRADA';
  version: number;
  cerradaEn: Date | null;
  efectivoContado: string | null;
  efectivoEsperado: string | null;
  diferencia: string | null;
  totalesPorMedio: TotalesPorMedio | null;
  observaciones: string | null;
}

export function importeCaja(valor: unknown, campo: string): string {
  if (typeof valor !== 'string')
    throw new DatosInvalidosError([{ campo, problema: 'Indique el importe como texto.' }]);
  if (!esDecimalTexto(valor, { maxDecimales: 2, maximo: '9999999999.99' }))
    throw new ValorInvalidoError();
  return formatearImporte(valor);
}
export function validarCierre(sesion: SesionCaja, cajeroId: string, version: number) {
  if (sesion.cajeroId !== cajeroId) throw new ProhibidoError();
  if (sesion.estado === 'CERRADA') throw new SesionCajaCerradaError();
  if (sesion.version !== version) throw new VersionEnConflictoError();
}
function validarImporteArqueo(importe: string): string {
  if (aDecimal(importe).abs().gt('9999999999.99'))
    throw new DatosInvalidosError([
      { campo: 'efectivoContado', problema: 'El arqueo excede el importe máximo permitido.' },
    ]);
  return importe;
}
export function efectivoEsperado(baseInicial: string, totales: TotalesPorMedio): string {
  const { pagos, devoluciones } = totales.EFECTIVO;
  return validarImporteArqueo(
    formatearImporte(aDecimal(pagos).plus(baseInicial).minus(devoluciones)),
  );
}
export function calcularArqueo(
  baseInicial: string,
  efectivoContado: string,
  totalesPorMedio: TotalesPorMedio,
): Arqueo {
  const esperado = efectivoEsperado(baseInicial, totalesPorMedio);
  const diferencia = validarImporteArqueo(
    formatearImporte(aDecimal(efectivoContado).minus(esperado)),
  );
  return { efectivoContado, efectivoEsperado: esperado, diferencia, totalesPorMedio };
}
